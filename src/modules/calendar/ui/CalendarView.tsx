"use client";

import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, CircleAlert, Plus, Repeat, Timer } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { ExamForm } from "@/modules/exams/ui/ExamForm";
import { messageOf } from "@/shared/http/problems";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { Segmented } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { useCalendar } from "../calendarQueries";
import { filtered, hourFrom, onlyThisOne, readView, step, type View, viewQuery, viewRange, type ViewState, viewTitle } from "../calendarView";
import type { BlockDTO, CalendarItem } from "../domain";
import { fullDay, hours, readWhen, type When } from "../eventForm";
import { useCalendarWrites } from "../eventQueries";
import { loadBlock, useBlocks } from "../queries";
import { BlockForm } from "./BlockForm";
import { CalendarFilters } from "./CalendarFilters";
import { CalendarGrid } from "./CalendarGrid";
import { EventForm } from "./EventForm";
import { SeriesEditor } from "./SeriesEditor";
import { SeriesScopeDialog } from "./SeriesScopeDialog";
import { SessionsSheet } from "./SessionsSheet";
import { TimetableForm } from "./TimetableForm";

const VIEW_NAMES: { value: View; label: string }[] = [{ value: "day", label: "Ngày" }, { value: "week", label: "Tuần" }, { value: "month", label: "Tháng" }, { value: "agenda", label: "Sắp tới" }];
const PHONE = "(max-width: 767px)";
const subscribe = (changed: () => void) => {
  const query = matchMedia(PHONE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

const NOTHING: CalendarItem[] = [];

/** The form that was opened last. It stays when it is closed, with what was typed in it. */
type Panel =
  | { form: "event"; eventId?: string; start?: When }
  | { form: "exam"; examId: string }
  | { form: "block"; block: BlockDTO | null; start?: { date: string } }
  | { form: "series"; seriesId: string; date: string }
  | { form: "sessions"; seriesId: string }
  | { form: "timetable" };

/** /calendar: deadlines, events, classes, exams and work sessions together. The view, the day and the filters are in the address. */
export function CalendarView() {
  const { timezone, weekStart } = usePerson(), router = useRouter(), address = useSearchParams();
  const today = localParts(useNow(), timezone).date;
  const state = readView(address), date = state.day ?? today;
  const phone = useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches, () => null);
  const view = state.view ?? (phone === null ? null : phone ? "agenda" : "week"), shown = view ?? "week";
  // From the address itself, which a second quick press finds newer than this drawing of the page.
  function go(change: Partial<ViewState> | ((date: string) => Partial<ViewState>)) {
    const now = readView(new URLSearchParams(window.location.search));
    window.history.replaceState(null, "", `?${viewQuery({ ...now, view: now.view ?? view, ...(typeof change === "function" ? change(now.day ?? today) : change) })}`);
  }
  const { from, to } = viewRange(shown, date, weekStart), current = from <= today && today <= to;

  const { query: { error, refetch }, items: all, move, moving, asking, askingVersion, moveSession, putBack } = useCalendar(from, to);
  const kinds = state.kinds.join(), subjects = state.subjects.join();
  const items = useMemo(() => all && filtered(all, kinds ? kinds.split(",") as ViewState["kinds"] : [], subjects ? subjects.split(",") : []), [all, kinds, subjects]);
  const names = useSubjects().data, subjectNames = useMemo(() => new Map(names?.map(({ id, name }) => [id, name])), [names]);
  const homeless = useBlocks(from, to, timezone).blocks?.filter(({ displaced }) => displaced) ?? [];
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
    if (source === "task") return router.push(`/tasks/${taskId}`);
    if (source === "hub_task" || source === "hub_event") return router.push(`/hubs/${hub!.id}`);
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
  const moved = asking && readWhen(asking.to, asking.item.timezone!);

  return (
    <>
      <PageHeader title="Lịch" actions={<>
        {!current && <Button onClick={() => go({ day: null })}>Hôm nay</Button>}
        <CalendarFilters {...state} onChange={go} />
        <Menu align="end" trigger={<Button variant="primary"><Plus aria-hidden />Thêm</Button>}>
          <MenuItem icon={<CalendarPlus aria-hidden />} onSelect={() => show({ form: "event", start: { start: { date, time: "" }, end: { date: "", time: "" } } })}>Sự kiện</MenuItem>
          <MenuItem icon={<Repeat aria-hidden />} onSelect={() => show({ form: "timetable" })}>Lịch học mỗi tuần</MenuItem>
          <MenuItem icon={<Timer aria-hidden />} onSelect={() => show({ form: "block", block: null, start: { date } })}>Phiên làm việc</MenuItem>
        </Menu>
      </>} />
      <ScrollPanel material="dense" below="actions" label="Lịch" className="max-md:[&>[role=region]]:px-2" top={
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <IconButton label="Khoảng trước" onClick={() => go((day) => ({ day: step(shown, day, -1) }))}><ChevronLeft aria-hidden /></IconButton>
            <p aria-live="polite" className="text-[15px] font-semibold tabular-nums">{view && viewTitle(view, date, weekStart)}</p>
            <IconButton label="Khoảng sau" onClick={() => go((day) => ({ day: step(shown, day, 1) }))}><ChevronRight aria-hidden /></IconButton>
            <Segmented label="Cách xem" options={VIEW_NAMES} value={shown} onValueChange={(next) => go({ view: next })} className="ml-auto max-lg:w-full lg:w-[360px]" />
          </div>
          {!items && !error && view !== "agenda" && <p role="status" className="text-sm text-(--text-2)">Đang tải lịch…</p>}
          {homeless.length > 0 && (
            <p className="text-[13px]">{homeless.length} phiên chưa có chỗ trên lịch. <Link className="font-semibold text-(--glass-accent-ink) underline" href={`/week?day=${localParts(homeless[0]!.startAt, timezone).date}`}>Xếp lại ở Tuần</Link></p>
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
          <EmptyState icon={<CalendarDays />} title={narrowed ? "Không có mục nào khớp bộ lọc" : "Bốn tuần này chưa có gì"} description={narrowed ? undefined : "Thêm lịch học, lịch thi hoặc hạn của task, chúng sẽ hiện ở đây."}
            action={narrowed ? <Button onClick={() => go({ kinds: [], subjects: [] })}>Bỏ lọc</Button> : undefined} />
        ) : (
          <CalendarGrid view={view} date={date} items={items ?? NOTHING} subjects={subjectNames} moving={moving} onOpen={(item) => void edit(item)} onDay={(day) => go({ view: "day", day })}
            onSlot={(day, time) => show({ form: "event", start: time ? hourFrom(day, time) : { start: { date: day, time }, end: { date: "", time } } })}
            onMove={(item, to) => void move({ item, to })}
            onHeld={(item) => toast({ title: "Giờ thi luôn khóa trên lịch", description: `Muốn đổi ngày giờ của “${item.title}” thì sửa trong form Lịch thi.`, action: { label: "Mở form", onClick: () => void edit(item) } })} />
        )}
      </ScrollPanel>

      {panel?.form === "event" && <EventForm {...sheet} eventId={panel.eventId} start={panel.start} />}
      {panel?.form === "exam" && <ExamForm {...sheet} examId={panel.examId} />}
      {panel?.form === "block" && <BlockForm {...sheet} block={panel.block} start={panel.start} />}
      {panel?.form === "timetable" && <TimetableForm {...sheet} />}
      {panel?.form === "series" && <SeriesEditor {...sheet} action="edit" seriesId={panel.seriesId} date={panel.date} onSessions={() => show({ form: "sessions", seriesId: panel.seriesId })} />}
      {panel?.form === "sessions" && <SessionsSheet {...sheet} seriesId={panel.seriesId} />}
      <SeriesScopeDialog open={asking?.open ?? false} onOpenChange={(next) => { if (!next) putBack(); }} title="Dời buổi nào?" confirm="Dời" version={askingVersion} run={moveSession} reload={refetch}
        session={moved ? `${asking.item.title}, sang ${fullDay(moved.start.date)}, ${hours(moved)}` : ""}
        onlyOne={asking && onlyThisOne(asking.item, asking.to, weekStart) ? "Chỉ buổi này được dời: lịch lặp không theo được sang tuần khác hay qua nửa đêm. Muốn đổi cả lịch, hãy bấm vào một buổi và sửa." : undefined} />
    </>
  );
}
