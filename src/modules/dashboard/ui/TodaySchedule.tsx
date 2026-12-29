"use client";

import { BookOpen, CalendarDays, CalendarOff, GraduationCap, Timer } from "lucide-react";
import Link from "next/link";
import type { CalendarItem } from "@/modules/calendar/domain";
import { addDays, dayLabel, localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { usePerson } from "@/shared/ui/shell/Shell";

// The dashboard leaves deadlines out of the schedule.
const KINDS = {
  class: { Icon: BookOpen, name: "Buổi học" }, exam: { Icon: GraduationCap, name: "Thi" },
  event: { Icon: CalendarDays, name: "Sự kiện" }, block: { Icon: Timer, name: "Phiên làm việc" },
};
const CONFLICTS = { DEADLINE_MOVED: "Sau hạn của task", OVERLAP: "Trùng lịch", BEFORE_LEARNING: "Ôn trước khi học" };

/** Classes, exams, events and sessions of today, in the order of their start. */
export function TodaySchedule({ items, now }: { items: CalendarItem[]; now: number }) {
  const { timezone } = usePerson(), today = localParts(now, timezone).date;
  return (
    <Card aria-labelledby="schedule">
      <h2 id="schedule" className="mb-2 text-lg leading-9 font-bold">Lịch hôm nay</h2>
      {items.length ? <ul>{items.map((item) => <Row key={item.key} item={item} today={today} timezone={timezone} />)}</ul>
        : <EmptyState icon={<CalendarOff />} title="Hôm nay không có lịch" description="Buổi học, sự kiện và phiên làm việc trong ngày sẽ hiện ở đây." />}
    </Card>
  );
}

function Row({ item, today, timezone }: { item: CalendarItem; today: string; timezone: string }) {
  const { Icon, name } = KINDS[item.kind as keyof typeof KINDS];
  const from = localParts(item.startAt, timezone), to = localParts(item.endAt!, timezone);
  // Ending at midnight is still today.
  const last = to.time === "00:00" ? addDays(to.date, -1) : to.date;
  const day = (date: string) => { const label = dayLabel(date, today); return /^(Hôm|Ngày)/.test(label) ? label.toLowerCase() : label; };
  const night = [from.date < today && `từ ${day(from.date)}`, last > today && `đến ${day(last)}`].filter(Boolean).join(" ") || null;
  const href = item.taskId ? `/tasks/${item.taskId}` : item.hub ? `/hubs/${item.hub.id}` : item.subjectId ? `/subjects/${item.subjectId}` : null;
  const title = <span className="block text-[0.9375rem] leading-5 font-medium wrap-anywhere">{item.title}</span>;
  return (
    <li className="flex items-start gap-3 border-b border-(--separator) py-2.5 last:border-0">
      <span aria-hidden className="tile grid size-9 shrink-0 place-items-center rounded-[10px] text-(--on-module) [&_svg]:size-[18px]"
        style={{ backgroundColor: `var(--mod-${item.color ?? "calendar"})` }}><Icon /></span>
      <div className="min-w-0 flex-1">
        {href ? <Link href={href} className="block rounded-lg pointer-coarse:py-3">{title}</Link> : title}
        <p className="mt-0.5 text-[0.8125rem] text-(--text-2)">
          <span className="font-medium whitespace-nowrap text-foreground tabular-nums">{from.time}–{to.time}</span>
          {[night, name, item.location].filter(Boolean).map((part) => ` · ${part}`)}
        </p>
        {item.conflict && <span className="mt-1 block"><Badge tone="warning">{CONFLICTS[item.conflict]}</Badge></span>}
      </div>
    </li>
  );
}
