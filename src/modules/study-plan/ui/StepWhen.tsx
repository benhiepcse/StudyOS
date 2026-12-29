"use client";

import type { ExamDTO } from "@/modules/exams/domain";
import { localParts, showDate } from "@/shared/time/local";
import { Card } from "@/shared/ui/Card";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { Draft } from "../view";
import { DaySettings } from "./DaySettings";

const NONE = "none";

/** The second step: from when until when, on which days, and how long. Everything else has a value and is one press away. */
export function StepWhen({ draft, set, today, coming, pickExam, problems }: {
  draft: Draft; set: (changes: Partial<Draft>) => void; today: string; coming: ExamDTO[]; pickExam: (id: string | null) => void; problems: Record<string, string | undefined>;
}) {
  const { timezone, weekStart } = usePerson();
  return (
    <Card aria-labelledby="when" className="grid gap-5">
      <h2 id="when" className="text-lg leading-7 font-bold">Khi nào học</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Tên kế hoạch" maxLength={200} autoComplete="off" value={draft.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
        <Select label="Kỳ thi" value={draft.examId ?? NONE} hint={draft.examId ? "Mọi phiên kết thúc trước giờ thi." : undefined} onValueChange={(value) => pickExam(value === NONE ? null : value)}
          options={[{ value: NONE, label: coming.length ? "Không ôn cho kỳ thi" : "Môn này chưa có lịch thi" }, ...coming.map(({ id, title, startAt }) => ({ value: id, label: `${title}, ${showDate(localParts(startAt, timezone).date)}` }))]} />
        <DateField label="Bắt đầu" {...{ today, weekStart }} value={draft.startDate} error={problems.startDate} onValueChange={(startDate) => set({ startDate })} />
        <DateField label="Kết thúc" {...{ today, weekStart }} value={draft.endDate} error={problems.endDate} onValueChange={(endDate) => set({ endDate })} />
      </div>
      <DaySettings settings={draft.settings} set={(settings) => set({ settings })} problems={problems} />
    </Card>
  );
}
