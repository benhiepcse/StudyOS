"use client";

import { TriangleAlert } from "lucide-react";
import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField, dateProblem } from "@/shared/ui/DateField";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { HubTaskDTO } from "../domain";
import type { HubWork } from "../queries";
import { lengthOf, MAX_PLANNED, momentsFor, openWaits, plannedSpan, type Span } from "../timeline";

/** What is worth knowing about these days. Nothing of it forbids them. */
function remarks(task: HubTaskDTO, { from, to }: Span, work: HubWork, timezone: string): string[] {
  const { tasks, sprints } = work.data!, due = task.dueAt && localParts(task.dueAt, timezone).date;
  const sprint = sprints.find(({ id }) => id === task.sprintId);
  return [
    ...(due && to > due ? [`Xong sau hạn: hạn của task là ${showDate(due)}.`] : []),
    ...(sprint && (from < sprint.startOn || to > sprint.endOn) ? [`Nằm ngoài ${sprint.name} (${showDate(sprint.startOn)} – ${showDate(sprint.endOn)}).`] : []),
    ...openWaits(task, tasks).flatMap((other) => {
      const span = plannedSpan(other, timezone);
      return span && span.to >= from ? [`Phải chờ “${other.title}”, dự kiến xong ${showDate(span.to)}.`] : [];
    }),
  ];
}

/** The days in which the hub means to do a task: what dragging its bar does, and what a first plan needs. */
export function PlannedSheet({ open, onOpenChange, work, task }: { open: boolean; onOpenChange: (open: boolean) => void; work: HubWork; task: HubTaskDTO }) {
  const id = useId(), { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const old = plannedSpan(task, timezone), before = old ? lengthOf(old) : 0;
  // One value, not two: both days are saved together, and the server speaks of `planned` as a whole.
  const form = useEditForm<HubTaskDTO, { planned: Span }>({
    latest: task,
    read: (one) => ({ planned: (one && plannedSpan(one, timezone)) ?? { from: "", to: "" } }),
    check: ({ planned: { from, to } }) => {
      if (!from && !to) return {};
      const wrong = { from: from ? dateProblem(from) : "Chọn ngày bắt đầu.", to: to ? dateProblem(to) : "Chọn ngày kết thúc." };
      if (wrong.from || wrong.to) return { "planned.start": wrong.from, "planned.end": wrong.to };
      return { "planned.end": to < from ? "Ngày kết thúc phải từ ngày bắt đầu trở đi." : lengthOf({ from, to }) > Math.max(MAX_PLANNED, before) ? `Dài tối đa ${MAX_PLANNED} ngày. Việc dài hơn nên chia nhỏ.` : undefined };
    },
    send: (_, { planned }, opts) => api("PATCH", `/hub-tasks/${task.id}`, { planned: planned.from ? momentsFor(planned, task, timezone) : null }, opts),
    reload: () => work.newestTask(task.id),
  });
  const { values: { planned }, problems } = form, whole = planned.from && planned.to && planned.to >= planned.from && !dateProblem(planned.from) && !dateProblem(planned.to);
  const notes = whole ? remarks(task, planned, work, timezone) : [];
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    work.put(result.saved);
    toast({ title: result.saved.plannedStartAt ? "Đã lưu ngày dự kiến" : "Đã bỏ ngày dự kiến", tone: "success" });
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Ngày dự kiến" description={`“${task.title}”. Khi nào nhóm định làm việc này? Hạn không đổi theo.`}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu ngày</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid items-start gap-3 min-[400px]:grid-cols-2">
          <DateField label="Bắt đầu" today={today} weekStart={weekStart} value={planned.from} error={problems["planned.start"] ?? problems.planned} onValueChange={(from) => form.set({ planned: { ...planned, from } })} />
          <DateField label="Kết thúc" today={today} weekStart={weekStart} value={planned.to} error={problems["planned.end"]} onValueChange={(to) => form.set({ planned: { ...planned, to } })} />
        </div>
        <div role="status" className="empty:hidden">
          {notes.length > 0 && <ul className="grid gap-2">{notes.map((text) => (
            <li key={text} className="flex gap-2 rounded-2xl bg-(--flat-chip) p-3 text-sm"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" /><span className="min-w-0 wrap-anywhere">{text}</span></li>
          ))}</ul>}
        </div>
        {old && (planned.from || planned.to) && <Button className="w-fit" onClick={() => form.set({ planned: { from: "", to: "" } })}>Bỏ ngày dự kiến</Button>}
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
