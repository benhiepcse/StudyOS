"use client";

import { CalendarRange, CircleAlert, CircleCheck, Clock, Flag, IterationCw, Link2, UsersRound, type LucideIcon } from "lucide-react";
import type { GridShape } from "@/modules/calendar/ui/CalendarGrid";
import { hours, readWhen } from "@/modules/calendar/eventForm";
import type { MemberDTO } from "@/modules/hubs/domain";
import { addDays } from "@/shared/time/local";
import { cn } from "@/shared/ui/utils";
import { agendaDay, daysText, orderOf, type HubItem, type HubItemKind } from "../calendar-view";
import { hostOf } from "../links";
import { nameIn } from "./TaskCard";

/** What each kind is called, and its icon, which are the same as elsewhere in the hub. Work has the colour of who does it. */
export const HUB_KINDS: Record<HubItemKind, { label: string; Icon: LucideIcon; color: string }> = {
  planned: { label: "Việc dự kiến", Icon: CalendarRange, color: "documents" },
  deadline: { label: "Hạn", Icon: Clock, color: "documents" },
  sprint: { label: "Sprint", Icon: IterationCw, color: "ai" },
  milestone: { label: "Mốc", Icon: Flag, color: "goals" },
  meeting: { label: "Lịch họp", Icon: UsersRound, color: "hub" },
};

/** Whose colour is which. */
export interface HubPeople { names: Map<string, MemberDTO>; colors: Map<string, string> }
const toneOf = ({ kind, who }: HubItem, { colors }: HubPeople) => `var(--mod-${colors.get(who[0] ?? "") ?? HUB_KINDS[kind].color})`;

/** Only meetings have hours; everything else is above them. `first` is the first day of an agenda, which names a thing once. */
export function hubShape(item: HubItem, people: HubPeople, first: string | null): GridShape {
  const { kind, startAt, endAt, from, to, done } = item, movable = !done && kind !== "sprint" && kind !== "milestone";
  const day = first === null ? from : agendaDay(item, first);
  return {
    tone: toneOf(item, people), order: orderOf(item), movable, resizable: kind === "meeting",
    ...(endAt ? { start: startAt, end: endAt } : { start: day, end: addDays(first === null ? to : day, 1) }),
  };
}

const timeOf = ({ startAt, endAt, time }: HubItem, timezone: string) => (endAt ? hours(readWhen({ startAt, endAt }, timezone)) : time);

/** The first letter of who does it, on a plain disc: the item itself has the colour of the first of them. */
function Initials({ who, people }: { who: string[]; people: HubPeople }) {
  return who.slice(0, 2).map((id) => (
    <span key={id} className="grid size-4 shrink-0 place-items-center rounded-full bg-(--surface) text-[0.6875rem] leading-none font-bold text-foreground">
      {[...(nameIn(people.names, id).trim().split(/\s+/).at(-1) ?? "")][0]?.toUpperCase()}
    </span>
  ));
}

export function HubGridItem({ item, line, narrow, people, timezone }: { item: HubItem; line: boolean; narrow: boolean; people: HubPeople; timezone: string }) {
  const { kind, title, who, done, late, from, to, location, link } = item, { label, Icon } = HUB_KINDS[kind], time = timeOf(item, timezone);
  const state = late ? <CircleAlert aria-hidden className="size-3 shrink-0 text-(--glass-danger-ink)" /> : done && <CircleCheck aria-hidden className="size-3 shrink-0 text-(--glass-success-ink)" />;
  const words = [`${label}: ${title}`, time ?? (kind !== "milestone" && daysText(from, to)), who.length > 0 && `người làm: ${who.map((id) => nameIn(people.names, id)).join(", ")}`,
    location, link && `phòng họp ở ${hostOf(link)}`, late && "quá hạn", done && "đã xong"];
  return (
    <>
      <span className="sr-only">{words.filter(Boolean).join(", ")}</span>
      {line ? (
        <span aria-hidden className={cn("flex min-w-0 items-center gap-1 overflow-hidden leading-4 whitespace-nowrap", narrow ? "text-[0.6875rem]" : "text-xs")}>
          <Icon className="size-3 shrink-0" />
          {!narrow && state}
          {!narrow && who.length > 0 && <span className="flex shrink-0 gap-0.5"><Initials who={who} people={people} /></span>}
          <span className={cn("min-w-0 truncate font-semibold", done && "line-through")}>{title}</span>
          {!narrow && time && <span className="shrink-0 tabular-nums">{time.slice(0, 5)}</span>}
        </span>
      ) : (
        <span aria-hidden className={cn("grid max-h-full overflow-hidden", narrow ? "text-[0.6875rem] leading-[14px]" : "text-xs leading-[14px]")}>
          <span className="min-w-0 font-semibold wrap-anywhere"><Icon className="mr-1 inline size-3 align-[-1.5px]" />{title}</span>
          {!narrow && <span className="tabular-nums">{time}</span>}
          {!narrow && location && <span className="min-w-0 wrap-anywhere">{location}</span>}
        </span>
      )}
    </>
  );
}

/** In the agenda there is room for everything in words. */
export function HubAgendaItem({ item, people, timezone }: { item: HubItem; people: HubPeople; timezone: string }) {
  const { kind, title, who, done, late, from, to, location, link } = item, { label, Icon } = HUB_KINDS[kind], time = timeOf(item, timezone);
  const task = kind === "planned" || kind === "deadline";
  const words = [label, time ?? (from !== to && daysText(from, to)), task && (who.length ? who.map((id) => nameIn(people.names, id)).join(", ") : "Chưa giao ai"), location];
  return (
    <span className="flex min-w-0 flex-1 items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-(--on-module)" style={{ background: toneOf(item, people) }}><Icon aria-hidden className="size-[18px]" /></span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("text-sm font-semibold wrap-anywhere", done && "line-through")}>{title}</span>
        <span className="text-[0.8125rem] wrap-anywhere text-(--text-2) tabular-nums">{words.filter(Boolean).join(" · ")}</span>
        {link && <span className="flex items-center gap-1 text-xs font-medium"><Link2 aria-hidden className="size-3.5 shrink-0" />Phòng họp: {hostOf(link)}</span>}
        {late && <span className="flex items-center gap-1 text-xs font-medium"><CircleAlert aria-hidden className="size-3.5 shrink-0 text-(--glass-danger-ink)" />Quá hạn</span>}
        {done && <span className="flex items-center gap-1 text-xs font-medium"><CircleCheck aria-hidden className="size-3.5 shrink-0 text-(--glass-success-ink)" />Đã xong</span>}
      </span>
    </span>
  );
}
