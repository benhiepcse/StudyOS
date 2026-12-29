"use client";

import { ChevronLeft, Ellipsis, Folder, NotebookPen, Pin, PinOff, RotateCcw, SearchX, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import type { TaskDTO } from "@/modules/tasks/domain";
import { useTaskWrites } from "@/modules/tasks/queries";
import { api, hasLeft } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuSeparator } from "@/shared/ui/Menu";
import { toast } from "@/shared/ui/Toast";
import { type FolderDTO, type NoteDTO, type NoteNode, TRASH_DAYS } from "../domain";
import { landed, noteCalls, useNote, useNoteWrites } from "../queries";
import { NoteSaver, type SaveState } from "../saver";

const NoteText = dynamic(() => import("./NoteText").then((all) => all.NoteText), { ssr: false, loading: () => <div role="status" aria-label="Đang mở ghi chú" className="flex-1" /> });

const SAYS: Record<SaveState, string> = { idle: "", waiting: "Đang lưu…", saving: "Đang lưu…", saved: "Đã lưu", retrying: "Chưa lưu được, đang thử lại", conflict: "Chưa lưu", gone: "Chưa lưu", failed: "Chưa lưu được" };

export interface NotePaneProps {
  /** Null for a note that is only now being written. It gets its id when it is first saved, and this pane stays. */
  id: string | null;
  /** Where a new note goes. */
  folderId: string | null;
  folders: FolderDTO[];
  onCreated: (id: string) => void;
  onBack: () => void;
  /** The note is not here any more: deleted, or brought back. */
  onClose: () => void;
}

export function NotePane({ id, ...rest }: NotePaneProps) {
  const [isNew] = useState(id === null), query = useNote(id);
  if (!isNew && !query.data) return (
    <div className="p-5">
      <IconButton label="Về danh sách" onClick={rest.onBack} className="md:hidden"><ChevronLeft aria-hidden /></IconButton>
      {isCode(query.error, "NOT_FOUND") ? <EmptyState icon={<SearchX />} title="Không tìm thấy ghi chú này" description="Ghi chú có thể đã bị xóa hẳn." action={<Button onClick={rest.onClose}>Về danh sách</Button>} /> : <LoadNote what="ghi chú" query={query} />}
    </div>
  );
  return <Open {...rest} latest={query.data ?? null} />;
}

function Open({ latest, folderId, folders, onCreated, onBack, onClose }: Omit<NotePaneProps, "id"> & { latest: NoteDTO | null }) {
  const { put, refresh, cache } = useNoteWrites(), { refreshLists } = useTaskWrites();
  const [state, setState] = useState<SaveState>("idle"), [failure, setFailure] = useState(""), [first] = useState(latest);
  const text = useRef<{ show: (body: NoteNode) => void }>(null), here = useRef(true);
  const created = useRef(onCreated);
  useEffect(() => { created.current = onCreated; });
  const [saver] = useState(() => new NoteSaver({
    note: latest, folderId, calls: noteCalls,
    onState(next, error) {
      setState(next);
      setFailure(next === "failed" ? messageOf(error) : "");
      if (next === "failed" && !here.current) toast({ title: "Chưa lưu được ghi chú", description: messageOf(error), tone: "error" });
    },
    onSaved(note, isNew) {
      put(note);
      if (isNew && here.current) created.current(note.id);
    },
  }));

  useEffect(() => {
    here.current = true;
    const onHide = () => { if (document.visibilityState === "hidden") void saver.flush(); };
    const onUnload = (event: BeforeUnloadEvent) => { if (saver.unsaved && !hasLeft()) event.preventDefault(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      here.current = false;
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      const id = saver.id;
      const done = saver.leave().then(() => { if (id !== saver.id || saver.id === null) return refresh(); });
      if (id) landed(id, done, cache);
      else void done.catch(() => {});
    };
    // Only when the note is left.
  }, [saver]);
  // Written on another device, and nothing typed here.
  useEffect(() => { if (latest && saver.accept(latest)) text.current?.show(latest.body); }, [latest, saver]);

  async function act(what: string, run: (id: string, version: number) => Promise<NoteDTO | null>): Promise<boolean> {
    try {
      await saver.act(run);
      return true;
    } catch (error) {
      toast({ title: `Chưa ${what} được`, description: messageOf(error), tone: "error" });
      void refresh();
      return false;
    }
  }
  const patch = (what: string, change: object) => void act(what, (id, version) => api<NoteDTO>("PATCH", `/notes/${id}`, change, { version }));
  async function remove() {
    const { id } = saver;
    if (!id || !(await act("xóa", async (one, version) => { await api("DELETE", `/notes/${one}`, undefined, { version }); return null; }))) return;
    onClose();
    void refresh();
    toast({ title: "Đã xóa ghi chú", description: `Còn trong “Đã xóa gần đây” ${TRASH_DAYS} ngày.`, action: { label: "Hoàn tác", onClick: () => void restore(id) } });
  }
  async function restore(id: string) {
    try {
      put(await api<NoteDTO>("POST", `/notes/${id}/restore`));
      toast({ title: "Đã khôi phục ghi chú", tone: "success" });
      return true;
    } catch (error) {
      toast({ title: "Chưa khôi phục được", description: messageOf(error), tone: "error" });
      return false;
    }
  }
  async function makeTask(line: string) {
    try {
      const task = await api<TaskDTO>("POST", "/tasks", { title: [...line].slice(0, 200).join("") });
      void refreshLists();
      toast({ title: `Đã thêm “${task.title}”`, description: "Xem ở trang Task.", tone: "success" });
    } catch (error) {
      toast({ title: "Chưa tạo được task", description: messageOf(error), tone: "error" });
    }
  }

  const trashed = latest?.deletedAt != null, conflict = state === "conflict" || state === "gone";
  const pinned = latest?.pinned ?? false, inside = latest ? latest.folderId : folderId;
  return (
    <section aria-label="Ghi chú đang mở" className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-3 pt-3">
        <IconButton label="Về danh sách" onClick={onBack} className="md:hidden"><ChevronLeft aria-hidden /></IconButton>
        <p className="min-w-0 flex-1 truncate text-[0.8125rem] text-(--text-2) md:pl-2">{trashed ? "Đã xóa gần đây" : folders.find((one) => one.id === inside)?.name ?? "Ghi chú"}</p>
        <p role="status" className={`shrink-0 text-[0.8125rem] ${["retrying", "failed"].includes(state) ? "font-medium text-(--glass-danger-ink)" : "text-(--text-2)"}`}>{SAYS[state]}</p>
      </div>
      {trashed && (
        <div className="mx-3 mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-(--flat-chip) p-3 text-sm">
          <p className="min-w-0 flex-1">Ghi chú này đã xóa, và sẽ mất hẳn sau {TRASH_DAYS} ngày kể từ lúc xóa.</p>
          <Button onClick={() => void restore(latest.id).then((ok) => { if (ok) { onClose(); void refresh(); } })}><RotateCcw aria-hidden />Khôi phục</Button>
        </div>
      )}
      <div role="alert" className="empty:hidden">
        {conflict && (
          <div className="mx-3 mt-3 rounded-2xl bg-(--flat-chip) p-3 text-sm">
            <p className="font-semibold">{state === "gone" ? "Ghi chú này đã bị xóa ở nơi khác" : "Ghi chú này đã được sửa ở nơi khác"}</p>
            <p className="mt-1">Những gì bạn vừa gõ vẫn ở đây và chưa được lưu.</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button onClick={() => void saver.keepMine().catch((error) => setFailure(messageOf(error)))}>{state === "gone" ? "Lưu thành ghi chú mới" : "Giữ bản của tôi"}</Button>
              {state === "conflict" && <Button onClick={() => void saver.takeTheirs().then((note) => { text.current?.show(note.body); put(note); }, (error) => setFailure(messageOf(error)))}>Dùng bản mới</Button>}
            </div>
          </div>
        )}
        {failure && <p className="mx-5 mt-3 text-[0.8125rem] font-medium text-(--glass-danger-ink)">{failure}</p>}
      </div>
      <NoteText first={first?.body ?? null} editable={!trashed} autoFocus={first === null} editorRef={text} onChange={(body) => saver.change(body)} onBlur={() => void saver.flush()} onTask={(line) => void makeTask(line)}>
        {!trashed && (
          <Menu align="end" trigger={<IconButton label="Tùy chọn ghi chú"><Ellipsis aria-hidden /></IconButton>}>
            <MenuItem disabled={!latest} icon={pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />} onSelect={() => patch(pinned ? "bỏ ghim" : "ghim", { pinned: !pinned })}>{pinned ? "Bỏ ghim" : "Ghim lên đầu"}</MenuItem>
            {folders.length > 0 && latest && (
              <>
                <MenuSeparator />
                <MenuLabel>Chuyển vào</MenuLabel>
                <MenuCheckboxItem checked={inside === null} onCheckedChange={() => patch("chuyển", { folderId: null })}><NotebookPen aria-hidden className="mr-2 inline size-4" />Không thư mục</MenuCheckboxItem>
                {folders.map(({ id, name }) => <MenuCheckboxItem key={id} checked={inside === id} onCheckedChange={() => patch("chuyển", { folderId: id })}><Folder aria-hidden className="mr-2 inline size-4" />{name}</MenuCheckboxItem>)}
              </>
            )}
            <MenuSeparator />
            <MenuItem disabled={!latest} danger icon={<Trash2 aria-hidden />} onSelect={() => void remove()}>Xóa ghi chú</MenuItem>
          </Menu>
        )}
      </NoteText>
    </section>
  );
}
