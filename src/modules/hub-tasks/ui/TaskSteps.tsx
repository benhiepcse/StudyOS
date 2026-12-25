"use client";

import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { RenameItem } from "@/modules/tasks/ui/RenameItem";
import { messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import type { ChecklistItemDTO } from "../domain";
import type { TaskParts } from "../queries";
import { PartSection, useDraft, useTicks } from "./PartSection";

/** The small steps of a task. Everybody in the hub can tick, add, rename and delete them. */
export function TaskSteps({ parts, items }: { parts: TaskParts; items: ChecklistItemDTO[] }) {
  const box = useRef<HTMLElement>(null), field = useRef<HTMLInputElement>(null), { shown, tick } = useTicks();
  const [renaming, setRenaming] = useState<{ item: ChecklistItemDTO; open: boolean } | null>(null);
  useRowFocus(box);
  const form = useEditForm<{ version: number }, { title: string }>({
    latest: null,
    read: () => ({ title: "" }),
    check: ({ title }) => ({ title: title.trim() ? undefined : "Nhập tên việc nhỏ." }),
    send: async (_, values, opts) => { await parts.write("POST", `/hub-tasks/${parts.id}/checklist`, values, opts); return { version: 1 }; },
  });
  useDraft(form.dirty && form.values.title.trim() !== "");
  const failed = (error: unknown) => {
    toast({ title: "Chưa lưu được việc nhỏ", description: messageOf(error), tone: "error" });
    void parts.refresh().catch(() => {});
  };
  const rows = items.map((item) => ({ ...item, done: shown(item.id, item.done) })), done = rows.filter((item) => item.done).length;
  return (
    <PartSection box={box} title="Việc nhỏ" count={rows.length > 0 && <>{done}/{rows.length}<span className="sr-only"> đã xong</span></>}>
      <ul className="grid gap-1.5 empty:hidden">
        {rows.map((item) => (
          <li key={item.id} data-row className="flex items-center gap-1 rounded-2xl bg-(--flat-chip) py-0.5 pr-0.5 pl-3">
            <Checkbox className="min-w-0 flex-1" label={<span className={cn("wrap-anywhere", item.done && "text-(--text-2) line-through")}>{item.title}</span>} checked={item.done}
              onCheckedChange={(on) => void tick(item.id, on === true, () => parts.tick(item.id, on === true).catch(failed))} />
            <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${item.title}`} className="bg-transparent hover:bg-(--flat-trough)"><Ellipsis aria-hidden /></IconButton>}>
              <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setRenaming({ item, open: true })}>Đổi tên</MenuItem>
              <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => void parts.write("DELETE", `/hub-checklist/${item.id}`).catch(failed)}>Xóa việc nhỏ</MenuItem>
            </Menu>
          </li>
        ))}
      </ul>
      <form ref={form.formRef} noValidate aria-label="Thêm việc nhỏ" className="mt-1.5 grid gap-2"
        onSubmit={async (e) => { e.preventDefault(); if (typeof (await form.save()) !== "string") field.current?.focus(); }}>
        <div className="flex items-start gap-2">
          <Field ref={field} label="Việc nhỏ mới" autoComplete="off" enterKeyHint="done" maxLength={200} className="flex-1" value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
          <Button type="submit" loading={form.saving} className="mt-[26px]">Thêm</Button>
        </div>
        <FormNotes form={form} />
      </form>
      {renaming && <RenameItem key={renaming.item.id} kind="việc nhỏ" title={renaming.item.title} open={renaming.open} onOpenChange={(open) => setRenaming({ ...renaming, open })}
        save={(title) => parts.write("PATCH", `/hub-checklist/${renaming.item.id}`, { title })} />}
    </PartSection>
  );
}
