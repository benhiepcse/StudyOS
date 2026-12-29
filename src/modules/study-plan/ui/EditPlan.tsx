"use client";

import { useId } from "react";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { StudyPlanDTO } from "../domain";
import { useStudyWrites } from "../queries";
import type { StudyPlanSettings } from "../schema";
import { whenProblems } from "../view";
import { DaySettings } from "./DaySettings";

type Values = { title: string; endDate: string; settings: StudyPlanSettings };

/** Changes a plan that runs. The calendar stays as it is until the person asks for a new arrangement, which is offered at once. */
export function EditPlan({ open, onOpenChange, plan, reload, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; plan: StudyPlanDTO; reload: () => Promise<StudyPlanDTO>; onSaved?: () => void }) {
  const id = useId(), { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date, writes = useStudyWrites();
  const form = useEditForm<StudyPlanDTO, Values>({
    latest: plan,
    read: (record) => ({ title: record!.title, endDate: record!.endDate, settings: record!.settings }),
    check: (values) => {
      const found = whenProblems({ ...values, startDate: plan.startDate, subjectId: "", lessonIds: [], template: "", examId: null, minutes: {} }, plan.startDate, plan.examAt && localParts(plan.examAt, timezone).date);
      return { ...found, endDate: found.endDate ?? (values.endDate !== plan.endDate && values.endDate < today ? "Ngày kết thúc phải từ hôm nay trở đi." : undefined) };
    },
    send: async (changed, _, opts) => { await writes.patch(plan.id, changed, opts); return reload(); },
    reload,
  });
  async function save() {
    const moved = form.values.endDate !== plan.endDate || JSON.stringify(form.values.settings) !== JSON.stringify(plan.settings), result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result !== "unchanged") toast({ title: "Đã lưu kế hoạch", description: moved ? "Các phiên trên lịch vẫn như cũ cho tới khi bạn xếp lại." : undefined, tone: "success", ...(moved && onSaved && { action: { label: "Xếp lại", onClick: onSaved } }) });
  }
  return (
    <Sheet wide open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Sửa kế hoạch"
      footer={<><Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button><Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu</Button></>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Tên kế hoạch" maxLength={200} autoComplete="off" value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
          <DateField label="Kết thúc" {...{ today, weekStart }} value={form.values.endDate} error={form.problems.endDate} onValueChange={(endDate) => form.set({ endDate })} />
        </div>
        <DaySettings settings={form.values.settings} set={(settings) => form.set({ settings })} problems={form.problems} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
