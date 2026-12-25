"use client";

import FullCalendar, { type CalendarRef, type EventInput } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import vi from "@fullcalendar/react/locales/vi";
import "@fullcalendar/react/skeleton.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { useEffect, useMemo, useRef } from "react";
import { localParts, showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { AGENDA_DAYS, type View } from "../calendarView";
import type { CalendarItem, Interval } from "../domain";
import { AgendaItem, GridItem, toneOf } from "./CalendarItemView";

const TYPES = { day: "timeGridDay", week: "timeGridWeek", month: "dayGridMonth", agenda: "agenda" } satisfies Record<View, string>;
const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const LINE = "border border-(--grid-line)", TODAY = "bg-(--primary-tint)/60";

export interface CalendarGridProps {
  view: View;
  date: string;
  items: CalendarItem[];
  subjects: Map<string, string>;
  /** Items whose new time is being saved, by key. */
  moving: Record<string, unknown>;
  onOpen: (item: CalendarItem) => void;
  /** An empty place was pressed. A month has no `time`. */
  onSlot: (date: string, time: string) => void;
  onMove: (item: CalendarItem, to: Interval) => void;
  /** An exam was dragged. It has gone back already: only its own form changes its time. */
  onHeld: (item: CalendarItem) => void;
  onDay: (date: string) => void;
}

/** FullCalendar without its own look: only its skeleton.css, and classes of our own, flat on the glass around it.
    `view` and `date` rule; it never moves by itself. */
export function CalendarGrid({ view, date, items, subjects, moving, onOpen, onSlot, onMove, onHeld, onDay }: CalendarGridProps) {
  const { timezone, weekStart } = usePerson();
  const calendar = useRef<CalendarRef>(null), box = useRef<HTMLDivElement>(null);
  const local = (instant: Date) => localParts(instant.getTime(), timezone);
  const grid = view === "day" || view === "week";

  useEffect(() => {
    calendar.current?.getApi().changeView(TYPES[view], date);
    // The hours scroll inside the calendar, which gives the keyboard no way to do it: their axis takes the focus.
    const axis = [...box.current?.querySelectorAll<HTMLElement>("[role=rowheader]") ?? []].at(-1);
    if (axis) axis.tabIndex = 0;
  }, [view, date]);

  const events = useMemo(() => items.map((item): EventInput => {
    const movable = item.kind !== "deadline" && !item.locked && !item.completed && !(item.key in moving);
    // A deadline is a moment, not a stretch of time: it stands above the hours of its day, with its time in words.
    return {
      id: item.key, title: item.title, color: toneOf(item), extendedProps: { item, at: item.startAt }, startEditable: movable || (item.kind === "exam" && !(item.key in moving)), durationEditable: movable,
      ...(item.endAt ? { start: item.startAt, end: item.endAt } : { start: localParts(item.startAt, timezone).date, allDay: true }),
    };
  }), [items, moving, timezone]);

  // The calendar makes its items anew whenever the data is loaded, also the one that has the focus or that opened a form.
  const last = useRef<{ key: string; el: HTMLElement } | null>(null);
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => {
      const el = target as HTMLElement;
      if (el.dataset.item) last.current = { key: el.dataset.item, el };
      else if (el.matches("main") && last.current) box.current?.querySelector<HTMLElement>(`[data-item="${last.current.key}"]`)?.focus({ preventScroll: true });
      else if (!el.closest("[role=dialog]")) last.current = null;
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  function mounted(el: HTMLElement, key: string) {
    el.dataset.item = key;
    if (last.current?.key === key && !last.current.el.isConnected && [document.body, null].includes(document.activeElement as HTMLElement | null)) el.focus({ preventScroll: true });
  }

  return (
    <div ref={box} className={grid ? "h-full min-h-80" : view === "month" ? "h-full min-h-[420px]" : undefined}>
      <FullCalendar ref={calendar} plugins={PLUGINS} locales={[vi]} locale="vi" timeZone={timezone} firstDay={weekStart % 7} initialView={TYPES[view]} initialDate={date}
        views={{ agenda: { type: "list", duration: { days: AGENDA_DAYS }, dateAlignment: "day" } }}
        height={view === "agenda" ? "auto" : "100%"} className="text-sm" scopeClass="text-foreground" events={events}
        nowIndicator scrollTime="07:00" scrollTimeReset={false} slotDuration="00:30" snapDuration="00:15" slotMinHeight={24} eventMinHeight={20} eventShortHeight={40}
        eventDisplay="block" eventOrder="at,title" slotEventOverlap={false} dayMaxEvents allDayText="Hạn" timedText="Giờ"
        editable eventAllow={(span) => !span.allDay} dragRevertDuration={0}
        dateClick={({ date: at, allDay }) => { const { date, time } = local(at); onSlot(date, allDay ? "" : time); }}
        eventClick={({ el, event }) => { el.focus({ preventScroll: true }); onOpen(event.extendedProps.item); }}
        eventDrop={({ event, revert }) => {
          const item: CalendarItem = event.extendedProps.item;
          if (item.kind !== "exam") return onMove(item, { startAt: event.start!.toISOString(), endAt: event.end!.toISOString() });
          revert();
          onHeld(item);
        }}
        eventResize={({ event }) => onMove(event.extendedProps.item, { startAt: event.start!.toISOString(), endAt: event.end!.toISOString() })}
        moreLinkClick={({ date: at }) => onDay(local(at).date)} navLinks navLinkDayClick={(at) => onDay(local(at).date)}
        eventDidMount={({ el, event }) => mounted(el, event.id)}
        eventContent={({ event, isShort, isNarrow, isMirror }) => {
          const kept: CalendarItem = event.extendedProps.item;
          if (view === "agenda") return <AgendaItem item={kept} subject={subjects.get(kept.subjectId ?? "")} timezone={timezone} />;
          const item = isMirror && kept.endAt && event.start && event.end ? { ...kept, startAt: event.start.toISOString(), endAt: event.end.toISOString() } : kept;
          return <GridItem item={item} line={!grid || isShort || !kept.endAt} narrow={isNarrow} timezone={timezone} />;
        }}
        eventClass={({ event, isDraggable, isDragging }) => cn("group/item -outline-offset-2 select-none", isDraggable && event.extendedProps.item.kind !== "exam" ? "cursor-grab" : "cursor-pointer", event.id in moving && "opacity-70", isDragging && "shadow-(--shadow)")}
        blockEventClass={({ isStart, isEnd }) => cn("calendar-item mb-px border-l-[3px] border-(--tone) bg-(--badge-fill) [--tone:var(--fc-event-color)]", isStart && "rounded-t-lg", isEnd && "rounded-b-lg")}
        blockEventInnerClass={({ isNarrow }) => cn("min-w-0 overflow-clip py-0.5", isNarrow ? "px-0.5" : "px-1.5")}
        rowEventClass="mx-0.5 rounded-lg"
        columnEventClass="ring ring-(--badge-fill)"
        columnEventAfterClass={({ isEndResizable }) => isEndResizable && "absolute inset-x-0 -bottom-1 h-2"}
        listItemEventClass="flex min-h-11 items-start gap-3 rounded-xl px-2 py-2 hover:bg-(--flat-chip)"
        dayHeaderClass={LINE} dayHeaderDividerClass="border-b border-(--grid-line)"
        dayHeaderInnerClass="px-1 py-1.5" navLinkClass="rounded-lg hover:bg-(--flat-chip)"
        dayHeaderDidMount={({ el, date: at }) => { // its own name is the date in words, without what is on the screen
          const link = el.querySelector("[role=link]"), { date } = local(at);
          if (link) link.ariaLabel = `${link.textContent}: ${WEEKDAY_NAMES[weekdayOf(date)]}, ${showDate(date)}`;
        }}
        dayHeaderContent={({ date: at, dow, isNarrow }) => {
          if (view === "month") return <span className="text-[13px] font-semibold">{WEEKDAYS[dow]}</span>;
          const { date } = local(at), today = date === localParts(Date.now(), timezone).date;
          return (
            <span className={cn("block text-center text-[13px] font-semibold", isNarrow && "text-[11px]", today && "text-(--glass-accent-ink)")}>
              {view === "day" ? WEEKDAY_NAMES[weekdayOf(date)] : WEEKDAYS[weekdayOf(date)]} <span className="font-medium tabular-nums">{isNarrow ? date.slice(8) : showDate(date).slice(0, 5)}</span>
              {today && <span className="sr-only">, hôm nay</span>}
            </span>
          );
        }}
        dayRowClass={LINE} dayCellClass={({ isToday }) => cn(LINE, isToday && view !== "day" && TODAY)}
        dayCellTopInnerClass={({ isOther, isToday }) => cn("m-0.5 px-1.5 text-[13px] leading-5 tabular-nums", isOther ? "text-(--text-2)" : "font-semibold", isToday && "text-(--glass-accent-ink)")}
        rowMoreLinkClass="mx-0.5 rounded-md hover:bg-(--flat-chip)" rowMoreLinkInnerClass="px-1 text-xs leading-5 font-medium whitespace-nowrap" moreLinkContent={({ num }) => `+${num}`}
        dayLaneClass={({ isToday }) => cn(LINE, isToday && view !== "day" && TODAY)} dayLaneInnerClass="mx-px"
        slotLaneClass={({ isMinor }) => cn(LINE, isMinor && "border-dotted")} slotHeaderClass={cn(LINE, "justify-end border-transparent")} slotHeaderInnerClass="px-1.5 pt-0.5 text-xs tabular-nums text-(--text-2)"
        slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }} slotHeaderDividerClass="border-e border-(--grid-line)"
        allDayHeaderClass="items-center justify-end" allDayHeaderInnerClass="px-1.5 py-1 text-xs text-(--text-2)" allDayDividerClass="border-b border-(--grid-line)"
        nowIndicatorLineClass="border-t-2 border-(--glass-danger-ink)" highlightClass="bg-(--primary-tint)"
        listDayClass="pb-3" listDayHeaderClass="static! flex items-baseline gap-2 px-2 pt-2 pb-1"
        listDayHeaderInnerClass="rounded-lg text-[15px] font-bold" listDayFormat={{ weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }} listDayAltFormat={false}
      />
    </div>
  );
}
