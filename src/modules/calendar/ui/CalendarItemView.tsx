"use client";

import { BookOpen, CalendarDays, CalendarX2, CircleCheck, Flag, GraduationCap, Lock, type LucideIcon, Timer, TriangleAlert } from "lucide-react";
import { cn } from "@/shared/ui/utils";
import type { CalendarItem, CalendarKind } from "../domain";
import { hours, readWhen } from "../eventForm";

/** What each kind is called, and its icon: the colour is that of the subject, and only without one that of the kind. An exam
    keeps its own colour, so that it stands out among the classes of its subject. */
export const KINDS: Record<CalendarKind, { label: string; Icon: LucideIcon; color: string }> = {
  deadline: { label: "Hạn chót", Icon: Flag, color: "tasks" },
  class: { label: "Buổi học", Icon: BookOpen, color: "courses" },
  exam: { label: "Lịch thi", Icon: GraduationCap, color: "exams" },
  event: { label: "Sự kiện", Icon: CalendarDays, color: "hub" },
  block: { label: "Phiên làm việc", Icon: Timer, color: "calendar" },
};
export const toneOf = ({ color, kind }: CalendarItem) => `var(--mod-${(kind !== "exam" && color) || KINDS[kind].color})`;

const STATES = [
  { Icon: CalendarX2, ink: "text-(--glass-danger-ink)", text: "Sau hạn của task", on: (i: CalendarItem) => i.conflict === "DEADLINE_MOVED" },
  { Icon: TriangleAlert, ink: "text-(--glass-warning-ink)", text: "Trùng lịch", on: (i: CalendarItem) => i.conflict === "OVERLAP" },
  { Icon: Lock, ink: "text-(--text-2)", text: "Đã khóa", on: (i: CalendarItem) => i.locked && i.kind !== "deadline" },
  { Icon: CircleCheck, ink: "text-(--glass-success-ink)", text: "Đã xong", on: (i: CalendarItem) => i.completed },
];

const timeOf = ({ startAt, endAt }: CalendarItem, timezone: string) => (endAt ? hours(readWhen({ startAt, endAt }, timezone)) : readWhen({ startAt, endAt: startAt }, timezone).start.time);

/** An item in the hours of a day, or `line` in one line: a short one, one of a month, or a deadline above the hours. */
export function GridItem({ item, line, narrow, timezone }: { item: CalendarItem; line: boolean; narrow: boolean; timezone: string }) {
  const { label, Icon } = KINDS[item.kind], states = STATES.filter(({ on }) => on(item)), time = timeOf(item, timezone);
  const icons = states.map(({ Icon: State, ink, text }) => <State key={text} aria-hidden className={cn("size-3 shrink-0", ink)} />);
  const title = <span className={cn("min-w-0 font-semibold", line && "truncate", item.completed && "line-through")}>{item.title}</span>;
  return (
    <>
      <span className="sr-only">{[`${label}: ${item.title}`, time, item.location, ...states.map(({ text }) => text)].filter(Boolean).join(", ")}</span>
      {line ? (
        <span aria-hidden className={cn("flex min-w-0 items-center gap-1 overflow-hidden leading-4 whitespace-nowrap", narrow ? "text-[11px]" : "text-xs")}>
          <Icon className="size-3 shrink-0" />
          {!narrow && icons}
          {title}
          {!narrow && <span className="shrink-0 tabular-nums">{item.endAt ? time.slice(0, 5) : time}</span>}
        </span>
      ) : (
        <span aria-hidden className={cn("grid max-h-full overflow-hidden", narrow ? "text-[11px] leading-[14px]" : "text-xs leading-4")}>
          {/* The name first: with two items side by side there may be room for no more. */}
          <span className="min-w-0 wrap-anywhere [&_svg]:mr-1 [&_svg]:inline [&_svg]:align-[-1.5px]"><Icon className="size-3" />{icons}{title}</span>
          {!narrow && <span className="tabular-nums">{time}</span>}
          {!narrow && item.location && <span className="min-w-0 wrap-anywhere">{item.location}</span>}
        </span>
      )}
    </>
  );
}

/** An item in the agenda: with room for everything in words. */
export function AgendaItem({ item, subject, timezone }: { item: CalendarItem; subject?: string; timezone: string }) {
  const { label, Icon } = KINDS[item.kind];
  return (
    <span className="flex min-w-0 flex-1 items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-(--on-module)" style={{ background: toneOf(item) }}><Icon aria-hidden className="size-[18px]" /></span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("text-sm font-semibold wrap-anywhere", item.completed && "line-through")}>{item.title}</span>
        <span className="text-[13px] text-(--text-2)"><span className="tabular-nums">{timeOf(item, timezone)}</span>{[label, subject, item.location].filter(Boolean).map((text) => ` · ${text}`)}</span>
        {STATES.filter(({ on }) => on(item)).map(({ Icon: State, ink, text }) => (
          <span key={text} className="flex items-center gap-1 text-xs font-medium"><State aria-hidden className={cn("size-3.5 shrink-0", ink)} />{text}</span>
        ))}
      </span>
    </span>
  );
}
