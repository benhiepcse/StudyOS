"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { hubKey } from "@/modules/hubs/queries";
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
import { toast } from "@/shared/ui/Toast";
import type { MilestoneDTO } from "../domain";

export interface MilestoneSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hubId: string;
  /** The one to edit, or null for a new one. */
  milestone: MilestoneDTO | null;
  reload: () => Promise<MilestoneDTO>;
}

export function MilestoneSheet({ open, onOpenChange, hubId, milestone, reload }: MilestoneSheetProps) {
  const cache = useQueryClient(), id = useId(), { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const form = useEditForm<MilestoneDTO, { title: string; dueOn: string }>({
    latest: milestone,
    read: (one) => ({ title: one?.title ?? "", dueOn: one?.dueOn ?? "" }),
    check: ({ title, dueOn }) => ({ title: title.trim() ? undefined : "Nhập tên mốc.", dueOn: dueOn ? dateProblem(dueOn) : "Chọn ngày." }),
    send: (changed, values, opts) => (milestone ? api("PATCH", `/milestones/${milestone.id}`, changed, opts) : api("POST", `/hubs/${hubId}/milestones`, values, opts)),
    reload,
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    void cache.invalidateQueries({ queryKey: hubKey(hubId) });
    toast({ title: milestone ? "Đã lưu mốc" : `Đã thêm mốc “${result.saved.title}”`, tone: "success" });
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={milestone ? "Sửa mốc" : "Thêm mốc"}
      description={milestone ? undefined : "Mốc là một ngày cả nhóm cần nhớ, như ngày nộp báo cáo."}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{milestone ? "Lưu thay đổi" : "Thêm mốc"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên mốc" autoComplete="off" maxLength={120} placeholder="Ví dụ: Nộp báo cáo giữa kỳ" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
        <DateField label="Ngày" today={today} weekStart={weekStart} value={values.dueOn} error={problems.dueOn} onValueChange={(dueOn) => set({ dueOn })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
