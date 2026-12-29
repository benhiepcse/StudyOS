"use client";

import { CalendarCheck2, CalendarDays, CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, CircleAlert, ClockAlert, History as HistoryIcon, ListTodo, Plus, Repeat, Scale, Timer, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { ExamForm } from "@/modules/exams/ui/ExamForm";
import { busySpans, datesOf } from "@/modules/scheduling/form";
import { useAvailability } from "@/modules/scheduling/queries";
import { BusyDays } from "@/modules/scheduling/ui/BusyDays";
import { NewException } from "@/modules/scheduling/ui/Exceptions";
import { History } from "@/modules/scheduling/ui/History";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { canBalance } from "@/modules/scheduling/view";
import { messageOf } from "@/shared/http/problems";
import { localParts, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "@/shared/ui/Menu";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { Segmented } from "@/shared/ui/Segmented";
import { Sheet } from "@/shared/ui/Sheet";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { useCalendar, useSessions } from "../calendarQueries";
import { filtered, hourFrom, onlyThisOne, readView, sessionMinutes, step, type View, viewQuery, viewRange, type ViewState, viewTitle } from "../calendarView";
import { weekDates } from "../plan";
import type { BlockDTO, CalendarItem, UnscheduledItem } from "../domain";
import { fullDay, hours, readWhen, type When } from "../eventForm";
import { useCalendarWrites } from "../eventQueries";
import { taskValue, type BlockValues } from "../form";
import { loadBlock, useBlocks, useDaily } from "../queries";
import { BlockForm } from "./BlockForm";
import { CalendarFilters } from "./CalendarFilters";
import { CalendarGrid } from "./CalendarGrid";
import { DailyHead, DailyList } from "./DailyTasks";
import { AgendaItem, GridItem, shapeOf } from "./CalendarItemView";
import { EventForm } from "./EventForm";
import { SeriesEditor } from "./SeriesEditor";
import { SeriesScopeDialog } from "./SeriesScopeDialog";
import { SessionsSheet } from "./SessionsSheet";
import { TimetableForm } from "./TimetableForm";

const VIEW_NAMES: { value: View; label: string }[] = [{ value: "day", label: "Ngày" }, { value: "week", label: "Tuần" }, { value: "month", label: "Tháng" }, { value: "agenda", label: "Sắp tới" }];
const media = (text: string) => ({
  subscribe: (changed: () => void) => {
    const query = matchMedia(text);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  },
  matches: () => matchMedia(text).matches,
});
const PHONE = media("(max-width: 767px)"), BESIDE = media("(min-width: 1024px)"), ROOMY = media("(min-width: 1280px)");
const no = () => false;

const NOTHING: CalendarItem[] = [];

/** The form that was opened last. It stays when it is closed, with what was typed in it. */
type Panel =
  | { form: "event"; eventId?: string; start?: When }
  | { form: "exam"; examId: string }
  | { form: "block"; block: BlockDTO | null; also?: UnscheduledItem; start?: Partial<Pick<BlockValues, "taskId" | "date" | "start" | "end">> }
  | { form: "series"; seriesId: string; date: string }
  | { form: "sessions"; seriesId: string }
  | { form: "timetable" };

/** /calendar: events, classes, exams and work sessions, beside the tasks of the chosen day. The view, the day and the filters are in the address. */
export function CalendarView() {
  const { timezone, weekStart } = usePerson(), router = useRouter(), address = useSearchParams();
  const today = localParts(useNow(), timezone).date;
  const state = readView(address), date = state.day ?? today;
  const phone = useSyncExternalStore(PHONE.subscribe, PHONE.matches, () => null);
  const view = state.view ?? (phone === null ? null : phone ? "agenda" : "week"), shown = view ?? "week";
  // From the address itself, which a second quick press finds newer than this drawing of the page.
  function go(change: Partial<ViewState> | ((date: string) => Partial<ViewState>)) {
    const now = readView(new URLSearchParams(window.location.search));
    window.history.replaceState(null, "", `?${viewQuery({ ...now, view: now.view ?? view, ...(typeof change === "function" ? change(now.day ?? today) : change) })}`);
  }
  const { from, to } = viewRange(shown, date, weekStart), current = from <= today && today <= to;

  const { query: { error, refetch }, items: all, move, moving, asking, askingVersion, moveSession, putBack } = useCalendar(from, to);
  const kinds = state.kinds.join(), subjects = state.subjects.join();
  const { placing, leaving, place, remove } = useSessions();
  // What was dropped a moment ago shows also when a filter hides sessions: it would look as if nothing had happened.
  const items = useMemo(() => all && [...filtered(all.filter(({ kind }) => kind !== "deadline"), kinds ? kinds.split(",") as ViewState["kinds"] : [], subjects ? subjects.split(",") : []).filter(({ key }) => !(key in leaving)), ...Object.values(placing)],
    [all, kinds, subjects, leaving, placing]);
  const names = useSubjects().data, subjectNames = useMemo(() => new Map(names?.map(({ id, name }) => [id, name])), [names]);
  const homeless = useBlocks(from, to, timezone).blocks?.filter(({ displaced }) => displaced) ?? [];
  const exceptions = useAvailability().data?.exceptions, busy = useMemo(() => busySpans(exceptions ?? [], timezone, from, to), [exceptions, timezone, from, to]), blocked = useMemo(() => datesOf(busy), [busy]);
  const onBusy = (all ?? []).filter(({ kind, completed }) => kind === "block" && !completed).map(({ startAt, locked, studyPlanId }) => ({ date: localParts(startAt, timezone).date, locked, studyPlanId }));
  const [blocking, setBlocking] = useState<{ date: string; open: boolean } | null>(null);
  const saving = useMemo(() => ({ ...moving, ...placing }), [moving, placing]), shape = useCallback((item: CalendarItem) => shapeOf(item, timezone), [timezone]);

  // The tasks of the chosen day: beside the calendar when there is room, or else behind a button.
  const beside = useSyncExternalStore(BESIDE.subscribe, BESIDE.matches, no), roomy = useSyncExternalStore(ROOMY.subscribe, ROOMY.matches, no);
  const [trayChoice, setTray] = useState<boolean | null>(null), [listOpen, setListOpen] = useState(false), [leavingNow, setLeavingNow] = useState(false);
  const tray = beside && (trayChoice ?? roomy), waiting = useDaily(date).data?.items.filter((item) => !item.done).length ?? 0;
  const pick = (day: string) => go({ day: day === today ? null : day });
  const trayBox = useRef<HTMLDivElement>(null), trayButton = useRef<HTMLButtonElement>(null), held = useRef<CalendarItem | null>(null);
  function onDrag(item: CalendarItem | null, at?: { x: number; y: number }) {
    const box = trayBox.current?.getBoundingClientRect(), one = held.current;
    held.current = item;
    setLeavingNow(item?.kind === "block");
    if (item || !at || !box || one?.kind !== "block") return;
    if (at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom) void remove(one);
  }
  const placeByForm = (item: UnscheduledItem, start: Partial<BlockValues> = { date: date < today ? today : date }) => {
    setListOpen(false);
    show({ form: "block", block: null, also: item, start: { taskId: taskValue(item), ...start } });
  };
  function dropped(item: UnscheduledItem, day: string, startAt: string | null) {
    if (!startAt) return placeByForm(item, { date: day }); // a day of a month has no hours
    const shown = { startAt, endAt: new Date(Date.parse(startAt) + sessionMinutes(item) * 60_000).toISOString() }, when = readWhen(shown, timezone);
    void place(item, when, shown, () => placeByForm(item, { date: day, start: when.start.time, end: when.end.time }));
  }
  const narrowed = state.kinds.length + state.subjects.length > 0;

  const { changed } = useCalendarWrites();
  const [panel, setPanel] = useState<Panel | null>(null), [open, setOpen] = useState(false);
  const show = (next: Panel) => { setPanel(next); setOpen(true); };
  const sheet = { open, onOpenChange: (next: boolean) => {
    setOpen(next);
    if (!next && panel?.form === "block") changed(); // the form of a session refreshes only the lists of sessions
  } };

  async function edit(item: CalendarItem) {
    const { source, sourceId, taskId, hub, originalDate } = item;
    if (!item.version) return; // dropped a moment ago, and not saved yet
    if (source === "task") return router.push(`/tasks/${taskId}`);
    if (source === "hub_task") return router.push(`/hubs/${hub!.id}?task=${sourceId}`);
    if (source === "hub_event") return router.push(`/hubs/${hub!.id}?tab=calendar&view=day&day=${localParts(item.startAt, timezone).date}`);
    if (item.kind === "exam") return show({ form: "exam", examId: sourceId });
    if (source === "event") return show({ form: "event", eventId: sourceId });
    if (source === "series") return show({ form: "series", seriesId: sourceId, date: originalDate! });
    try {
      show({ form: "block", block: await loadBlock(sourceId) });
    } catch (failure) {
      changed();
      toast({ title: "Chưa mở được phiên", description: messageOf(failure), tone: "error" });
    }
  }
  const plan = usePlanner(), [past, setPast] = useState(false), week = weekDates(date, weekStart);
  const moved = asking && readWhen(asking.to, asking.item.timezone!);

  return (
    <>
      <PageHeader title="Lịch" actions={<>
        {(!current || date !== today) && <Button onClick={() => go({ day: null })}>Hôm nay</Button>}
        <CalendarFilters {...state} onChange={go} />
        <Menu align="end" trigger={<Button data-guide-id="calendar-auto"><CalendarCheck2 aria-hidden />Xếp tự động</Button>}>
          <MenuItem icon={<CalendarCheck2 aria-hidden />} onSelect={() => plan({ trigger: "optimize_today" })}>Xếp lịch hôm nay</MenuItem>
          <MenuItem icon={<Scale aria-hidden />} disabled={!canBalance(week[6]!, today)} onSelect={() => plan({ trigger: "optimize_range", from: week[0]!, to: week[6]! })}>{week.includes(today) ? "Cân bằng tuần này" : `Cân bằng tuần ${showDate(week[0]!).slice(0, 5)}`}</MenuItem>
          <MenuItem icon={<ClockAlert aria-hidden />} onSelect={() => plan({ trigger: "balance_overdue" })}>Xếp lại việc trễ</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<HistoryIcon aria-hidden />} onSelect={() => setPast(true)}>Lịch sử xếp lịch</MenuItem>
        </Menu>
        <Menu align="end" trigger={<Button data-guide-id="calendar-add" variant="primary"><Plus aria-hidden />Thêm</Button>}>
          <MenuItem icon={<CalendarPlus aria-hidden />} onSelect={() => show({ form: "event", start: { start: { date, time: "" }, end: { date: "", time: "" } } })}>Sự kiện</MenuItem>
          <MenuItem icon={<Repeat aria-hidden />} onSelect={() => show({ form: "timetable" })}>Lịch học mỗi tuần</MenuItem>
          <MenuItem icon={<Timer aria-hidden />} onSelect={() => show({ form: "block", block: null, start: { date } })}>Phiên làm việc</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<CalendarOff aria-hidden />} onSelect={() => setBlocking({ date: date < today ? today : date, open: true })}>Chặn ngày bận</MenuItem>
        </Menu>
      </>} />
      <div className={cn(tray && "grid grid-cols-[minmax(0,1fr)_300px] gap-4")}>
      <ScrollPanel material="dense" below="actions" label="Lịch" className="max-md:[&>[role=region]]:px-2" top={
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <IconButton label="Khoảng trước" onClick={() => go((day) => ({ day: step(shown, day, -1) }))}><ChevronLeft aria-hidden /></IconButton>
            <p aria-live="polite" className="text-[0.9375rem] font-semibold tabular-nums">{view && viewTitle(view, date, weekStart)}</p>
            <IconButton label="Khoảng sau" onClick={() => go((day) => ({ day: step(shown, day, 1) }))}><ChevronRight aria-hidden /></IconButton>
            {beside && !tray && <Button ref={trayButton} data-guide-id="calendar-tasks" className="ml-auto" onClick={() => setTray(true)}><ListTodo aria-hidden />Nhiệm vụ{waiting > 0 && <span className="tabular-nums">({waiting})</span>}</Button>}
            <Segmented label="Cách xem" options={VIEW_NAMES} value={shown} onValueChange={(next) => go({ view: next })} className={cn("max-lg:w-full lg:w-[300px]", (tray || !beside) && "ml-auto")} />
          </div>
          {!beside && (
            <div className="flex items-center justify-between gap-3 text-sm">
              <p className="min-w-0"><span className="font-semibold tabular-nums">{waiting}</span> nhiệm vụ chưa xong</p>
              <Button ref={trayButton} data-guide-id="calendar-tasks" onClick={() => setListOpen(true)}><ListTodo aria-hidden />Nhiệm vụ</Button>
            </div>
          )}
          {!items && !error && view !== "agenda" && <p role="status" className="text-sm text-(--text-2)">Đang tải lịch…</p>}
          <BusyDays spans={busy} sessions={onBusy} today={today} />
          {homeless.length > 0 && (
            <p className="text-[0.8125rem]">{homeless.length} phiên chưa có chỗ trên lịch. <Link className="font-semibold text-(--glass-accent-ink) underline" href={`/week?day=${localParts(homeless[0]!.startAt, timezone).date}`}>Xếp lại ở Tuần</Link></p>
          )}
          {items && error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Dữ liệu có thể đã cũ. {messageOf(error)}</p>}
          {items?.length === 0 && shown !== "agenda" && (
            <p className="text-sm text-(--text-2)">{narrowed ? "Không có mục nào khớp bộ lọc." : "Chưa có mục nào. Bấm vào một ô trống để thêm sự kiện."}</p>
          )}
        </div>
      }>
        {!items && error ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được lịch" description={messageOf(error)} action={<Button onClick={() => void refetch()}>Thử lại</Button>} />
        ) : !view || (!items && view === "agenda") ? (
          <div role="status" aria-busy aria-label="Đang tải lịch" className="grid gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>
        ) : view === "agenda" && items?.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title={narrowed ? "Không có mục nào khớp bộ lọc" : "Bốn tuần này chưa có gì"} description={narrowed ? undefined : "Thêm lịch học, lịch thi hoặc phiên làm việc, chúng sẽ hiện ở đây."}
            action={narrowed ? <Button onClick={() => go({ kinds: [], subjects: [] })}>Bỏ lọc</Button> : undefined} />
        ) : (
          <CalendarGrid view={view} date={date} items={items ?? NOTHING} moving={saving} shape={shape} markDate={date} blocked={blocked}
            draw={(item, room) => <GridItem item={item} {...room} timezone={timezone} />} drawAgenda={(item) => <AgendaItem item={item} subject={subjectNames.get(item.subjectId ?? "")} timezone={timezone} />}
            onIncoming={dropped} onDrag={onDrag} onOpen={(item) => void edit(item)} onDay={(day) => go({ view: "day", day })}
            onSlot={(day, time) => show({ form: "event", start: time ? hourFrom(day, time) : { start: { date: day, time }, end: { date: "", time } } })}
            onMove={(item, to) => void move({ item, to })}
            onHeld={(item) => toast({ title: "Giờ thi luôn khóa trên lịch", description: `Muốn đổi ngày giờ của “${item.title}” thì sửa trong form Lịch thi.`, action: { label: "Mở form", onClick: () => void edit(item) } })} />
        )}
      </ScrollPanel>
      {tray && (
        <div ref={trayBox} data-guide-id="calendar-tasks" className="min-w-0">
          <ScrollPanel label="Nhiệm vụ trong ngày" top={
            <DailyHead date={date} onDate={pick} onClose={() => { setTray(false); setTimeout(() => trayButton.current?.focus()); }}
              note={leavingNow ? "Thả vào đây để bỏ phiên, task vẫn còn." : undefined} />
          }>
            <DailyList date={date} draggable onPlace={(item) => placeByForm(item)} />
          </ScrollPanel>
        </div>
      )}
      </div>

      <Sheet open={listOpen && !beside} onOpenChange={setListOpen} title="Nhiệm vụ" description="Việc của ngày đang chọn." returnFocus={trayButton}>
        <div className="grid gap-4">
          <DailyHead date={date} onDate={pick} />
          <DailyList date={date} onPlace={(item) => placeByForm(item)} />
        </div>
      </Sheet>
      {blocking && <NewException key={blocking.date} blocking date={blocking.date} open={blocking.open} onOpenChange={(open) => setBlocking({ ...blocking, open })} />}
      <History open={past} onOpenChange={setPast} />
      {panel?.form === "event" && <EventForm {...sheet} eventId={panel.eventId} start={panel.start} />}
      {panel?.form === "exam" && <ExamForm {...sheet} examId={panel.examId} />}
      {panel?.form === "block" && <BlockForm {...sheet} block={panel.block} also={panel.also} start={panel.start} returnFocus={trayButton} />}
      {panel?.form === "timetable" && <TimetableForm {...sheet} />}
      {panel?.form === "series" && <SeriesEditor {...sheet} action="edit" seriesId={panel.seriesId} date={panel.date} onSessions={() => show({ form: "sessions", seriesId: panel.seriesId })} />}
      {panel?.form === "sessions" && <SessionsSheet {...sheet} seriesId={panel.seriesId} />}
      <SeriesScopeDialog open={asking?.open ?? false} onOpenChange={(next) => { if (!next) putBack(); }} title="Dời buổi nào?" confirm="Dời" version={askingVersion} run={moveSession} reload={refetch}
        session={moved ? `${asking.item.title}, sang ${fullDay(moved.start.date)}, ${hours(moved)}` : ""}
        onlyOne={asking && onlyThisOne(asking.item, asking.to, weekStart) ? "Chỉ buổi này được dời: lịch lặp không theo được sang tuần khác hay qua nửa đêm. Muốn đổi cả lịch, hãy bấm vào một buổi và sửa." : undefined} />
    </>
  );
}
