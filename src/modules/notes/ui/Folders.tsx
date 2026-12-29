"use client";

import { Ellipsis, Folder, NotebookText, Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import type { FolderDTO, FoldersDTO } from "../domain";
import { useNoteWrites } from "../queries";

export interface FoldersProps { data: FoldersDTO; current: string | null; onPick: (folder: string | null) => void }

/** All notes, the folders, and what was deleted. Beside the list from 1024 px, in a sheet below that. */
export function Folders({ data: { folders, all, trash }, current, onPick }: FoldersProps) {
  const [editing, setEditing] = useState<{ folder: FolderDTO | null; open: boolean }>({ folder: null, open: false }), [deleting, setDeleting] = useState<{ folder: FolderDTO; open: boolean } | null>(null);
  const { refresh } = useNoteWrites();
  // The newest version, after a conflict.
  const target = deleting && (folders.find(({ id }) => id === deleting.folder.id) ?? deleting.folder);
  const row = (id: string | null, icon: ReactNode, name: string, count: number) => (
    <button type="button" aria-current={current === id ? "true" : undefined} onClick={() => onPick(id)}
      className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 text-left text-sm -outline-offset-2 hover:bg-(--flat-chip) aria-[current]:bg-(--primary-tint) aria-[current]:font-semibold pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}<span className="min-w-0 flex-1 truncate">{name}</span><span className="text-[0.8125rem] text-(--text-2) tabular-nums in-aria-[current]:text-foreground">{count}</span>
    </button>
  );
  return (
    <nav aria-label="Thư mục ghi chú" className="grid content-start gap-0.5">
      {row(null, <NotebookText aria-hidden />, "Tất cả ghi chú", all)}
      {folders.map((folder) => (
        <div key={folder.id} className="flex items-center gap-1">
          {row(folder.id, <Folder aria-hidden />, folder.name, folder.count)}
          <Menu align="end" trigger={<IconButton label={`Tùy chọn cho thư mục ${folder.name}`} className="size-8 bg-transparent"><Ellipsis aria-hidden /></IconButton>}>
            <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setEditing({ folder, open: true })}>Đổi tên</MenuItem>
            <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting({ folder, open: true })}>Xóa thư mục</MenuItem>
          </Menu>
        </div>
      ))}
      {row("trash", <Trash2 aria-hidden />, "Đã xóa gần đây", trash)}
      <Button className="mt-2 justify-self-start" onClick={() => setEditing({ folder: null, open: true })}><Plus aria-hidden />Thư mục mới</Button>
      <FolderDialog key={editing.folder?.id ?? "new"} folder={editing.folder} open={editing.open} onOpenChange={(open) => setEditing({ ...editing, open })} onMade={onPick} />
      {target && (
        <ConfirmDelete key={target.id} open={deleting.open} onOpenChange={(open) => setDeleting({ folder: target, open })} title="Xóa thư mục này?" version={target.version}
          description={`Thư mục “${target.name}” sẽ bị xóa. Các ghi chú trong đó vẫn còn, ở “Tất cả ghi chú”.`}
          run={async (opts) => {
            await api("DELETE", `/note-folders/${target.id}`, undefined, opts);
            if (current === target.id) onPick(null);
            void refresh();
          }}
          reload={refresh} />
      )}
    </nav>
  );
}

function FolderDialog({ folder, open, onOpenChange, onMade }: { folder: FolderDTO | null; open: boolean; onOpenChange: (open: boolean) => void; onMade: (id: string) => void }) {
  const id = useId(), { refresh } = useNoteWrites();
  const form = useEditForm<FolderDTO, { name: string }>({
    latest: folder,
    read: (one) => ({ name: one?.name ?? "" }),
    check: ({ name }) => ({ name: name.trim() ? undefined : "Nhập tên thư mục." }),
    send: (_, values, opts) => (folder ? api("PATCH", `/note-folders/${folder.id}`, values, opts) : api("POST", "/note-folders", values, opts)),
    reload: async () => {
      await refresh();
      const newest = (await api<FoldersDTO>("GET", "/note-folders")).folders.find((one) => one.id === folder?.id);
      if (!newest) throw new Error("gone");
      return newest;
    },
  });
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    await refresh();
    if (!folder) onMade(result.saved.id);
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={folder ? "Đổi tên thư mục" : "Thư mục mới"}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{folder ? "Lưu" : "Tạo thư mục"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên thư mục" autoComplete="off" maxLength={60} placeholder="Ví dụ: Ý tưởng" value={form.values.name} error={form.problems.name} onChange={(e) => form.set({ name: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Dialog>
  );
}
