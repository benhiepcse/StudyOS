"use client";

import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hourFrom, readView, step, type View, viewRange, viewTitle } from "@/modules/calendar/calendarView";
import { fullDay, hours, readWhen, type When } from "@/modules/calendar/eventForm";
import { CalendarGrid } from "@/modules/calendar/ui/CalendarGrid";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { ApiError } from "@/shared/http/errors";
import { isCode, messageOf } from "@/shared/http/problems";
import { localParts } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { Segmented } from "@/shared/ui/Segmented";
import { usePerson } from "@/shared/ui/shell/Shell";
import { useWide } from "@/shared/ui/useWide";
import { peopleColors, shiftedDue, type HubItem } from "../calendar-view";
import { busyAt } from "../busy";
import { problemOf, useHubCalendar, type HubDrag } from "../calendar-queries";
import type { HubEventDTO, MilestoneDTO, SprintDTO } from "../domain";
import { ALL, chosenCount, NO_FILTERS, outsideSprint, type Filters } from "../plan";
import { clip, type HubWork } from "../queries";
import { openTask, setAddress } from "./address";
import { BusyNote } from "./BusyNote";
import { HUB_KINDS, HubAgendaItem, HubGridItem, hubShape } from "./HubCalendarItem";
import { MeetingSheet } from "./MeetingSheet";
import { MilestoneSheet } from "./MilestoneSheet";
import { SprintSheet } from "./SprintSheet";
import "./hub-work.css";

const VIEWS: { value: View; label: string }[] = [{ value: "month", label: "Tháng" }, { value: "week", label: "Tuần" }, { value: "day", label: "Ngày" }, { value: "agenda", label: "Sắp tới" }];
const NOTHING: HubItem[] = [];

/** The form that was opened last. It stays when it is closed, with what was typed in it. */
type Panel = { form: "meeting"; meeting: HubEventDTO | null; start?: When } | { form: "milestone"; milestone: MilestoneDTO } | { form: "sprint"; sprint: SprintDTO };

/** The calendar of a hub: planned work, due dates, sprints, milestones and meetings. The view, the day and the filters are in
    the address. It shows what belongs to the hub, and nothing of anybody's own calendar. */
export function HubCalendar({ work, filters }: { work: HubWork; filters: Filters }) {
  const { now, timezone } = useClock(), { weekStart } = usePerson(), params = useSearchParams(), wide = useWide();
  const today = localParts(now, timezone).date, state = readView(params), date = state.day ?? today, view = state.view ?? (wide ? "month" : "agenda");
  const { from, to } = viewRange(view, date, weekStart), current = from <= today && today <= to;
  const calendar = useHubCalendar(work, from, to, filters, now), { items, moving, error } = calendar;
  /** From the address itself, which a second quick press finds newer than this drawing of the page. */
  const go = (by: 1 | -1) => {
    const latest = readView(new URLSearchParams(window.location.search)), shown = latest.view ?? view;
    setAddress({ day: step(shown, latest.day ?? today, by), view: shown });
  };

  const { members } = work, first = view === "agenda" ? from : null;
  const people = useMemo(() => ({ names: new Map(members.map((one) => [one.userId, one])), colors: peopleColors(members) }), [members]);
  const shape = useCallback((item: HubItem) => hubShape(item, people, first), [people, first]);

  const [panel, setPanel] = useState<Panel | null>(null), [open, setOpen] = useState(false);
  const show = (next: Panel) => { setPanel(next); setOpen(true); }, sheet = { open, onOpenChange: setOpen };
  const addButton = useRef<HTMLButtonElement>(null);

  // Closing the task gives the keyboard back to where it was opened from.
  const box = useRef<HTMLDivElement>(null), opener = useRef(""), task = params.get("task"), before = useRef(task);
  useEffect(() => {
    if (before.current && !task && opener.current) box.current?.querySelector<HTMLElement>(`[data-item="${opener.current}"]`)?.focus({ preventScroll: true });
    before.current = task;
  }, [task]);

  function edit({ key, kind, id }: HubItem) {
    if (kind === "planned" || kind === "deadline") {
      opener.current = key;
      return openTask(id);
    }
    if (kind === "meeting") {
      const meeting = calendar.meetings.find((one) => one.id === id);
      return meeting && show({ form: "meeting", meeting });
    }
    const milestone = work.data?.milestones.find((one) => one.id === id), sprint = work.data?.sprints.find((one) => one.id === id);
    if (milestone) return show({ form: "milestone", milestone });
    if (sprint?.state === "completed") return setAddress({ tab: "plan" }); // it can no longer be changed, only looked at
    if (sprint) show({ form: "sprint", sprint });
  }
  const latest = panel?.form === "meeting" && panel.meeting ? calendar.meetings.find(({ id }) => id === panel.meeting!.id) ?? panel.meeting : null;
  const add = (start?: When) => show({ form: "meeting", meeting: null, start });
  const narrowed = chosenCount(filters) > 0 || filters.sprint !== ALL;

  return (
    <div ref={box} className="contents">
      <ScrollPanel material="dense" label="Lịch của nhóm" className="hub-part h-(--hub-part) max-md:h-[calc(100dvh-var(--bar-top)-var(--shell-bottom)-24px)] max-md:[&>[role=region]]:px-2" top={
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-md:gap-x-1">
            <IconButton label="Khoảng trước" onClick={() => go(-1)}><ChevronLeft aria-hidden /></IconButton>
            <p aria-live="polite" className="text-[0.9375rem] font-semibold tabular-nums">{viewTitle(view, date, weekStart)}</p>
            <IconButton label="Khoảng sau" onClick={() => go(1)}><ChevronRight aria-hidden /></IconButton>
            {!current && <Button onClick={() => setAddress({ day: null })}>Hôm nay</Button>}
            {wide ? <Button ref={addButton} data-guide-id="hub-meeting" className="ml-auto" onClick={() => add({ start: { date, time: "" }, end: { date: "", time: "" } })}><CalendarPlus aria-hidden />Thêm lịch họp</Button>
              : <IconButton ref={addButton} data-guide-id="hub-meeting" className="ml-auto" label="Thêm lịch họp" onClick={() => add({ start: { date, time: "" }, end: { date: "", time: "" } })}><CalendarPlus aria-hidden /></IconButton>}
            <Segmented label="Cách xem" options={VIEWS} value={view} onValueChange={(next) => setAddress({ view: next })} className="max-lg:w-full lg:w-[300px]" />
          </div>
          {items && view !== "agenda" && (
            <ul aria-label="Ký hiệu" className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-(--text-2) max-md:gap-x-2.5 max-md:text-xs">
              {Object.values(HUB_KINDS).map(({ label, Icon }) => <li key={label} className="flex items-center gap-1.5 max-md:gap-1"><Icon aria-hidden className="size-3.5 shrink-0" />{label}</li>)}
            </ul>
          )}
          {!items && !error && view !== "agenda" && <p role="status" className="text-sm text-(--text-2)">Đang tải lịch…</p>}
          {items && error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Dữ liệu có thể đã cũ. {messageOf(error)}</p>}
          {items && view !== "agenda" && !visible(items, from, to) && <p className="text-sm text-(--text-2)">{narrowed ? "Không có gì khớp bộ lọc." : "Chưa có gì trong khoảng này. Bấm vào một ô trống để thêm lịch họp."}</p>}
        </div>
      }>
        {!items && (error || view === "agenda") ? <QueryState what="lịch của nhóm" error={error} retry={calendar.retry} />
          : view === "agenda" && !visible(items!, from, to) ? (
            <EmptyState icon={narrowed ? <SearchX /> : <CalendarDays />} title={narrowed ? "Không có gì khớp bộ lọc" : "Bốn tuần này chưa có gì"} description={narrowed ? undefined : "Hạn và ngày dự kiến của task, Sprint, mốc và lịch họp sẽ hiện ở đây."}
              action={narrowed ? <Button onClick={() => setAddress({ ...NO_FILTERS, sprint: null })}>Bỏ lọc</Button> : undefined} />
          ) : (
            <CalendarGrid<HubItem> view={view} date={date} items={items ?? NOTHING} moving={moving} shape={shape} dayRow="Cả ngày" tall
              draw={(item, room) => <HubGridItem item={item} {...room} people={people} timezone={timezone} />} drawAgenda={(item) => <HubAgendaItem item={item} people={people} timezone={timezone} />}
              onOpen={edit} onDay={(day) => setAddress({ view: "day", day })} onMove={(item, to) => void calendar.move(item, to)}
              onSlot={(day, time) => add(time ? hourFrom(day, time) : { start: { date: day, time }, end: { date: "", time } })} />
          )}
      </ScrollPanel>
      {panel?.form === "meeting" && <MeetingSheet key={panel.meeting?.id ?? JSON.stringify(panel.start ?? null)} {...sheet} hubId={work.hubId} meeting={latest} start={panel.start} reload={calendar.newestMeeting} onChanged={() => void calendar.refresh()} returnFocus={addButton} />}
      {panel?.form === "milestone" && <MilestoneSheet key={panel.milestone.id} {...sheet} hubId={work.hubId} milestone={work.data?.milestones.find(({ id }) => id === panel.milestone.id) ?? panel.milestone}
        reload={async () => {
          const one = (await work.refresh()).milestones.find(({ id }) => id === panel.milestone.id);
          if (!one) throw new ApiError("NOT_FOUND", 404);
          return one;
        }} />}
      {panel?.form === "sprint" && <SprintSheet key={panel.sprint.id} {...sheet} work={work} sprint={work.data?.sprints.find(({ id }) => id === panel.sprint.id) ?? panel.sprint} />}
      {calendar.asking && <AskMove key={calendar.asking.item.key} drag={calendar.asking} work={work} confirm={calendar.confirm} putBack={calendar.putBack} />}
    </div>
  );
}

const visible = (items: HubItem[], from: string, to: string) => items.some((item) => item.from <= to && item.to >= from);

/** Before a due date or a meeting moves for everybody. */
function AskMove({ drag: { item, to, open }, work, confirm, putBack }: { drag: HubDrag; work: HubWork; confirm: () => Promise<void>; putBack: () => void }) {
  const { timezone, id: me } = usePerson(), [busy, setBusy] = useState(false), [failure, setFailure] = useState("");
  const deadline = item.kind === "deadline", task = work.data?.tasks.find(({ id }) => id === item.id);
  const due = shiftedDue(item.startAt, to.days, timezone), old = localParts(item.startAt, timezone), before = !deadline && readWhen({ startAt: item.startAt, endAt: item.endAt! }, timezone), after = !deadline && readWhen(to, timezone);
  const outside = deadline && task && outsideSprint({ ...task, dueAt: `${due.date}T${due.time}:00Z` }, work.data!.sprints.find(({ id }) => id === task.sprintId), "UTC");
  const busyWho = deadline && task ? busyAt(work.busy, task.assignees.filter(({ done }) => !done).map(({ userId }) => userId), due, timezone) : [];
  async function run() {
    setBusy(true);
    setFailure("");
    try {
      await confirm();
    } catch (error) {
      setFailure(isCode(error, "VERSION_CONFLICT") ? "Nội dung này vừa được sửa ở nơi khác. Đã tải bản mới nhất; bấm lần nữa nếu bạn vẫn muốn đổi." : problemOf(error));
    }
    setBusy(false);
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) { setFailure(""); putBack(); } }} title={deadline ? "Đổi hạn của task này?" : "Dời buổi họp này?"}
      description={deadline ? "Hạn đổi với cả nhóm, và người làm được báo." : "Giờ họp đổi với cả nhóm, và mọi người được báo."}
      footer={<><Button disabled={busy} onClick={() => { setFailure(""); putBack(); }}>Hủy</Button><Button variant="primary" loading={busy} onClick={() => void run()}>{deadline ? "Đổi hạn" : "Dời"}</Button></>}>
      <div className="grid gap-1 text-sm">
        <p className="font-semibold wrap-anywhere">{clip(item.title, 120)}</p>
        <p>{deadline ? `Từ ${fullDay(old.date)} sang ${fullDay(due.date)}, vẫn lúc ${due.time}.` : `Từ ${fullDay((before as When).start.date)}, ${hours(before as When)} sang ${fullDay((after as When).start.date)}, ${hours(after as When)}.`}</p>
        {outside && <p className="font-medium">Ngày này nằm ngoài Sprint của task.</p>}
        <BusyNote who={busyWho} members={work.members} me={me} choosing />
      </div>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
    </Dialog>
  );
}
