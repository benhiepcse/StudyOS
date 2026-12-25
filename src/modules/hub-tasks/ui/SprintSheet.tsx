"use client";

import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField, dateProblem } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import type { SprintDTO } from "../domain";
import { nextSprint } from "../plan";
import type { HubWork } from "../queries";

interface Values { name: string; goal: string; startOn: string; endOn: string }

/** Makes a sprint, or edits one. */
export function SprintSheet({ open, onOpenChange, work, sprint }: { open: boolean; onOpenChange: (open: boolean) => void; work: HubWork; sprint: SprintDTO | null }) {
  const id = useId(), { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const form = useEditForm<SprintDTO, Values>({
    latest: sprint,
    read: (one) => (one ? { name: one.name, goal: one.goal ?? "", startOn: one.startOn, endOn: one.endOn } : { goal: "", ...nextSprint(work.data?.sprints ?? [], today) }),
    check: ({ name, startOn, endOn }) => ({
      name: name.trim() ? undefined : "Nhập tên Sprint.",
      startOn: startOn ? dateProblem(startOn) : "Chọn ngày bắt đầu.",
      endOn: endOn ? dateProblem(endOn) ?? (endOn < startOn ? "Ngày kết thúc phải từ ngày bắt đầu trở đi." : undefined) : "Chọn ngày kết thúc.",
    }),
    send: (changed, values, opts) => (sprint ? api("PATCH", `/sprints/${sprint.id}`, changed, opts) : api("POST", `/hubs/${work.hubId}/sprints`, values, opts)),
    reload: () => work.newestSprint(sprint!.id),
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    void work.refresh().catch(() => {});
    toast({ title: sprint ? "Đã lưu Sprint" : `Đã tạo “${result.saved.name}”`, description: sprint ? undefined : "Kéo task từ Backlog vào Sprint, rồi bấm Bắt đầu.", tone: "success" });
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={sprint ? "Sửa Sprint" : "Tạo Sprint"}
      description={sprint ? undefined : "Sprint là một khoảng một, hai tuần mà nhóm chọn trước việc sẽ làm."}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{sprint ? "Lưu thay đổi" : "Tạo Sprint"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên Sprint" autoComplete="off" maxLength={80} value={values.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="grid items-start gap-3 min-[400px]:grid-cols-2">
          <DateField label="Bắt đầu" today={today} weekStart={weekStart} value={values.startOn} error={problems.startOn} onValueChange={(startOn) => set({ startOn })} />
          <DateField label="Kết thúc" today={today} weekStart={weekStart} value={values.endOn} error={problems.endOn} onValueChange={(endOn) => set({ endOn })} />
        </div>
        <Textarea label="Mục tiêu" maxLength={500} placeholder="Hết Sprint này nhóm có gì?" value={values.goal} error={problems.goal} onChange={(e) => set({ goal: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
