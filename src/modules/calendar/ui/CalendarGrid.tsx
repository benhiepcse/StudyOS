"use client";

import FullCalendar, { type CalendarRef, type EventInput } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import vi from "@fullcalendar/react/locales/vi";
import "@fullcalendar/react/skeleton.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { localParts, showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { AGENDA_DAYS, type View } from "../calendarView";

const TYPES = { day: "timeGridDay", week: "timeGridWeek", month: "dayGridMonth", agenda: "agenda" } satisfies Record<View, string>;
const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const LINE = "border border-(--grid-line)", TODAY = "bg-(--primary-tint)/60";

/** What every calendar can put on the grid. */
export interface GridEntry { key: string; title: string; startAt: string; endAt: string | null }

/** How the grid places an item. */
export interface GridShape {
  /** A colour, such as `var(--mod-tasks)`. */
  tone: string;
  /** An instant; or a day "2026-12-28" for what stands above the hours. `end` of such a one is the day after its last. */
  start: string;
  end?: string;
  /** Items of one day go by this, and then by their name. */
  order: string;
  /** "held": it can be taken up, but it goes back and `onHeld` says why. */
  movable: boolean | "held";
  resizable: boolean;
}

export interface CalendarGridProps<T extends GridEntry, I> {
  view: View;
  date: string;
  items: T[];
  /** Has to stay the same function while nothing changes. */
  shape: (item: T) => GridShape;
  /** `line`: there is room for one line. */
  draw: (item: T, room: { line: boolean; narrow: boolean }) => ReactNode;
  drawAgenda: (item: T) => ReactNode;
  /** The name of the row above the hours. Without it there is no such row. */
  dayRow?: string;
  /** The chosen day: underlined in a week when it is not today. */
  markDate?: string;
  /** Days that the person blocked, marked with stripes. */
  blocked?: ReadonlySet<string>;
  /** A month with room for four items in a day; it scrolls on a lower screen. */
  tall?: boolean;
  /** Items whose new time is being saved, by key. */
  moving: Record<string, unknown>;
  onOpen: (item: T) => void;
  /** An empty place was pressed. A month has no `time`. */
  onSlot: (date: string, time: string) => void;
  /** `days`: how far an item without hours was moved. */
  onMove: (item: T, to: { startAt: string; endAt: string; days: number }) => void;
  onHeld?: (item: T) => void;
  onDay: (date: string) => void;
  /** Something from elsewhere was dropped at a time, or on a day: then `startAt` is null. */
  onIncoming?: (incoming: I, date: string, startAt: string | null) => void;
  /** An item was taken up (null: let go), and where it was let go on the screen. */
  onDrag?: (item: T | null, at?: { x: number; y: number }) => void;
}

/** FullCalendar without its own look: only its skeleton.css, and classes of our own, flat on the glass around it.
    `view` and `date` rule; it never moves by itself. */
export function CalendarGrid<T extends GridEntry, I = never>({ view, date, items, shape, draw, drawAgenda, dayRow, markDate, blocked, tall, moving, onOpen, onSlot, onMove, onHeld, onDay, onIncoming, onDrag }: CalendarGridProps<T, I>) {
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
    const { tone, start, end, order, movable, resizable } = shape(item), free = !(item.key in moving);
    return {
      id: item.key, title: item.title, color: tone, extendedProps: { item, order, held: movable === "held" }, start, end, allDay: start.length === 10,
      startEditable: free && movable !== false, durationEditable: free && resizable,
    };
  }), [items, moving, shape]);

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
  // The item that had the focus is gone for good: the keyboard stays in the calendar.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const gone = last.current && !last.current.el.isConnected && document.activeElement === document.body;
      if (gone && !items.some(({ key }) => key === last.current!.key)) box.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [items]);
  function mounted(el: HTMLElement, key: string) {
    el.dataset.item = key;
    if (last.current?.key === key && !last.current.el.isConnected && [document.body, null].includes(document.activeElement as HTMLElement | null)) el.focus({ preventScroll: true });
  }

  return (
    <div ref={box} tabIndex={-1} className={cn("outline-none", grid ? "h-full min-h-80" : view === "month" ? cn("h-full min-h-[540px]", tall && "md:min-h-[740px]") : undefined)}>
      <FullCalendar ref={calendar} plugins={PLUGINS} locales={[vi]} locale="vi" timeZone={timezone} firstDay={weekStart % 7} initialView={TYPES[view]} initialDate={date}
        views={{ agenda: { type: "list", duration: { days: AGENDA_DAYS }, dateAlignment: "day" } }}
        height={view === "agenda" ? "auto" : "100%"} className="text-sm" scopeClass="text-foreground" events={events}
        nowIndicator scrollTime="07:00" scrollTimeReset={false} slotDuration="00:30" snapDuration="00:15" slotMinHeight={24} eventMinHeight={20} eventShortHeight={40}
        allDaySlot={dayRow !== undefined} eventDisplay="block" eventOrder="order,title" slotEventOverlap={false} dayMaxEvents={view !== "day"} allDayText={dayRow} timedText="Giờ"
        editable eventAllow={(span, event) => event?.extendedProps.incoming !== undefined || span.allDay === event?.allDay} dragRevertDuration={0}
        droppable={onIncoming !== undefined}
        eventReceive={({ event, revert }) => {
          const { incoming } = event.extendedProps, { date } = local(event.start!), startAt = event.allDay ? null : event.start!.toISOString();
          revert();
          onIncoming?.(incoming, date, startAt);
        }}
        eventDragStart={({ event }) => onDrag?.(event.extendedProps.item)} eventDragStop={({ jsEvent }) => onDrag?.(null, { x: jsEvent.clientX, y: jsEvent.clientY })}
        dateClick={({ date: at, allDay }) => { const { date, time } = local(at); onSlot(date, allDay ? "" : time); }}
        eventClick={({ el, event }) => { el.focus({ preventScroll: true }); onOpen(event.extendedProps.item); }}
        eventDrop={({ event, delta, revert }) => {
          const { item, held } = event.extendedProps;
          if (!held) return onMove(item, { startAt: event.start!.toISOString(), endAt: (event.end ?? event.start!).toISOString(), days: delta.days });
          revert();
          onHeld?.(item);
        }}
        eventResize={({ event }) => onMove(event.extendedProps.item, { startAt: event.start!.toISOString(), endAt: event.end!.toISOString(), days: 0 })}
        moreLinkClick={({ date: at }) => onDay(local(at).date)} navLinks navLinkDayClick={(at) => onDay(local(at).date)}
        eventDidMount={({ el, event }) => mounted(el, event.id)}
        eventContent={({ event, isShort, isNarrow, isMirror }) => {
          const kept: T = event.extendedProps.item;
          if (view === "agenda") return drawAgenda(kept);
          // Something that comes from elsewhere has no time of its own, and is drawn once more after it is dropped.
          const item = (isMirror || event.extendedProps.incoming !== undefined) && !event.allDay && event.start && event.end ? { ...kept, startAt: event.start.toISOString(), endAt: event.end.toISOString() } : kept;
          return draw(item, { line: !grid || isShort || event.allDay, narrow: isNarrow });
        }}
        eventClass={({ event, isDraggable, isDragging }) => cn("group/item -outline-offset-2 select-none", isDraggable && !event.extendedProps.held ? "cursor-grab" : "cursor-pointer", event.id in moving && "opacity-70", isDragging && "shadow-(--shadow)")}
        blockEventClass={({ isStart, isEnd }) => cn("calendar-item calendar-block mb-px border-l-[3px] border-(--tone) bg-(--badge-fill) [--tone:var(--fc-event-color)]", isStart && "rounded-t-lg", isEnd && "rounded-b-lg")}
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
          if (view === "month") return <span className="text-[0.8125rem] font-semibold">{WEEKDAYS[dow]}</span>;
          const { date } = local(at), today = date === localParts(Date.now(), timezone).date;
          return (
            <span className={cn("block text-center text-[0.8125rem] font-semibold", isNarrow && "text-[0.6875rem]", today && "text-(--glass-accent-ink)", view === "week" && date === markDate && !today && "underline decoration-2 underline-offset-4")}>
              {view === "day" ? WEEKDAY_NAMES[weekdayOf(date)] : WEEKDAYS[weekdayOf(date)]} <span className="font-medium tabular-nums">{isNarrow ? date.slice(8) : showDate(date).slice(0, 5)}</span>
              {today && <span className="sr-only">, hôm nay</span>}
              {blocked?.has(date) && <span className="sr-only">, đã chặn</span>}
            </span>
          );
        }}
        dayRowClass={LINE} dayCellClass={({ isToday, date: at }) => cn(LINE, isToday && view !== "day" && TODAY, blocked?.has(local(at).date) && "blocked-day")}
        dayCellTopInnerClass={({ isOther, isToday }) => cn("m-0.5 px-1.5 text-[0.8125rem] leading-5 tabular-nums", isOther ? "text-(--text-2)" : "font-semibold", isToday && "text-(--glass-accent-ink)")}
        rowMoreLinkClass="mx-0.5 rounded-md hover:bg-(--flat-chip)" rowMoreLinkInnerClass="px-1 text-xs leading-5 font-medium whitespace-nowrap" moreLinkContent={({ num }) => `+${num}`}
        dayLaneClass={({ isToday, date: at }) => cn(LINE, isToday && view !== "day" && TODAY, blocked?.has(local(at).date) && "blocked-day")} dayLaneInnerClass="mx-px"
        slotLaneClass={({ isMinor }) => cn(LINE, isMinor && "border-dotted")} slotHeaderClass={cn(LINE, "justify-end border-transparent")} slotHeaderInnerClass="px-1.5 pt-0.5 text-xs tabular-nums text-(--text-2)"
        slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }} slotHeaderDividerClass="border-e border-(--grid-line)"
        allDayHeaderClass="items-center justify-end" allDayHeaderInnerClass="px-1.5 py-1 text-xs text-(--text-2)" allDayDividerClass="border-b border-(--grid-line)"
        nowIndicatorLineClass="border-t-2 border-(--glass-danger-ink)" highlightClass="bg-(--primary-tint)"
        listDayClass="pb-3" listDayHeaderClass="static! flex items-baseline gap-2 px-2 pt-2 pb-1"
        listDayHeaderInnerClass="rounded-lg text-[0.9375rem] font-bold" listDayFormat={{ weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }} listDayAltFormat={false}
      />
    </div>
  );
}
