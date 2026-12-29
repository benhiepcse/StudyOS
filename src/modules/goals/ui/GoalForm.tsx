"use client";

import { FormSheet, type FormSheetProps } from "@/modules/calendar/ui/FormSheet";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { GOAL_PERIODS, type GoalDTO } from "../domain";
import { changePeriod, goalProblems, PERIOD_NAMES, readGoal, type GoalValues } from "../form";
import { useGoal, useGoalWrites } from "../queries";
import { GoalScope } from "./GoalScope";

const PERIODS = GOAL_PERIODS.map((value) => ({ value, label: PERIOD_NAMES[value] }));

export interface GoalFormProps extends FormSheetProps {
  /** The goal to edit; the form loads it. Leave it out for a new one. */
  goalId?: string;
}

/** Adds or edits a goal. Keep it mounted and use `open`: what was typed is still there after closing it by accident. */
export const GoalForm = (props: GoalFormProps) => <OneGoal key={props.goalId ?? "new"} {...props} />;

function OneGoal({ open, onOpenChange, goalId }: GoalFormProps) {
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const query = useGoal(goalId, open), goal = query.data ?? null, { refresh, reload } = useGoalWrites();
  const form = useEditForm<GoalDTO, GoalValues>({
    latest: goal,
    read: (record) => readGoal(record, today, weekStart),
    check: goalProblems,
    // Only what changed: a goal can have more tasks than a request may name, once a subject of it was deleted.
    send: (changed, values, opts) => goalId ? api("PATCH", `/goals/${goalId}`, changed, opts) : api("POST", "/goals", values, opts),
    reload: () => reload(goalId!),
  });
  const { values, problems, set } = form;

  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    void refresh();
    toast({ title: goalId ? `Đã lưu mục tiêu “${result.saved.title}”` : `Đã thêm mục tiêu “${result.saved.title}”`, tone: "success" });
  }
  return (
    <FormSheet {...{ open, onOpenChange, form }} saved={null} title={goalId ? "Sửa mục tiêu" : "Thêm mục tiêu"} submit={goalId ? "Lưu thay đổi" : "Lưu mục tiêu"} onSubmit={() => void save()}
      loading={goalId && !goal ? <LoadNote what="mục tiêu" query={query} /> : undefined}>
      <Field label="Tên mục tiêu" autoComplete="off" maxLength={200} placeholder="Ví dụ: Đạt IELTS 7.5" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
      <div>
        <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Mục tiêu theo</p>
        <Segmented label="Mục tiêu theo" options={PERIODS} value={values.period} onValueChange={(period) => set(changePeriod(values, period, today, weekStart))} />
      </div>
      <DateField label="Ngày cuối" {...{ today, weekStart }} value={values.dueOn} error={problems.dueOn} onValueChange={(dueOn) => set({ dueOn })} />
      <GoalScope {...{ open, goal, values, set }} problem={problems.subjectIds ?? problems.taskIds ?? problems.topicIds} />
    </FormSheet>
  );
}
