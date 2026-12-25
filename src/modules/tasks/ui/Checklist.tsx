"use client";

import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import type { TaskDTO } from "../domain";
import type { useTaskWrites } from "../queries";
import { RenameItem } from "./RenameItem";

type Item = TaskDTO["checklist"][number];
type Write = ReturnType<typeof useTaskWrites>["checklist"];

/** The steps of a task. Several can be ticked quickly one after another: each shows at once and is saved in turn. */
export function Checklist({ task, write, reload }: { task: TaskDTO; write: Write; reload: () => Promise<unknown> }) {
  const card = useRef<HTMLElement>(null), title = useRef<HTMLInputElement>(null);
  const [wanted, setWanted] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<{ item: Item; open: boolean } | null>(null);
  useRowFocus(card);
  const form = useEditForm<TaskDTO, { title: string }>({
    latest: null,
    read: () => ({ title: "" }),
    check: (values) => ({ title: values.title.trim() ? undefined : "Nhập tên mục." }),
    send: (_, values, { idempotencyKey }) => write(task, "POST", null, values, idempotencyKey),
  });
  const failed = (error: unknown) => {
    void reload().catch(() => {});
    toast({ title: "Chưa lưu được checklist", description: messageOf(error), tone: "error" });
  };
  async function tick(item: Item, checked: boolean) {
    setWanted((old) => ({ ...old, [item.id]: checked }));
    await write(task, "PATCH", item.id, { checked }).catch(failed);
    // Only this tick's own mark: a later press on the same item is still on its way.
    setWanted(({ [item.id]: now, ...rest }) => (now === checked || now === undefined ? rest : { ...rest, [item.id]: now }));
  }
  const items = task.checklist.map((item) => ({ ...item, checked: wanted[item.id] ?? item.checked }));
  const done = items.filter(({ checked }) => checked).length;
  return (
    <Card ref={card} aria-labelledby="checklist" tabIndex={-1} className="outline-none">
      <h2 id="checklist" className="text-lg leading-7 font-bold">Checklist {items.length > 0 && <span className="ml-1 text-sm font-medium text-(--text-2) tabular-nums">{done}/{items.length}</span>}</h2>
      <ul className="mt-2">
        {items.map((item) => (
          <li key={item.id} data-row className="flex items-center gap-2 border-b border-(--separator) py-1 last:border-0">
            <Checkbox className="min-w-0 flex-1" label={<span className={cn("wrap-anywhere", item.checked && "text-(--text-2) line-through")}>{item.title}</span>} checked={item.checked}
              onCheckedChange={(on) => void tick(item, on === true)} />
            <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${item.title}`} className="bg-transparent hover:bg-(--flat-chip)"><Ellipsis aria-hidden /></IconButton>}>
              <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setRenaming({ item, open: true })}>Đổi tên</MenuItem>
              <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => void write(task, "DELETE", item.id, undefined).catch(failed)}>Xóa mục</MenuItem>
            </Menu>
          </li>
        ))}
      </ul>
      <form ref={form.formRef} noValidate aria-label="Thêm mục" className="mt-2 grid gap-2"
        onSubmit={async (e) => { e.preventDefault(); if (typeof (await form.save()) !== "string") title.current!.focus(); }}>
        <div className="flex items-start gap-2">
          <Field ref={title} label="Mục mới" autoComplete="off" maxLength={200} className="flex-1" value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
          <Button type="submit" loading={form.saving} className="mt-[26px]">Thêm</Button>
        </div>
        <FormNotes form={form} />
      </form>
      {renaming && <RenameItem key={renaming.item.id} title={renaming.item.title} open={renaming.open} onOpenChange={(open) => setRenaming({ ...renaming, open })} save={(name) => write(task, "PATCH", renaming.item.id, { title: name })} />}
    </Card>
  );
}
