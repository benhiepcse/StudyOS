"use client";

import { Copy, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { IconButton } from "@/shared/ui/IconButton";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Textarea } from "@/shared/ui/Textarea";
import type { Clash } from "../domain";
import {
  addSession, changeDates, copyDates, fullDay, newTimetable, ruleInput, ruleProblems, sameDates, sessionDates, timetableInput, timetableProblems,
  type SessionValues, type TimetableValues,
} from "../eventForm";
import type { Rule, Series } from "../series";
import { FormSheet, useSaved, type FormSheetProps } from "./FormSheet";
import { RuleFields } from "./RuleFields";
import { SubjectSelect } from "./SubjectSelect";

const MAX_SESSIONS = 20; // the limit of the server, for one save

export interface TimetableFormProps extends FormSheetProps {
  /** The subject that is chosen at first. */
  subjectId?: string;
}

/** Adds the weekly sessions of one subject, all of them in one save. */
export function TimetableForm({ open, onOpenChange, subjectId }: TimetableFormProps) {
  const subjects = useSubjects().data ?? [];
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const { saved, finish } = useSaved({ open, onOpenChange });
  const form = useEditForm<{ version: number; series: Series[]; warnings: Clash[] }, TimetableValues>({
    latest: null,
    read: () => newTimetable(subjectId, subjects.find(({ id }) => id === subjectId)?.name),
    check: timetableProblems,
    // The answer is several rules, each with its own version. The form only adds, so it needs none.
    send: async (_, values, opts) => ({ version: 0, ...await api<{ series: Series[]; warnings: Clash[] }>("POST", "/event-series", timetableInput(values), opts) }),
  });
  const { values, problems, set } = form;
  const setSession = (key: number, change: Partial<SessionValues>) => set({ sessions: values.sessions.map((s) => (s.key === key ? { ...s, ...change } : s)) });

  const list = useRef<HTMLDivElement>(null), addButton = useRef<HTMLButtonElement>(null);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    if (added) list.current?.querySelector<HTMLElement>("fieldset:last-of-type [role=combobox]")?.focus();
  }, [added]);

  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    const { series, warnings } = result.saved;
    finish({ title: `Đã thêm ${series.length} buổi mỗi tuần của “${series[0]!.title}”`, warnings });
  }
  return (
    <FormSheet {...{ open, onOpenChange, form, saved }} title="Thêm thời khóa biểu" submit="Lưu thời khóa biểu" onSubmit={() => void save()}>
      <SubjectSelect value={values.subjectId} error={problems.subjectId}
        onPick={(id, name) => {
          const before = subjects.find((s) => s.id === values.subjectId)?.name ?? "";
          set({ subjectId: id, ...(values.title.trim() === "" || values.title === before ? { title: name } : {}) });
        }} />
      <Field label="Tên hiện trên lịch" autoComplete="off" maxLength={200} placeholder="Ví dụ: Toán cao cấp" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
      <div>
        <div className="grid grid-cols-2 items-start gap-3">
          <DateField label="Từ ngày" {...{ today, weekStart }} value={values.startDate} error={problems.startDate} onValueChange={(startDate) => set(changeDates(values, { startDate }))} />
          <DateField label="Đến ngày" {...{ today, weekStart }} value={values.endDate} error={problems.endDate} onValueChange={(endDate) => set(changeDates(values, { endDate }))} />
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Ngày chung cho các buổi bên dưới.</p>
        {values.sessions.some((session) => !sameDates(session, values)) && (
          <Button className="mt-2" onClick={() => set({ sessions: copyDates(values) })}><Copy aria-hidden />Chép vào mọi buổi</Button>
        )}
      </div>
      <div ref={list} className="grid gap-4">
        {values.sessions.map((session, i) => (
          <SessionFields key={session.key} session={session} index={i} own={!sameDates(session, values)} problem={(field) => problems[`sessions.${i}.${field}`]}
            {...{ today, weekStart }} set={(change) => setSession(session.key, change)}
            onRemove={values.sessions.length > 1 ? () => { set({ sessions: values.sessions.filter((s) => s !== session) }); addButton.current!.focus(); } : undefined} />
        ))}
      </div>
      <div>
        <Button ref={addButton} disabled={values.sessions.length >= MAX_SESSIONS} onClick={() => { set({ sessions: addSession(values) }); setAdded((n) => n + 1); }}><Plus aria-hidden />Thêm buổi</Button>
        {values.sessions.length >= MAX_SESSIONS && <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Mỗi lần lưu tối đa {MAX_SESSIONS} buổi. Lưu rồi thêm tiếp.</p>}
      </div>
      <Textarea label="Ghi chú" maxLength={5000} placeholder="Ví dụ: tên giảng viên" value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
    </FormSheet>
  );
}

function SessionFields({ session, index, own, problem, today, weekStart, set, onRemove }: {
  session: SessionValues; index: number;
  /** Has other dates than the common ones. */
  own: boolean;
  problem: (field: string) => string | undefined; today: string; weekStart: number; set: (change: Partial<SessionValues>) => void; onRemove?: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const dates = Object.values(ruleProblems(session)).some(Boolean) ? [] : sessionDates(ruleInput(session) as Rule);
  return (
    <fieldset className="grid min-w-0 gap-4 border-t border-(--separator) pt-3">
      <legend className="sr-only">Buổi {index + 1}</legend>
      <div className="flex min-h-9 items-center justify-between pointer-coarse:min-h-11">
        <p aria-hidden className="text-[0.9375rem] font-semibold">Buổi {index + 1}</p>
        {onRemove && <IconButton label={`Bỏ buổi ${index + 1}`} onClick={onRemove}><X aria-hidden /></IconButton>}
      </div>
      <RuleFields value={session} problem={problem} set={set}>
        {asked || own || problem("startDate") || problem("endDate") ? (
          <div className="grid grid-cols-2 items-start gap-3">
            <DateField label="Từ ngày" {...{ today, weekStart }} value={session.startDate} error={problem("startDate")} onValueChange={(startDate) => set({ startDate })} />
            <DateField label="Đến ngày" {...{ today, weekStart }} value={session.endDate} error={problem("endDate")} onValueChange={(endDate) => set({ endDate })} />
          </div>
        ) : <div><Button onClick={() => setAsked(true)}>Đặt ngày riêng</Button></div>}
      </RuleFields>
      {/* With every other week this shows whether it is the right week. */}
      {dates.length > 0 && <p className="text-[0.8125rem] text-(--text-2)">{dates.length} buổi, buổi đầu {fullDay(dates[0]!)}.</p>}
    </fieldset>
  );
}
