"use client";

import { CalendarClock, MapPin, Route } from "lucide-react";
import Link from "next/link";
import type { SubjectDTO } from "@/modules/academic/service";
import { fullDay, hours, readWhen } from "@/modules/calendar/eventForm";
import type { ExamDTO } from "../domain";
import { countdown } from "../form";

export interface ExamCardProps {
  exam: ExamDTO;
  /** Shown with the exam; leave it out where everything is about one subject. */
  subject?: SubjectDTO;
  now: number;
  timezone: string;
  onOpen: () => void;
}

/** From an exam to a plan for learning towards it, filled in already. */
export const planHref = ({ id, subjectId }: ExamDTO) => `/study-plans/new?subject=${subjectId}&exam=${id}`;

/** One exam: how long there is until then, and when and where it is. Flat, on the glass of the list. */
export function ExamCard({ exam, subject, now, timezone, onOpen }: ExamCardProps) {
  const { label, days, past } = countdown(exam, now, timezone), when = readWhen(exam, timezone);
  const plan = !past && exam.subjectId;
  return (
    <div className="grid h-full content-start gap-1.5">
    <button type="button" onClick={onOpen} className="flat-button flex h-full w-full items-center gap-4 rounded-2xl bg-(--flat-chip) p-3.5 text-left">
      {!past && (
        <span className="grid min-h-[68px] w-[76px] shrink-0 place-content-center justify-items-center rounded-xl bg-(--flat-trough) px-1 text-center">
          <span className="sr-only">{label}.</span>
          {days === undefined ? <span aria-hidden className="text-[0.8125rem] leading-4 font-bold">{label}</span> : (
            <span aria-hidden className="grid text-xs leading-4 font-medium">Còn<span className="font-heading text-2xl leading-7 font-bold tabular-nums">{days}</span>ngày</span>
          )}
        </span>
      )}
      <span className="grid min-w-0 flex-1 gap-1 text-[0.8125rem] text-(--text-2) [&_svg]:size-3.5 [&_svg]:shrink-0">
        <span className="text-[0.9375rem] leading-5 font-semibold wrap-anywhere text-foreground">{exam.title}</span>
        {subject && (
          <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: `var(--mod-${subject.color})` }} /><span className="truncate">{subject.name}</span></span>
        )}
        <span className="flex items-center gap-1.5 tabular-nums"><CalendarClock aria-hidden />{fullDay(when.start.date)}, {hours(when)}</span>
        {exam.location && <span className="flex min-w-0 items-center gap-1.5"><MapPin aria-hidden /><span className="min-w-0 wrap-anywhere">{exam.location}</span></span>}
      </span>
    </button>
    {plan && <Link href={planHref(exam)} className="flex min-h-9 w-fit items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-semibold text-(--glass-accent-ink) hover:bg-(--flat-chip) pointer-coarse:min-h-11"><Route aria-hidden className="size-4" />Lập kế hoạch ôn thi<span className="sr-only">: {exam.title}</span></Link>}
    </div>
  );
}
