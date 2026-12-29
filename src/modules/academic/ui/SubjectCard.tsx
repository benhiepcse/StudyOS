import { Award, CalendarClock, GraduationCap } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { StudyNow } from "@/modules/focus/ui/StudyNow";
import { dayLabel, localParts } from "@/shared/time/local";
import type { SubjectDTO, SubjectOverviewDTO } from "../service";
import type { GradeSummaryDTO } from "@/modules/grades/domain";
import { brief, showNumber } from "@/modules/grades/form";
import { SubjectIcon } from "./SubjectIcon";

/** One subject: its colour, how many of its tasks are done, and its next class and exam. Flat, on the glass of the list.
    `overview` is null for a subject with neither, and undefined until it is known. */
export function SubjectCard({ subject, overview, grades, now, timezone }: { subject: SubjectDTO; overview: SubjectOverviewDTO | null | undefined; grades?: GradeSummaryDTO; now: number; timezone: string }) {
  const color = `var(--mod-${subject.color})`, today = localParts(now, timezone).date;
  const when = (startAt: string) => { const { date, time } = localParts(startAt, timezone); return `${dayLabel(date, today)}, ${time}`; };
  const { done = 0, total = 0, nextClass, nextExam } = overview ?? {};
  return (
    // Only the name is the link, so that is all a screen reader says of it; it covers the whole card.
    <div className="flat-button tinted-card relative flex h-full flex-col overflow-clip rounded-2xl bg-(--flat-chip) outline-offset-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-(--ring)" style={{ "--tone": color } as CSSProperties}>
      <span aria-hidden className="bar h-1 shrink-0 bg-(--tone)" />
      <span className="flex flex-1 flex-col gap-3 p-4">
        <span className="flex items-center gap-3">
          <SubjectIcon color={subject.color} className="size-11" />
          <Link href={`/subjects/${subject.id}`} className="min-w-0 flex-1 outline-none after:absolute after:inset-0">
            <span className="line-clamp-2 text-base leading-[22px] font-bold wrap-anywhere">{subject.name}</span>
            {subject.archivedAt && <span className="block text-[0.8125rem] text-(--text-2)">Đã lưu trữ</span>}
          </Link>
          {/* Over the link that covers the card. */}
          {!subject.archivedAt && <StudyNow link={`subject:${subject.id}`} name={subject.name} className="z-10" />}
        </span>
        {overview !== undefined && (
          <span className="flex flex-1 flex-col gap-3">
            <span className="mt-auto grid gap-1.5 text-[0.8125rem]">
              <span className="flex justify-between gap-3 text-(--text-2)"><span>{total ? "Task đã xong" : "Chưa có task"}</span>{total > 0 && <span className="font-semibold text-foreground tabular-nums">{done}/{total}</span>}</span>
              <span aria-hidden className="recess h-2 overflow-hidden rounded-full bg-(--flat-trough)"><span className="bar block h-full rounded-full bg-(--tone)" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></span>
            </span>
            <span className="grid gap-1 text-[0.8125rem] leading-[18px] text-(--text-2) [&_svg]:mt-px [&_svg]:size-4 [&_svg]:shrink-0">
              <span className="flex gap-2"><CalendarClock aria-hidden /><span className="min-w-0 wrap-anywhere">{nextClass ? `Buổi tới: ${[when(nextClass.startAt), nextClass.location].filter(Boolean).join(" · ")}` : "Hai tuần tới không có buổi học"}</span></span>
              {nextExam && <span className="flex gap-2"><GraduationCap aria-hidden /><span className="min-w-0 wrap-anywhere">{nextExam.title}: {when(nextExam.startAt)}</span></span>}
              {grades?.result && <span className="flex gap-2"><Award aria-hidden /><span className="min-w-0 wrap-anywhere">{grades.result.state === "final" ? <>Điểm tổng kết: <b className="font-semibold text-foreground">{[showNumber(grades.result.score), grades.result.band].filter(Boolean).join(" · ")}</b></> : brief(grades.result)}</span></span>}
            </span>
          </span>
        )}
      </span>
    </div>
  );
}
