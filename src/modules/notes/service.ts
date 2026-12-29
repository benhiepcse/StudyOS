import type { Tx } from "@/shared/db/client";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { plain } from "@/shared/text";
import { type FolderDTO, type FoldersDTO, MAX_FOLDERS, type NoteDTO, type NoteNode, type NoteRow, PAGE, summary } from "./domain";
import type { NewNoteInput, NotePatch, NotesQuery } from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập. Ghi chú không đổi lịch: `plan: false`.

type Row = Omit<NoteRow, "editedAt" | "deletedAt"> & { editedAt: Date; deletedAt: Date | null; body?: NoteNode };
const toDTO = <T extends Row>(row: T) => ({ ...row, editedAt: row.editedAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null });
const columns = (tx: Tx) => tx`id, folder_id as "folderId", title, preview, pinned, edited_at as "editedAt", deleted_at as "deletedAt", version`;

/** Không có nội dung, nên danh sách dài vẫn nhẹ. Đã ghim trước, rồi sửa gần nhất; phần đã xóa thì xóa gần nhất trước. */
export async function listNotes(tx: Tx, { folder, q, after, limit = PAGE }: NotesQuery): Promise<{ items: NoteRow[]; after: string | null }> {
  const trash = folder === "trash";
  const words = plain(q ?? "").split(" ").filter(Boolean).map((word) => `%${word}%`); // plain() đã bỏ % và _
  const order = trash ? tx`deleted_at, id` : tx`pinned, edited_at, id`;
  const rows = await tx<Row[]>`
    select ${columns(tx)} from app.notes
    where ${trash ? tx`deleted_at >= now() - interval '30 days' and search_text <> ''` : tx`deleted_at is null`}
      ${folder && !trash ? tx`and folder_id = ${folder}` : tx``}
      ${words.length ? tx`and search_text like all(${words})` : tx``}
      ${after ? tx`and (${order}) < (select ${order} from app.notes where id = ${after})` : tx``}
    order by ${trash ? tx`deleted_at desc, id desc` : tx`pinned desc, edited_at desc, id desc`} limit ${limit + 1}`;
  return { items: rows.slice(0, limit).map(toDTO), after: rows.length > limit ? rows[limit - 1]!.id : null };
}

/** Cả ghi chú đã xóa gần đây cũng mở xem được. */
export async function getNote(tx: Tx, id: string): Promise<NoteDTO> {
  const [row] = await tx<(Row & { body: NoteNode })[]>`
    select ${columns(tx)}, body from app.notes where id = ${id} and (deleted_at is null or deleted_at >= now() - interval '30 days')`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return toDTO(row);
}

export async function createNote(tx: Tx, { body, folderId }: NewNoteInput): Promise<NoteDTO> {
  const locked = await beginWrite(tx, { plan: false });
  await checkFolder(locked, folderId);
  const { title, preview, searchText } = summary(body);
  const [{ id }] = await tx`
    insert into app.notes (user_id, folder_id, body, title, preview, search_text)
    values (app.actor_id(), ${folderId}, ${tx.json(body as never)}, ${title}, ${preview}, ${searchText}) returning id`;
  return getNote(tx, id);
}

export async function updateNote(tx: Tx, id: string, version: number, { body, folderId, pinned }: NotePatch): Promise<NoteDTO> {
  const locked = await beginWrite(tx, { plan: false });
  if (folderId) await checkFolder(locked, folderId);
  const made = body && summary(body);
  const { count } = await tx`
    update app.notes set
      ${made ? tx`body = ${tx.json(body as never)}, title = ${made.title}, preview = ${made.preview}, search_text = ${made.searchText}, edited_at = now(),` : tx``}
      folder_id = ${folderId === undefined ? tx`folder_id` : folderId},
      pinned = ${pinned ?? tx`pinned`},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "notes", id);
  return getNote(tx, id);
}

/** Vào "Đã xóa gần đây"; tác vụ nền xóa hẳn sau 30 ngày. */
export async function deleteNote(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.notes set deleted_at = now(), pinned = false, version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "notes", id);
}

/** Khôi phục hai lần cũng như một lần. */
export async function restoreNote(tx: Tx, id: string): Promise<NoteDTO> {
  await beginWrite(tx, { plan: false });
  await tx`
    update app.notes set deleted_at = null, version = version + 1, updated_at = now()
    where id = ${id} and deleted_at >= now() - interval '30 days'`;
  return getNote(tx, id);
}

// Thư mục ------------------------------------------------------------------------

export async function listFolders(tx: Tx): Promise<FoldersDTO> {
  const folders = await tx<FolderDTO[]>`
    select f.id, f.name, f.version, (select count(*)::int from app.notes n where n.folder_id = f.id and n.deleted_at is null) as count
    from app.note_folders f where f.deleted_at is null order by f.created_at, f.id`;
  const [counts] = await tx<{ all: number; trash: number }[]>`
    select count(*) filter (where deleted_at is null)::int as "all",
      count(*) filter (where deleted_at >= now() - interval '30 days' and search_text <> '')::int as trash
    from app.notes`;
  return { folders: [...folders], ...counts! };
}

export async function createFolder(tx: Tx, { name }: { name: string }): Promise<FolderDTO> {
  await beginWrite(tx, { plan: false });
  const [{ total }] = await tx`select count(*)::int as total from app.note_folders where deleted_at is null`;
  if (total >= MAX_FOLDERS) throw invalid({ name: [`Có tối đa ${MAX_FOLDERS} thư mục.`] });
  const [row] = await tx<FolderDTO[]>`insert into app.note_folders (user_id, name) values (app.actor_id(), ${name}) returning id, name, version, 0 as count`;
  return row!;
}

export async function renameFolder(tx: Tx, id: string, version: number, { name }: { name: string }): Promise<FolderDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.note_folders set name = ${name}, version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "note_folders", id);
  return (await listFolders(tx)).folders.find((folder) => folder.id === id)!;
}

/** Ghi chú trong thư mục được giữ lại, không còn thuộc thư mục nào. */
export async function deleteFolder(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.note_folders set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "note_folders", id);
  await tx`update app.notes set folder_id = null, version = version + 1, updated_at = now() where folder_id = ${id}`;
}

async function checkFolder(tx: WriteTx, id: string | null): Promise<void> {
  if (!id) return;
  const [row] = await tx`select 1 from app.note_folders where id = ${id} and deleted_at is null`;
  if (!row) throw invalid({ folderId: ["Không tìm thấy thư mục này. Hãy chọn thư mục khác."] });
}
