"use client";

import { DndContext, MouseSensor, TouchSensor, useDraggable, useSensor, useSensors, type DragMoveEvent } from "@dnd-kit/core";
import { CalendarRange, Check, ChevronUp, Hourglass, Plus, SquareChartGantt } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { addDays, daysBetween, localParts, showDate, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Segmented } from "@/shared/ui/Segmented";
import { usePerson } from "@/shared/ui/shell/Shell";
import { useWide } from "@/shared/ui/useWide";
import { cn } from "@/shared/ui/utils";
import type { HubTaskDTO } from "../domain";
import { isLate, shortDue, spanText } from "../plan";
import type { HubWork } from "../queries";
import { dragged, lanesOf, lengthOf, linkPath, monthsOf, openWaits, placeOf, plannedSpan, REACH_DAYS, startedEarly, weekFirst, weeksOf, windowOf, type Grip, type PlannedTask, type Span } from "../timeline";
import { openTask } from "./address";
import { PlannedSheet } from "./PlannedSheet";
import { TaskBadges } from "./TaskCard";
import { usePlanned } from "./usePlanned";
import "./hub-work.css";

type Zoom = "week" | "month";
const DAY = { week: 40, month: 12 }; // px
const NAMES = 208, ROW = 44, LANE = 34; // px
const ZOOMS = [{ value: "week" as const, label: "Tuần" }, { value: "month" as const, label: "Tháng" }];
const short = (date: string) => showDate(date).slice(0, 5);
/** "05/01" or "05/01 – 08/01", with the years when they are not this one. */
const daysText = ({ from, to }: Span, today: string) => (from === to && from.slice(0, 4) === today.slice(0, 4) ? short(from) : spanText({ startOn: from, endOn: to }, today));

/** What the hub does when: sprints, milestones and the planned days of tasks. */
export function Timeline({ work, onAdd }: { work: HubWork; onAdd: () => void }) {
  const { timezone, now } = useClock(), wide = useWide(), planned = usePlanned(work);
  const [form, setForm] = useState<{ id: string; open: boolean } | null>(null);
  // A bar stays in its row after it was moved: a row that jumps away is hard to follow.
  const [first] = useState(() => new Map<string, string>());
  const { data } = work;
  if (!data) return <Card><QueryState what="timeline" error={work.error} retry={work.refetch} /></Card>;

  const { tasks, sprints, milestones } = data, today = localParts(now, timezone).date;
  if (!tasks.length && !sprints.length && !milestones.length) {
    return (
      <Card>
        <EmptyState icon={<SquareChartGantt />} title="Chưa có gì trên Timeline" description="Thêm task rồi chọn ngày dự kiến. Sprint và mốc của nhóm cũng hiện ở đây."
          action={<Button variant="primary" onClick={onAdd}><Plus aria-hidden />Thêm task đầu tiên</Button>} />
      </Card>
    );
  }
  const plannedTasks: PlannedTask[] = [], free: HubTaskDTO[] = [], far: PlannedTask[] = [];
  const reach = { from: addDays(today, -REACH_DAYS), to: addDays(today, REACH_DAYS) };
  for (const task of tasks) {
    const span = planned.shown(task.id) ?? plannedSpan(task, timezone);
    if (span) (placeOf(span, reach) ? plannedTasks : far).push({ task, span });
    else if (task.status !== "done") free.push(task);
  }
  for (const { task, span } of plannedTasks) if (!first.has(task.id)) first.set(task.id, `${span.from} ${span.to}`);
  const by = <T,>(key: (one: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  plannedTasks.sort(by(({ task }) => first.get(task.id)!));
  free.sort(by(({ dueAt }) => dueAt ?? "9")); // without a due date last

  const edit = (task: HubTaskDTO) => setForm({ id: task.id, open: true });
  const edited = form && tasks.find(({ id }) => id === form.id);
  const parts = { work, today, planned: plannedTasks, onEdit: edit };
  const aside = (free.length > 0 || far.length > 0) && (
    <>
      {free.length > 0 && <Unplanned title="Chưa xếp ngày" note="Bấm nút lịch để chọn ngày nhóm định làm." tasks={free} onEdit={edit} />}
      {far.length > 0 && <Unplanned title="Cách hôm nay hơn một năm" note="Xa quá nên không vẽ trên trục." tasks={far.map(({ task }) => task)} days={new Map(far.map(({ task, span }) => [task.id, daysText(span, today)]))} onEdit={edit} />}
    </>
  );
  return (
    <>
      {wide ? (
        <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-4", aside && "lg:grid-cols-[minmax(0,1fr)_272px]")}>
          <Chart {...parts} moving={(id) => planned.shown(id) !== undefined} onChange={(task, to) => void planned.change(task, to)} />
          {aside && <Card material="dense" aria-label="Việc không nằm trên trục" className="hub-fill flex flex-col overflow-clip p-0"><div className="mb-0.5 grid min-h-0 content-start gap-6 overflow-y-auto rounded-[inherit] p-5">{aside}</div></Card>}
        </div>
      ) : (
        <Card material="dense" aria-label="Timeline theo tuần" className="hub-fill flex flex-col overflow-clip p-0">
          <div className="mb-0.5 grid min-h-0 content-start gap-6 overflow-y-auto rounded-[inherit] p-4">
            <Weeks {...parts} />
            {aside}
          </div>
        </Card>
      )}
      {edited && <PlannedSheet key={edited.id} open={form.open} onOpenChange={(open) => setForm({ ...form, open })} work={work} task={edited} />}
    </>
  );
}

interface PartProps { work: HubWork; today: string; planned: PlannedTask[]; onEdit: (task: HubTaskDTO) => void }

/** Tasks that have no place on the axis. */
function Unplanned({ title, note, tasks, days, onEdit }: { title: string; note: string; tasks: HubTaskDTO[]; days?: Map<string, string>; onEdit: (task: HubTaskDTO) => void }) {
  const id = useId(), { now, timezone } = useClock();
  return (
    <section aria-labelledby={id} className="grid gap-2.5">
      <div>
        <h2 id={id} className="text-[1.0625rem] leading-6 font-bold">{title} <span className="ml-1 text-sm font-semibold text-(--text-2) tabular-nums">{tasks.length}<span className="sr-only"> task</span></span></h2>
        <p className="text-[0.8125rem] text-(--text-2)">{note}</p>
      </div>
      <ul className="grid gap-2">
        {tasks.map((task) => <TaskRow key={task.id} task={task} note={days?.get(task.id) ?? (task.dueAt ? `Hạn ${shortDue(task.dueAt, now, timezone).toLowerCase()}` : "Chưa có hạn")} onEdit={onEdit} />)}
      </ul>
    </section>
  );
}

/** A task as a row of a list: its name opens it, the button beside it opens the form with its days. */
function TaskRow({ task, note, badges, onEdit }: { task: HubTaskDTO; note: string; badges?: ReactNode; onEdit: (task: HubTaskDTO) => void }) {
  return (
    <li data-task={task.id} className="flex items-center gap-1 rounded-2xl bg-(--flat-chip) pr-1">
      <button type="button" onClick={() => openTask(task.id)} className="grid min-h-12 min-w-0 flex-1 content-center gap-1 rounded-2xl py-2 pl-3 text-left text-sm -outline-offset-2 hover:underline">
        <span className="line-clamp-2 font-semibold wrap-anywhere">{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-(--text-2) tabular-nums">{note}{badges}</span>
      </button>
      <IconButton label={`Chọn ngày dự kiến cho ${task.title}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => onEdit(task)}><CalendarRange aria-hidden /></IconButton>
    </li>
  );
}

const Diamond = ({ done }: { done: boolean }) => <span aria-hidden className={cn("mx-1 block size-3 shrink-0 rotate-45 rounded-[2px] border-2 border-(--glass-accent-ink)", !done && "bg-(--glass-accent-ink)")} />;

// On a phone ------------------------------------------------------------------------

function Weeks({ work, today, planned, onEdit }: PartProps) {
  const { weekStart } = usePerson(), { now } = useClock(), { sprints, milestones, tasks } = work.data!;
  const [showOld, setShowOld] = useState(false), here = weekFirst(today, weekStart);
  const weeks = weeksOf(planned, sprints, milestones, weekStart), old = weeks.filter(({ to }) => to < today).length;
  const shown = showOld ? weeks : weeks.slice(old);
  return (
    <>
      {old > 0 && <Button className="w-fit" aria-expanded={showOld} onClick={() => setShowOld(!showOld)}><ChevronUp aria-hidden className={cn(showOld && "rotate-180")} />{showOld ? "Ẩn các tuần trước" : `Xem ${old} tuần trước`}</Button>}
      {!shown.length && <p className="text-sm text-(--text-2)">Từ tuần này trở đi chưa có việc nào được xếp ngày.</p>}
      {shown.map((week) => (
        <section key={week.from} aria-labelledby={`week-${week.from}`} className="grid gap-2">
          <div>
            <h2 id={`week-${week.from}`} className="text-[0.9375rem] font-bold tabular-nums">{week.from === here ? "Tuần này, " : "Tuần "}{daysText(week, today)}</h2>
            {week.sprints.length > 0 && <p className="text-[0.8125rem] wrap-anywhere text-(--text-2)">{week.sprints.map(({ name }) => name).join(", ")}</p>}
          </div>
          {week.milestones.length > 0 && (
            <ul className="grid gap-1.5">
              {week.milestones.map(({ id, title, dueOn, doneAt }) => (
                <li key={id} className="flex items-center gap-2 text-sm"><Diamond done={!!doneAt} /><span className="min-w-0 wrap-anywhere">Mốc {short(dueOn)}: <b className="font-semibold">{title}</b>{doneAt && " (đã xong)"}</span></li>
              ))}
            </ul>
          )}
          {week.tasks.length > 0 && (
            <ul className="grid gap-2">
              {week.tasks.map(({ task, span }) => (
                <TaskRow key={task.id} task={task} note={daysText(span, today)} onEdit={onEdit}
                  badges={<>{startedEarly(task, tasks) && <Badge tone="warning" icon={Hourglass}>Còn phải chờ</Badge>}<TaskBadges status task={{ ...task, priority: "medium" }} late={isLate(task, now)} /></>} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

// The chart ---------------------------------------------------------------------------

interface ChartProps extends PartProps { moving: (id: string) => boolean; onChange: (task: HubTaskDTO, to: Span) => void }
interface Drag { id: string; grip: Grip; days: number }
const quiet = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

function Chart({ work, today, planned, moving, onEdit, onChange }: ChartProps) {
  const { sprints, milestones, tasks } = work.data!, { weekStart } = usePerson();
  const [zoom, setZoom] = useState<Zoom>("week"), day = DAY[zoom];
  const [drag, setDrag] = useState<Drag | null>(null);
  const id = useId(), scroller = useRef<HTMLDivElement>(null), seen = useRef<{ from: string; day: number } | null>(null);
  const sprintSpans = sprints.map(({ startOn, endOn }): Span => ({ from: startOn, to: endOn }));
  const axis = windowOf([...planned.map(({ span }) => span), ...sprintSpans, ...milestones.map(({ dueOn }) => ({ from: dueOn, to: dueOn }))], today, weekStart);
  const width = lengthOf(axis) * day, now = (daysBetween(axis.from, today) + 0.5) * day;

  const toToday = () => { const box = scroller.current!; box.scrollLeft = now - (box.clientWidth - NAMES) / 3; };
  // Opens at today. When the zoom changes, or the axis gets longer at its start, the same day stays at the edge.
  useLayoutEffect(() => {
    const box = scroller.current!, old = seen.current;
    if (old) box.scrollLeft = (box.scrollLeft / old.day + daysBetween(axis.from, old.from)) * day;
    else toToday();
    seen.current = { from: axis.from, day };
  }, [axis.from, day]);

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }));
  const read = ({ active, delta }: Pick<DragMoveEvent, "active" | "delta">): Drag => {
    const [task, grip] = String(active.id).split(":") as [string, Grip];
    return { id: task, grip, days: Math.round(delta.x / day) };
  };
  const track = (event: DragMoveEvent) => { const next = read(event); setDrag((old) => (old?.id === next.id && old.days === next.days ? old : next)); };
  const drop = (moved: Drag) => {
    setDrag(null);
    const one = planned.find(({ task }) => task.id === moved.id), to = one && dragged(one.span, moved.grip, moved.days);
    if (one && to && (to.from !== one.span.from || to.to !== one.span.to)) onChange(one.task, to);
  };

  const rows = planned.map((one) => {
    const span = drag?.id === one.task.id ? dragged(one.span, drag.grip, drag.days) : one.span;
    return { ...one, span, place: placeOf(span, axis) ?? placeOf(one.span, axis) }; // a bar that is dragged off the axis stays where it was
  });
  const rowOf = new Map(rows.map(({ task }, i) => [task.id, i])), middle = (row: number) => (row + 0.5) * ROW;
  const links = rows.flatMap(({ task, place }, i) => task.waitsFor.flatMap((other) => {
    const at = rowOf.get(other), before = at === undefined ? null : rows[at]!.place;
    if (!place || !before) return [];
    const to = { x: place.at * day, y: middle(i) };
    return [{ key: `${other} ${task.id}`, ...to, path: linkPath({ x: (before.at + before.days) * day - 2, y: middle(at!) }, to, ROW) }];
  }));
  const bands = sprints.flatMap((sprint, i) => { const place = placeOf(sprintSpans[i]!, axis); return place ? [{ sprint, ...place }] : []; });
  const bandLanes = lanesOf(bands.map(({ at, days }) => ({ from: at, to: at + days })));
  const marks = milestones.flatMap((milestone) => { const place = placeOf({ from: milestone.dueOn, to: milestone.dueOn }, axis); return place ? [{ milestone, x: (place.at + 0.5) * day }] : []; });
  const markLanes = lanesOf(marks.map(({ milestone, x }) => ({ from: x - 12, to: x + 24 + Math.min(200, milestone.title.length * 8) })));
  const height = (lanes: number[]) => (Math.max(0, ...lanes) + 1) * LANE + 8;
  const step = zoom === "week" ? 1 : 7; // days between two lines

  return (
    <Card material="dense" aria-label="Timeline" className="hub-fill flex flex-col overflow-clip p-0">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2.5 px-5 pt-4 pb-3">
        <Segmented label="Mức thu phóng" options={ZOOMS} value={zoom} onValueChange={setZoom} className="w-44" />
        <Button onClick={toToday}>Hôm nay</Button>
        <ul className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-(--text-2)">
          <li className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded bg-primary" />Đang mở</li>
          <li className="flex items-center gap-1.5"><span aria-hidden className="grid h-3 w-5 place-items-center rounded bg-(--success) text-(--on-primary)"><Check className="size-2.5" strokeWidth={4} /></span>Đã xong</li>
          <li className="flex items-center gap-1"><Diamond done={false} />Mốc</li>
          <li className="flex items-center gap-1.5"><svg aria-hidden width="22" height="8"><path d="M0 4H20M16 1L20 4L16 7" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>Xong trước mới làm</li>
        </ul>
      </div>
      <DndContext id={id} sensors={sensors} autoScroll={{ threshold: { x: 0.12, y: 0 } }} onDragMove={track} onDragCancel={() => setDrag(null)} onDragEnd={(event) => drop(read(event))}
        accessibility={{ announcements: quiet, screenReaderInstructions: { draggable: "" } }}>
        <div ref={scroller} role="region" aria-label="Trục thời gian" tabIndex={0} className="relative mx-px mb-px min-h-0 overflow-auto overscroll-contain rounded-b-[inherit] border-t border-(--separator) -outline-offset-2" style={{ scrollPaddingLeft: NAMES + 24, scrollPaddingTop: 72 }}>
          <div className="relative" style={{ width: NAMES + width }}>
            {/* The days. Read out with every sprint, milestone and bar, so not here. */}
            <div aria-hidden className="sticky top-0 z-20 flex h-14 border-b border-(--separator) bg-(--surface) text-xs tabular-nums">
              <div className="sticky left-0 z-10 shrink-0 border-r border-(--separator) bg-(--surface)" style={{ width: NAMES }} />
              <div className="relative" style={{ width }}>
                {monthsOf(axis).map((month) => (
                  <div key={month.from} className="absolute top-0 h-6 overflow-clip border-l border-(--separator)" style={{ left: placeOf(month, axis)!.at * day, width: lengthOf(month) * day }}>
                    <span className="sticky inline-block px-1.5 pt-1.5 font-semibold whitespace-nowrap" style={{ left: NAMES }}>Tháng {Number(month.from.slice(5, 7))}, {month.from.slice(0, 4)}</span>
                  </div>
                ))}
                {Array.from({ length: lengthOf(axis) / step }, (_, i) => {
                  const date = addDays(axis.from, i * step);
                  return (
                    <span key={date} className={cn("absolute top-6 flex h-8 items-center text-(--text-2)", zoom === "week" ? "flex-col justify-center leading-[14px]" : "pl-1.5")} style={{ left: i * step * day, width: step * day }}>
                      {zoom === "month" ? short(date) : <><span className="text-[0.6875rem]">{WEEKDAYS[weekdayOf(date)]}</span><span className={cn("px-1 font-semibold text-foreground", date === today && "rounded-full bg-primary px-2 leading-[18px] text-primary-foreground")}>{Number(date.slice(8))}</span></>}
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="relative">
              {/* Behind everything: the lines of the days or weeks, the days of the sprints, and today. */}
              <div aria-hidden className="absolute inset-y-0" style={{ width, left: NAMES, backgroundImage: "linear-gradient(to right, var(--grid-line) 1px, transparent 1px)", backgroundSize: `${step * day}px 100%` }}>
                {bands.map(({ sprint, at, days }) => <span key={sprint.id} className="absolute inset-y-0 bg-(--chart-track) opacity-40" style={{ left: at * day, width: days * day }} />)}
                <span data-today className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: now - 1 }} />
              </div>
              {bands.length > 0 && (
                <Lane name="Sprint" height={height(bandLanes)} width={width}>
                  {bands.map(({ sprint, at, days }, i) => (
                    <li key={sprint.id} className="absolute flex h-7 overflow-clip rounded-lg border border-(--control-edge) bg-(--surface) text-[0.8125rem]" style={{ left: at * day, width: days * day - 2, top: bandLanes[i]! * LANE + 7 }}>
                      <span className="sticky block max-w-full truncate px-2 leading-[26px]" style={{ left: NAMES }}>
                        <b className="font-semibold">{sprint.name}</b><span className={sprint.state === "upcoming" ? "sr-only" : undefined}>{sprint.state === "active" ? ", đang chạy" : sprint.state === "completed" ? ", đã xong" : ", sắp tới"}</span><span className="sr-only">, {daysText({ from: sprint.startOn, to: sprint.endOn }, today)}</span>
                      </span>
                    </li>
                  ))}
                </Lane>
              )}
              {marks.length > 0 && (
                <Lane name="Mốc" height={height(markLanes)} width={width}>
                  {marks.map(({ milestone: { id, title, dueOn, doneAt }, x }, i) => (
                    <li key={id} className="absolute flex h-7 items-center gap-1 text-[0.8125rem]" style={{ left: x - 10, top: markLanes[i]! * LANE + 7 }}>
                      <Diamond done={!!doneAt} /><span className="max-w-[200px] truncate rounded bg-(--surface) px-1 font-medium" title={title}>{title}<span className="sr-only">, {short(dueOn)}</span>{doneAt && <span className="text-(--text-2)">, đã xong</span>}</span>
                    </li>
                  ))}
                </Lane>
              )}
              {rows.length > 0 ? (
                <div className="relative">
                  <svg aria-hidden width={width} height={rows.length * ROW} className="absolute top-0 text-(--text-2)" style={{ left: NAMES }}>
                    {links.map(({ key, x, y, path }) => <g key={key} data-link={key}><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" /><path d={`M${x - 6} ${y - 4}L${x} ${y}L${x - 6} ${y + 4}Z`} fill="currentColor" /></g>)}
                  </svg>
                  <ul aria-label="Task theo ngày dự kiến">
                    {rows.map(({ task, span, place }) => {
                      const waits = openWaits(task, tasks);
                      return (
                        <li key={task.id} data-task={task.id} className="flex border-t border-(--separator)" style={{ height: ROW }}>
                          <button type="button" onClick={() => openTask(task.id)} title={task.title} className="sticky left-0 z-10 -mt-px flex shrink-0 items-center gap-1.5 border-t border-r border-(--separator) bg-(--surface) pr-2 pl-5 text-left text-[0.8125rem] font-medium -outline-offset-2 hover:underline" style={{ width: NAMES }}>
                            <span className="min-w-0 flex-1 truncate">{task.title}</span>
                            {startedEarly(task, tasks) && <><Hourglass aria-hidden className="size-4 shrink-0 text-(--glass-warning-ink)" /><span className="sr-only">, đang làm khi còn phải chờ việc khác</span></>}
                          </button>
                          <div className="relative" style={{ width }}>
                            {place && <Bar task={task} day={day} place={place} days={daysText(span, today)} dragging={drag?.id === task.id} disabled={moving(task.id) || work.moving(task.id)} onEdit={() => onEdit(task)}
                              label={`Đổi ngày dự kiến của ${task.title}: ${daysText(span, today)}${task.status === "done" ? ", đã xong" : ""}${waits.length ? `, phải chờ ${waits.map(({ title }) => title).join(", ")}` : ""}`} />}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <p className="sticky left-0 flex w-fit items-center gap-2 border-t border-(--separator) px-5 py-6 text-sm">
                  <CalendarRange aria-hidden className="size-5 text-(--glass-accent-ink)" />{tasks.length ? "Chưa task nào có ngày dự kiến. Bấm nút lịch cạnh một task để chọn ngày." : "Nhóm chưa có task nào."}
                </p>
              )}
            </div>
          </div>
        </div>
      </DndContext>
    </Card>
  );
}

/** One row for the sprints or the milestones. */
function Lane({ name, height, width, children }: { name: string; height: number; width: number; children: ReactNode }) {
  return (
    <div className="relative flex border-b border-(--separator)" style={{ height }}>
      <div aria-hidden className="sticky left-0 z-10 -mb-px flex shrink-0 items-center border-r border-b border-(--separator) bg-(--surface) pl-5 text-[0.8125rem] font-semibold text-(--text-2)" style={{ width: NAMES }}>{name}</div>
      <ul aria-label={name} className="relative" style={{ width }}>{children}</ul>
    </div>
  );
}

const GRIP = "absolute inset-y-0 w-2.5 cursor-ew-resize";
const HIT = 44; // px: what a finger needs, also for a bar of one day
/** dnd-kit takes what the node of a draggable has moved itself off the distance of the pointer. The bar follows the pointer, so
    the node is a point in the row that stands still. */
const Still = ({ node }: { node: (el: HTMLElement | null) => void }) => <span ref={node} aria-hidden className="pointer-events-none absolute top-1/2 left-0 size-0" />;
/** The planned days of one task. Dragging it moves the days, dragging an end moves that day, pressing it opens the form. */
function Bar({ task, day, place, days, label, dragging, disabled, onEdit }: { task: HubTaskDTO; day: number; place: { at: number; days: number }; days: string; label: string; dragging: boolean; disabled: boolean; onEdit: () => void }) {
  const { setNodeRef, listeners } = useDraggable({ id: `${task.id}:move`, disabled });
  const start = useDraggable({ id: `${task.id}:start`, disabled }), end = useDraggable({ id: `${task.id}:end`, disabled });
  const width = place.days * day - 2, hit = Math.max(width, HIT), done = task.status === "done";
  return (
    <>
      <Still node={setNodeRef} /><Still node={start.setNodeRef} /><Still node={end.setNodeRef} />
      <button type="button" {...listeners} aria-label={label} aria-busy={disabled || undefined} title={days} onClick={onEdit}
        className={cn("absolute inset-y-0 grid touch-manipulation place-items-center rounded-lg -outline-offset-2 select-none [-webkit-touch-callout:none]", dragging ? "z-[5] cursor-grabbing" : "cursor-grab")}
        style={{ left: place.at * day - (hit - width) / 2, width: hit }}>
        <span className={cn("relative flex h-6 items-center justify-center rounded-lg", done ? "bg-(--success) text-(--on-primary)" : "bg-primary text-primary-foreground", dragging && "shadow-(--glass-shadow) outline-2 outline-(--ring)")} style={{ width }}>
          {done && width >= 16 && <Check aria-hidden className="size-4" strokeWidth={3} />}
          {width >= 30 && <><span {...start.listeners} data-grip="start" className={cn(GRIP, "left-0")} /><span {...end.listeners} data-grip="end" className={cn(GRIP, "right-0")} /></>}
        </span>
      </button>
      {dragging && <span className="pointer-events-none absolute top-2.5 z-[5] rounded-full bg-(--surface) px-2 text-xs leading-6 font-semibold whitespace-nowrap shadow-(--glass-shadow) tabular-nums" style={{ left: (place.at + place.days) * day + 6 }}>{days}</span>}
    </>
  );
}
