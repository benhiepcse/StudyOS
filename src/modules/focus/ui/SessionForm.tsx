"use client";

import { useId } from "react";
import { showMinutes } from "@/modules/calendar/plan";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField, dateProblem } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import type { ModalProps } from "@/shared/ui/ModalPanel";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { TimeField, timeProblem } from "@/shared/ui/TimeField";
import { toast } from "@/shared/ui/Toast";
import { linkBody, linkOf, NO_LINK } from "../clock";
import type { FocusDTO } from "../domain";
import { useFocusWrites } from "../queries";
import { LinkField, useLinks } from "./LinkField";

interface Values { link: string; date: string; time: string; minutes: string }
export const minutesOf = ({ focusSec }: Pick<FocusDTO, "focusSec">) => Math.floor(focusSec / 60);
/** What is wrong with a typed number of minutes. */
export function minutesProblem(text: string, max: number, tooMany = `Nhập số nguyên từ 1 đến ${max}.`): string | undefined {
  const value = Number(text);
  return !/^\d+$/.test(text.trim()) || value < 1 ? "Nhập số phút, từ 1 trở lên." : value > max ? tooMany : undefined;
}

export interface SessionFormProps extends Pick<ModalProps, "open" | "onOpenChange" | "returnFocus"> {
  /** The session to correct, or null to write down time that was studied without the clock. */
  session: FocusDTO | null;
  /** The day that a new one starts with. */
  date: string;
  /** Minutes to start with when correcting. */
  minutes?: string;
}

export const SessionForm = (props: SessionFormProps) => <Form key={props.session?.id ?? props.date} {...props} />;

function Form({ open, onOpenChange, returnFocus, session, date, minutes }: SessionFormProps) {
  const id = useId(), { timezone, weekStart } = usePerson(), writes = useFocusWrites();
  const today = localParts(useNow(), timezone).date;
  const links = useLinks(open, session ? { link: linkOf(session), session } : undefined);
  const had = session ? minutesOf(session) : 720;
  const form = useEditForm<FocusDTO, Values>({
    latest: session,
    read: (record) => (record
      ? { link: linkOf(record), date: "", time: "", minutes: String(minutesOf(record)) }
      : { link: NO_LINK, date, time: "", minutes: "" }),
    check: (values) => ({
      minutes: minutesProblem(values.minutes, had, session ? `Phiên này có ${had} phút. Chỉ bớt được, không thêm được.` : undefined),
      ...(session ? {} : {
        date: values.date ? dateProblem(values.date) ?? (values.date > today ? "Chọn hôm nay hoặc một ngày đã qua." : undefined) : "Chọn ngày.",
        time: values.time ? timeProblem(values.time) : "Chọn giờ bắt đầu.",
      }),
    }),
    send: (changed, values, opts) => session
      ? api("PATCH", `/focus/sessions/${session.id}`, { ...(changed.minutes === undefined ? {} : { minutes: Number(values.minutes) }), ...(changed.link === undefined ? {} : linkBody(values.link, true)) }, opts)
      : api("POST", "/focus/manual", { date: values.date, time: values.time, minutes: Number(values.minutes), ...linkBody(values.link) }, opts),
    reload: () => writes.reload(session!, timezone),
  });
  const { values, problems, set } = form;
  // Minutes given from outside count as typed.
  const shown = minutes !== undefined && !form.dirty ? minutes : values.minutes;

  function close() {
    form.reset();
    onOpenChange(false);
  }
  async function save() {
    if (shown !== values.minutes) set({ minutes: shown });
    const result = await form.save();
    if (result === "failed") return;
    if (result !== "unchanged") {
      void writes.refresh();
      toast({ title: session ? "Đã sửa phiên học" : `Đã ghi ${showMinutes(minutesOf(result.saved))} học`, tone: "success" });
    }
    close();
  }
  const start = session && localParts(session.startedAt, timezone);
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={session ? "Sửa phiên học" : "Ghi giờ đã học"} returnFocus={returnFocus}
      description={start ? `${dayLabel(start.date, today)}, bắt đầu lúc ${start.time}.` : "Dùng khi bạn học mà quên bấm đồng hồ."}
      footer={<><Button disabled={form.saving} onClick={close}>Hủy</Button><Button variant="primary" type="submit" form={id} loading={form.saving}>{session ? "Lưu" : "Ghi giờ"}</Button></>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <LinkField links={links} value={values.link} error={problems.taskId ?? problems.hubTaskId ?? problems.subjectId} onValueChange={(link) => set({ link })} />
        {!session && (
          <div className="grid grid-cols-2 gap-3">
            <DateField label="Ngày" today={today} weekStart={weekStart} value={values.date} error={problems.date} onValueChange={(date) => set({ date })} />
            <TimeField label="Bắt đầu lúc" value={values.time} error={problems.time} onValueChange={(time) => set({ time })} />
          </div>
        )}
        <Field label="Số phút đã học" inputMode="numeric" autoComplete="off" value={shown} error={problems.minutes}
          hint={session ? "Chỉ bớt được. Muốn thêm thì ghi một lần học khác." : "Không tính giờ nghỉ."} onChange={(e) => set({ minutes: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
