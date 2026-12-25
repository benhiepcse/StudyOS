"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Skeleton } from "@/shared/ui/Skeleton";
import { Textarea } from "@/shared/ui/Textarea";
import type { TopicDTO } from "../service";

const topicsOf = (subjectId: string) => ["topics", subjectId];

/** The topics of a subject. A new one takes only its name and Enter. */
export function TopicList({ subjectId }: { subjectId: string }) {
  const cache = useQueryClient(), KEY = topicsOf(subjectId);
  const { data: topics, error, refetch } = useQuery({ queryKey: KEY, queryFn: () => api<TopicDTO[]>("GET", `/topics?subjectId=${subjectId}`) });
  const card = useRef<HTMLElement>(null), name = useRef<HTMLInputElement>(null);
  const form = useEditForm<TopicDTO, { name: string }>({
    latest: null,
    read: () => ({ name: "" }),
    check: (values) => ({ name: values.name.trim() ? undefined : "Nhập tên chủ đề." }),
    send: (_, values, opts) => api("POST", "/topics", { subjectId, name: values.name }, opts),
  });
  async function add() {
    const result = await form.save();
    if (typeof result === "string") return;
    cache.setQueryData<TopicDTO[]>(KEY, (list) => list && [...list, result.saved]);
    void cache.invalidateQueries({ queryKey: KEY });
    name.current!.focus();
  }
  return (
    <Card ref={card} aria-labelledby="topics" tabIndex={-1} className="outline-none">
      <h2 id="topics" className="text-lg leading-7 font-bold">Chủ đề</h2>
      <div className="mt-2">
        {topics ? (
          topics.length ? <ul>{topics.map((topic) => <Topic key={topic.id} topic={topic} card={card} />)}</ul>
            : <p className="py-2 text-sm text-(--text-2)">Chia môn thành từng phần để dễ ôn, ví dụ “Đạo hàm” hay “Tích phân”.</p>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-3 py-2 text-sm"><p role="alert" className="flex-1">Chưa tải được chủ đề. {messageOf(error)}</p><Button onClick={() => void refetch()}>Thử lại</Button></div>
        ) : <div role="status" aria-busy="true" aria-label="Đang tải chủ đề" className="grid gap-3 py-2"><Skeleton className="w-3/5" /><Skeleton className="w-2/5" /></div>}
      </div>
      <form ref={form.formRef} noValidate aria-label="Thêm chủ đề" className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="flex items-start gap-2">
          <Field ref={name} label="Chủ đề mới" autoComplete="off" maxLength={120} className="flex-1" value={form.values.name} error={form.problems.name}
            onChange={(e) => form.set({ name: e.target.value })} />
          <Button type="submit" loading={form.saving} className="mt-[26px]">Thêm</Button>
        </div>
        <FormNotes form={form} />
      </form>
    </Card>
  );
}

function Topic({ topic, card }: { topic: TopicDTO; card: RefObject<HTMLElement | null> }) {
  const cache = useQueryClient(), KEY = topicsOf(topic.subjectId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-(--separator) py-1.5 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium wrap-anywhere">{topic.name}</p>
        {topic.notes && <p className="text-[13px] wrap-anywhere whitespace-pre-line text-(--text-2)">{topic.notes}</p>}
      </div>
      <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${topic.name}`}><Ellipsis aria-hidden /></IconButton>}>
        <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setEditing(true)}>Sửa</MenuItem>
        <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting(true)}>Xóa chủ đề</MenuItem>
      </Menu>
      <TopicDialog open={editing} onOpenChange={setEditing} topic={topic} />
      <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa chủ đề này?" description={`“${topic.name}” và ghi chú của nó sẽ bị xóa, không khôi phục được.`}
        version={topic.version} returnFocus={card}
        run={async (opts) => {
          await api("DELETE", `/topics/${topic.id}`, undefined, opts);
          cache.setQueryData<TopicDTO[]>(KEY, (list) => list?.filter(({ id }) => id !== topic.id));
        }}
        reload={() => cache.invalidateQueries({ queryKey: KEY })} />
    </li>
  );
}

function TopicDialog({ open, onOpenChange, topic }: { open: boolean; onOpenChange: (open: boolean) => void; topic: TopicDTO }) {
  const cache = useQueryClient(), id = useId();
  const put = (next: TopicDTO) => cache.setQueryData<TopicDTO[]>(topicsOf(topic.subjectId), (list) => list?.map((t) => (t.id === next.id ? next : t)));
  const form = useEditForm<TopicDTO, { name: string; notes: string }>({
    latest: topic,
    read: (t) => ({ name: t!.name, notes: t!.notes ?? "" }),
    check: ({ name }) => ({ name: name.trim() ? undefined : "Nhập tên chủ đề." }),
    send: (changed, _, opts) => api("PATCH", `/topics/${topic.id}`, changed, opts),
    reload: async () => {
      const newest = await api<TopicDTO>("GET", `/topics/${topic.id}`);
      put(newest);
      return newest;
    },
  });
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result !== "unchanged") put(result.saved);
    onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Sửa chủ đề"
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu thay đổi</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên chủ đề" autoComplete="off" maxLength={120} value={form.values.name} error={form.problems.name} onChange={(e) => form.set({ name: e.target.value })} />
        <Textarea label="Ghi chú" maxLength={5000} value={form.values.notes} error={form.problems.notes} onChange={(e) => form.set({ notes: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Dialog>
  );
}
