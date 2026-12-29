"use client";

import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Textarea } from "@/shared/ui/Textarea";
import type { Clash } from "../domain";
import { fullDay, NONE, readRule, ruleInput, ruleProblems, sessionDates, sessionOf, whenInput, whenProblems, type RuleValues, type SeriesDetail, type When } from "../eventForm";
import { patchSeries, useCalendarWrites } from "../eventQueries";
import type { Series } from "../series";
import { FormSheet, useSaved, type FormSheetProps } from "./FormSheet";
import { RuleFields } from "./RuleFields";
import { SubjectSelect } from "./SubjectSelect";
import { WhenFields } from "./WhenFields";

export type Scope = "one" | "following" | "all";
/** The rule as saved, with what the answer says besides. */
type SavedSeries = Series & { droppedExceptions?: number; warnings?: Clash[] };

/** Said where the times are not those of the profile. */
export function ZoneNote({ timezone }: { timezone: string }) {
  return usePerson().timezone === timezone ? null : <p className="text-[0.8125rem] text-(--text-2)">Giờ của lịch này theo múi giờ {timezone}.</p>;
}

/** Another time or place for one session. */
export function OneSessionForm({ open, onOpenChange, series, date }: FormSheetProps & { series: SeriesDetail; date: string }) {
  const { newestSeries } = useCalendarWrites(), { saved, finish } = useSaved({ open, onOpenChange });
  const form = useEditForm<SeriesDetail & { warnings?: Clash[] }, When & { location: string }>({
    latest: series,
    read: (record) => {
      const { start, end, location } = sessionOf(record!, date);
      return { start, end, location: location ?? "" };
    },
    check: whenProblems,
    async send({ start, end, location }, values, opts) {
      const patch = { ...((start || end) && whenInput(values)), ...(location !== undefined && { location }) };
      const reply = await patchSeries(series.id, { scope: "one", occurrenceDate: date, patch }, opts);
      return { ...reply.series, exceptions: [], warnings: reply.warnings };
    },
    reload: () => newestSeries(series.id),
  });
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return onOpenChange(false);
    finish({ title: `Đã lưu buổi ${fullDay(date)}`, description: "Các buổi khác giữ nguyên.", warnings: result.saved.warnings ?? [] });
  }
  return (
    <FormSheet {...{ open, onOpenChange, form, saved }} title="Sửa một buổi" description={`${series.title}, buổi ${fullDay(date)}`} submit="Lưu thay đổi" onSubmit={() => void save()}>
      <WhenFields value={form.values} problems={form.problems} onChange={form.set} />
      <Field label="Địa điểm" autoComplete="off" maxLength={200} value={form.values.location} error={form.problems.location} onChange={(e) => form.set({ location: e.target.value })} />
      <ZoneNote timezone={series.timezone} />
    </FormSheet>
  );
}

type Values = RuleValues & { title: string; subjectId: string; notes: string };

/** The rule itself: from `from` on, which is the original date of a session, or without it from beginning to end. */
export function RuleForm({ open, onOpenChange, series, from }: FormSheetProps & { series: Series; from?: string }) {
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const { newestSeries } = useCalendarWrites(), { saved, finish } = useSaved({ open, onOpenChange });
  const form = useEditForm<SavedSeries, Values>({
    latest: series,
    read: (record) => ({ ...readRule(record!), title: record!.title, subjectId: record!.subjectId ?? NONE, notes: record!.notes ?? "" }),
    check: (values) => ({ title: values.title.trim() ? undefined : "Nhập tên hiện trên lịch.", ...ruleProblems(values) }),
    async send({ title, subjectId, notes, ...rule }, _, opts) {
      const patch = {
        ...ruleInput(rule), ...(title !== undefined && { title }), ...(notes !== undefined && { notes }),
        ...(subjectId !== undefined && { subjectId: subjectId === NONE ? null : subjectId }),
      };
      const { series: next, droppedExceptions, warnings } = await patchSeries(series.id, from ? { scope: "following", occurrenceDate: from, patch } : { scope: "all", patch }, opts);
      return { ...next, droppedExceptions, warnings };
    },
    reload: () => newestSeries(series.id),
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return onOpenChange(false);
    const { title, droppedExceptions = 0, warnings = [] } = result.saved;
    finish({
      title: `Đã lưu lịch “${title}”`, warnings,
      description: `Áp dụng từ buổi ${fullDay(sessionDates(result.saved)[0]!)}.${droppedExceptions ? ` ${droppedExceptions} buổi từng được dời, hủy hoặc đổi địa điểm riêng đã mất thay đổi đó.` : ""}`,
    });
  }
  return (
    <FormSheet {...{ open, onOpenChange, form, saved }} title={from ? "Sửa từ buổi này trở đi" : "Sửa tất cả các buổi"}
      description={from ? `${series.title}, từ buổi ${fullDay(from)}` : `${series.title}, cả những buổi đã qua`} submit="Lưu thay đổi" onSubmit={() => void save()}>
      <RuleFields value={values} problem={(field) => problems[field]} set={set}>
        <div className={from ? undefined : "grid grid-cols-2 items-start gap-3"}>
          {!from && <DateField label="Từ ngày" {...{ today, weekStart }} value={values.startDate} error={problems.startDate} onValueChange={(startDate) => set({ startDate })} />}
          <DateField label="Đến ngày" {...{ today, weekStart }} value={values.endDate} error={problems.endDate} onValueChange={(endDate) => set({ endDate })} />
        </div>
      </RuleFields>
      <ZoneNote timezone={series.timezone} />
      <Field label="Tên hiện trên lịch" autoComplete="off" maxLength={200} value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
      <SubjectSelect value={values.subjectId} error={problems.subjectId} onPick={(subjectId) => set({ subjectId })} />
      <Textarea label="Ghi chú" maxLength={5000} value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
    </FormSheet>
  );
}
