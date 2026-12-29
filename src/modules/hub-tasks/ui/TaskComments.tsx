"use client";

import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { useClock } from "@/modules/hubs/ui/useClock";
import { ApiError } from "@/shared/http/errors";
import { useEditForm } from "@/shared/http/useEditForm";
import { Avatar } from "@/shared/ui/Avatar";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { keepFocus } from "@/shared/ui/keepFocus";
import { LinkedText } from "@/shared/ui/LinkedText";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Textarea } from "@/shared/ui/Textarea";
import type { CommentDTO } from "../domain";
import type { TaskParts } from "../queries";
import { PartSection, useDraft } from "./PartSection";
import { nameIn } from "./TaskCard";

const LATEST = 10;
const check = ({ body }: { body: string }) => ({ body: body.trim() ? undefined : "Nhập bình luận." });

/** What people say about a task, the oldest first. Only its author can change a comment. */
export function TaskComments({ parts, comments, people }: { parts: TaskParts; comments: CommentDTO[]; people: Map<string, MemberDTO> }) {
  const box = useRef<HTMLElement>(null);
  const [all, setAll] = useState(false), [deleting, setDeleting] = useState<{ comment: CommentDTO; open: boolean } | null>(null);
  const [editing, setEditing] = useState<CommentDTO[]>([]);
  const form = useEditForm<CommentDTO, { body: string }>({
    latest: null,
    read: () => ({ body: "" }),
    check,
    send: (_, values, opts) => parts.write("POST", `/hub-tasks/${parts.id}/comments`, values, opts),
  });
  useDraft(form.dirty && form.values.body.trim() !== "");
  // One that is deleted elsewhere while it is being edited stays, with what has been typed.
  const list = [...comments, ...editing.filter(({ id }) => comments.every((one) => one.id !== id))], older = all ? 0 : Math.max(0, list.length - LATEST);
  return (
    <PartSection box={box} title="Bình luận" count={comments.length || undefined}>
      {older > 0 && <Button className="w-fit" onClick={() => { setAll(true); keepFocus(box.current); }}>Xem {older} bình luận cũ hơn</Button>}
      <ul className="grid gap-3 empty:hidden">
        {list.slice(older).map((comment) => (
          <Comment key={comment.id} comment={comment} parts={parts} name={comment.authorId ? nameIn(people, comment.authorId) : "Tài khoản đã xóa"}
            editing={editing.some(({ id }) => id === comment.id)} setEditing={(on) => setEditing((old) => [...old.filter(({ id }) => id !== comment.id), ...(on ? [comment] : [])])}
            onDelete={() => setDeleting({ comment, open: true })} />
        ))}
      </ul>
      <form ref={form.formRef} noValidate aria-label="Viết bình luận" className="mt-1.5 grid gap-2" onSubmit={(e) => { e.preventDefault(); void form.save(); }}>
        <Textarea label="Bình luận mới" rows={2} maxLength={2000} value={form.values.body} error={form.problems.body} onChange={(e) => form.set({ body: e.target.value })} />
        <FormNotes form={form} />
        <Button type="submit" variant="primary" className="justify-self-end" loading={form.saving}>Gửi</Button>
      </form>
      {deleting && (
        <ConfirmDelete key={deleting.comment.id} open={deleting.open} onOpenChange={(open) => setDeleting({ ...deleting, open })} returnFocus={box} title="Xóa bình luận này?"
          description="Bình luận biến mất với cả nhóm và không khôi phục được." version={(comments.find(({ id }) => id === deleting.comment.id) ?? deleting.comment).version}
          run={(opts) => parts.write("DELETE", `/hub-comments/${deleting.comment.id}`, undefined, opts)} reload={parts.refresh} />
      )}
    </PartSection>
  );
}

interface CommentProps { comment: CommentDTO; name: string; parts: TaskParts; editing: boolean; setEditing: (on: boolean) => void; onDelete: () => void }
function Comment({ comment, name, parts, editing, setEditing, onDelete }: CommentProps) {
  const { me, when } = useClock(), row = useRef<HTMLLIElement>(null);
  const form = useEditForm<CommentDTO, { body: string }>({
    latest: comment,
    read: (one) => ({ body: one!.body }),
    check,
    send: (changed, _, opts) => parts.write("PATCH", `/hub-comments/${comment.id}`, changed, opts),
    reload: async () => {
      const newest = (await parts.refresh()).comments.find(({ id }) => id === comment.id);
      if (!newest) throw new ApiError("NOT_FOUND", 404);
      return newest;
    },
  });
  useDraft(form.dirty);
  const close = () => { setEditing(false); keepFocus(row.current); };
  return (
    <li ref={row} tabIndex={-1} className="flex gap-2.5 rounded-xl outline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-(--ring)">
      <Avatar name={name} className="size-7 text-xs" />
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 pt-1 text-sm wrap-anywhere"><span className="font-semibold">{name}</span> <span className="text-[0.8125rem] text-(--text-2)"><time dateTime={comment.createdAt}>{when(comment.createdAt)}</time>{comment.editedAt && ", đã sửa"}</span></p>
          {comment.authorId === me && !editing && (
            <Menu align="end" trigger={<IconButton label={`Tùy chọn cho bình luận lúc ${when(comment.createdAt)}`} className="-my-1 bg-transparent hover:bg-(--flat-chip)"><Ellipsis aria-hidden /></IconButton>}>
              <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setEditing(true)}>Sửa</MenuItem>
              <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={onDelete}>Xóa bình luận</MenuItem>
            </Menu>
          )}
        </div>
        {editing ? (
          <form ref={form.formRef} noValidate aria-label="Sửa bình luận" className="grid gap-2" onSubmit={async (e) => { e.preventDefault(); if ((await form.save()) !== "failed") close(); }}>
            <Textarea autoFocus label="Sửa bình luận" rows={2} maxLength={2000} value={form.values.body} error={form.problems.body} onChange={(e) => form.set({ body: e.target.value })} />
            <FormNotes form={form} />
            <div className="flex justify-end gap-2">
              <Button disabled={form.saving} onClick={() => { form.reset(); close(); }}>Hủy</Button>
              <Button type="submit" variant="primary" loading={form.saving}>Lưu</Button>
            </div>
          </form>
        ) : <LinkedText className="text-sm">{comment.body}</LinkedText>}
      </div>
    </li>
  );
}
