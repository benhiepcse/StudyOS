"use client";

import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import type { SubjectColor } from "@/modules/academic/schema";
import { ColorPicker, freeColor } from "@/modules/academic/ui/ColorPicker";
import { api } from "@/shared/http/client";
import { fieldErrors, messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Popover } from "@/shared/ui/Popover";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/Toast";
import type { HubTaskDTO, LabelDTO } from "../domain";
import type { HubWork, TaskParts } from "../queries";
import { useTicks } from "./PartSection";
import { LabelName } from "./TaskCard";

/** The labels of a task, and the list of the hub to pick them from, add to and change. */
export function TaskLabels({ task, work, parts }: { task: HubTaskDTO; work: HubWork; parts: TaskParts }) {
  const labels = work.data!.labels, opener = useRef<HTMLButtonElement>(null), { shown, tick } = useTicks();
  // Counted, so that every new label starts with an empty form.
  const [form, setForm] = useState<{ label: LabelDTO | null; n: number; open: boolean }>({ label: null, n: 0, open: false });
  const edit = (label: LabelDTO | null) => setForm(({ n }) => ({ label, n: n + 1, open: true }));
  const put = (label: LabelDTO, on: boolean) => tick(label.id, on, () => parts.label(label.id, on).catch((error) => {
    toast({ title: on ? `Chưa gắn được nhãn “${label.name}”` : `Chưa gỡ được nhãn “${label.name}”`, description: fieldErrors(error).labelIds?.[0] ?? messageOf(error), tone: "error" });
    return work.refresh().catch(() => {});
  }));
  const own = labels.filter(({ id }) => shown(id, task.labelIds.includes(id)));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {own.map((label) => <LabelName key={label.id} label={label} />)}
      <Popover align="end" title="Nhãn của task" description={labels.length ? "Nhãn dùng chung cho cả nhóm." : "Nhóm chưa có nhãn nào. Nhãn giúp gom các việc cùng loại, ví dụ “Phần cứng”."} doneLabel={labels.length ? "Xong" : undefined}
        trigger={<Button ref={opener}><Tag aria-hidden />{own.length ? "Đổi nhãn" : "Gắn nhãn"}</Button>}>
        {labels.length > 0 && (
          <ul aria-label="Nhãn của nhóm">
            {labels.map((label) => (
              <li key={label.id} className="flex items-center gap-1">
                <Checkbox className="min-w-0 flex-1" label={<LabelName label={label} />} checked={shown(label.id, task.labelIds.includes(label.id))} onCheckedChange={(on) => void put(label, on === true)} />
                <IconButton label={`Sửa nhãn ${label.name}`} className="bg-transparent hover:bg-(--flat-chip)" onClick={() => edit(label)}><Pencil aria-hidden /></IconButton>
              </li>
            ))}
          </ul>
        )}
        <div><Button onClick={() => edit(null)}><Plus aria-hidden />Tạo nhãn</Button></div>
      </Popover>
      <LabelSheet key={form.n} work={work} label={form.label && (labels.find(({ id }) => id === form.label!.id) ?? form.label)} open={form.open} onOpenChange={(open) => setForm((old) => ({ ...old, open }))}
        returnFocus={opener} onMade={(label) => void put(label, true)} />
    </div>
  );
}

interface LabelSheetProps {
  work: HubWork;
  /** Null for a new one. */
  label: LabelDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: RefObject<HTMLElement | null>;
  onMade: (label: LabelDTO) => void;
}

/** The name and colour of a label of the hub. Changing or deleting it does so for every task that has it. */
function LabelSheet({ work, label, open, onOpenChange, returnFocus, onMade }: LabelSheetProps) {
  const id = useId(), [deleting, setDeleting] = useState(false), { labels, tasks } = work.data!;
  const form = useEditForm<LabelDTO, { name: string; color: SubjectColor }>({
    latest: label,
    read: (one) => (one ? { name: one.name, color: one.color } : { name: "", color: freeColor(labels.map(({ color }) => color)) }),
    check: ({ name }) => ({ name: name.trim() ? undefined : "Nhập tên nhãn." }),
    send: (changed, values, opts) => (label ? api("PATCH", `/hub-labels/${label.id}`, changed, opts) : api("POST", `/hubs/${work.hubId}/labels`, values, opts)),
    reload: () => work.newestLabel(label!.id),
  });
  const { values, problems, set } = form, used = label ? tasks.filter(({ labelIds }) => labelIds.includes(label.id)).length : 0;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result !== "unchanged") {
      await work.refresh().catch(() => {});
      if (!label) onMade(result.saved);
    }
    onOpenChange(false);
  }
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} returnFocus={returnFocus} title={label ? "Sửa nhãn" : "Tạo nhãn"}
        description={used > 1 ? `Đang gắn ở ${used} task. Sửa ở đây là đổi ở mọi task đó.` : undefined}
        footer={<>
          <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
          <Button variant="primary" type="submit" form={id} loading={form.saving}>{label ? "Lưu nhãn" : "Tạo nhãn"}</Button>
        </>}>
        <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Tên nhãn" autoComplete="off" maxLength={30} placeholder="Ví dụ: Phần cứng" value={values.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
          <ColorPicker value={values.color} onValueChange={(color) => set({ color })} />
          {/* The question comes instead of this form, not over it: two dialogs at once are more glass than a screen may have. */}
          {label && <div><Button variant="danger" disabled={form.saving} onClick={() => { onOpenChange(false); setDeleting(true); }}><Trash2 aria-hidden />Xóa nhãn</Button></div>}
          <FormNotes form={form} />
        </form>
      </Sheet>
      {label && (
        <ConfirmDelete open={deleting} onOpenChange={setDeleting} returnFocus={returnFocus} title={`Xóa nhãn “${label.name}”?`} version={label.version}
          description={used ? `Nhãn bị gỡ khỏi ${used} task của nhóm. Các task vẫn còn.` : "Chưa task nào dùng nhãn này."}
          run={async (opts) => {
            await api("DELETE", `/hub-labels/${label.id}`, undefined, opts);
            await work.refresh().catch(() => {});
          }}
          reload={() => work.newestLabel(label.id)} />
      )}
    </>
  );
}
