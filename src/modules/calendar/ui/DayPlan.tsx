"use client";

import { CalendarCheck2, CalendarClock, CircleAlert, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { StudyNow } from "@/modules/focus/ui/StudyNow";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { Warnings } from "@/modules/scheduling/ui/Warnings";
import { AfterSessions } from "@/modules/study-plan/ui/AfterSessions";
import { isOverdue, type TaskDTO } from "@/modules/tasks/domain";
import { OPEN, useTaskList, useTaskWrites } from "@/modules/tasks/queries";
import { DeleteTask } from "@/modules/tasks/ui/DeleteTask";
import { TaskRow } from "@/modules/tasks/ui/TaskRow";
import { messageOf } from "@/shared/http/problems";
import { localParts, showDate, WEEKDAY_NAMES, weekdayOf } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { BlockDTO } from "../domain";
import { planDays, showMinutes } from "../plan";
import { useBlocks } from "../queries";
import { useCalendar } from "../calendarQueries";
import { BlockItem } from "./BlockItem";
import { AgendaItem, toneOf } from "./CalendarItemView";
import { DayTimeline } from "./DayTimeline";
import { useBlockForm } from "./useBlockForm";

const TITLE = "text-lg leading-7 font-bold";
const Stale = ({ error }: { error: unknown }) => <p role="alert" className="pt-2 text-sm font-medium text-(--glass-danger-ink)">Dữ liệu có thể đã cũ. {messageOf(error)}</p>;

/** /today, on the calendar of the profile. */
export function DayPlan() {
  const { timezone } = usePerson(), now = useNow();
  const today = localParts(now, timezone).date;
  const plan = usePlanner(), asked = useSearchParams().get("plan");
  // From the notice at the end of the day. Out of the address at once, so that a reload does not ask again.
  useEffect(() => {
    if (asked !== "overdue" || !window.location.search) return;
    window.history.replaceState(null, "", window.location.pathname);
    plan({ trigger: "balance_overdue" });
  }, [asked, plan]);
  return (
    <>
      <PageHeader title="Hôm nay" note={`${WEEKDAY_NAMES[weekdayOf(today)]}, ${showDate(today)}`} actions={<Button data-guide-id="today-auto" variant="primary" onClick={() => plan({ trigger: "optimize_today" })}><CalendarCheck2 aria-hidden />Xếp lịch hôm nay</Button>} />
      <Warnings className="mb-4 lg:mb-6" />
      <AfterSessions className="mb-4 lg:mb-6" />
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] lg:gap-6">
        <DueTasks today={today} now={now} timezone={timezone} />
        <Sessions today={today} now={now} timezone={timezone} />
      </div>
    </>
  );
}

function DueTasks({ today, now, timezone }: { today: string; now: number; timezone: string }) {
  // Open tasks come with the closest due date first, so what is overdue or due today is at the start of the list.
  const list = useTaskList({ status: OPEN }), subjects = useSubjects(), writes = useTaskWrites(), plan = usePlanner();
  const [deleting, setDeleting] = useState<{ task: TaskDTO; open: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useRowFocus(box);

  const loaded = list.data?.pages.flatMap((page) => page.items);
  const until = (task: TaskDTO | undefined) => !!task?.dueAt && localParts(task.dueAt, timezone).date <= today;
  const tasks = loaded?.filter(until);
  const late = (task: TaskDTO) => isOverdue(task, { epochMilliseconds: now } as Temporal.Instant);
  const overdue = tasks?.filter(late) ?? [], due = tasks?.filter((task) => !late(task)) ?? [];
  const more = list.hasNextPage && until(loaded?.at(-1)) &&
    <div className="flex justify-center pt-3"><Button loading={list.isFetching} onClick={() => void list.fetchNextPage()}>Tải thêm</Button></div>;
  const rows = (tasks: TaskDTO[]) => (
    <ul>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} now={now} timezone={timezone} subject={subjects.data?.find(({ id }) => id === task.subjectId)}
          onMove={(to) => writes.move(task, to)} onDelete={() => setDeleting({ task, open: true })} />
      ))}
    </ul>
  );
  const target = deleting && (loaded?.find(({ id }) => id === deleting.task.id) ?? deleting.task);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Việc của hôm nay" className="grid gap-4 rounded-[24px] outline-none lg:gap-6">
      {overdue.length > 0 && (
        <Card aria-labelledby="overdue">
          <div className="flex items-center justify-between gap-3">
            <h2 id="overdue" className={TITLE}>Quá hạn</h2>
            <Button onClick={() => plan({ trigger: "balance_overdue" })}>Xếp lại việc trễ</Button>
          </div>
          {rows(overdue)}
          {!due.length && more}
        </Card>
      )}
      <Card data-guide-id="today-tasks" aria-labelledby="due-today">
        <h2 id="due-today" className={TITLE}>Đến hạn hôm nay</h2>
        {!tasks ? (
          list.error
            ? <EmptyState icon={<CircleAlert />} title="Chưa tải được task" description={messageOf(list.error)} action={<Button onClick={() => void list.refetch()}>Thử lại</Button>} />
            : <div role="status" aria-busy="true" aria-label="Đang tải task" className="grid gap-3 py-3"><Skeleton className="w-3/5" /><Skeleton className="w-2/5" /><Skeleton className="w-1/2" /></div>
        ) : due.length ? rows(due) : <p className="pt-1 text-sm text-(--text-2)">{overdue.length ? "Không có việc nào khác đến hạn hôm nay." : "Không có việc nào đến hạn hôm nay."}</p>}
        {(due.length > 0 || !overdue.length) && more}
        {tasks && list.error && <Stale error={list.error} />}
      </Card>
      {target && <DeleteTask task={target} open={deleting.open} onOpenChange={(open) => setDeleting({ task: target, open })} returnFocus={box} />}
    </div>
  );
}

/** A session with its clock beside it. A task of a hub that is no longer theirs has none. */
function SessionRow({ block: { taskId, hubTaskId, taskTitle }, children }: { block: BlockDTO; children: ReactNode }) {
  const link = taskId ? `task:${taskId}` : hubTaskId && `hub:${hubTaskId}`;
  return <div className="flex items-center gap-2">{children}{link && <StudyNow link={link} name={taskTitle} />}</div>;
}

/** The day by the clock: sessions, which can be edited here, among the classes, exams and events around them. */
function Sessions({ today, now, timezone }: { today: string; now: number; timezone: string }) {
  const { blocks, error: blockError, refetch } = useBlocks(today, today, timezone), subjects = useSubjects();
  const calendar = useCalendar(today, today), error = blockError ?? calendar.query.error;
  const fixed = calendar.items?.filter(({ kind }) => kind !== "block" && kind !== "deadline");
  const card = useRef<HTMLElement>(null), { edit, add, form } = useBlockForm(card);
  const day = blocks && fixed && planDays(blocks, [today], timezone)[0]!;
  return (
    <Card ref={card} aria-labelledby="sessions" tabIndex={-1} className="outline-none">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 id="sessions" className={TITLE}>Dòng thời gian</h2>
          {!!day?.pieces.length && <p className="text-[0.8125rem] text-(--text-2)">Phiên làm việc: {showMinutes(day.minutes)}</p>}
        </div>
        <Button data-guide-id="today-place" onClick={() => add({ date: today })}><Plus aria-hidden />Xếp phiên</Button>
      </div>
      {!day ? (
        error
          ? <EmptyState icon={<CircleAlert />} title="Chưa tải được phiên" description={messageOf(error)} action={<Button onClick={() => { void refetch(); void calendar.query.refetch(); }}>Thử lại</Button>} />
          : <div role="status" aria-busy="true" aria-label="Đang tải phiên" className="grid gap-2"><Skeleton className="h-14 rounded-[10px]" /><Skeleton className="h-14 rounded-[10px]" /></div>
      ) : day.pieces.length || fixed!.length ? (
        <DayTimeline now={now} timezone={timezone} entries={[
          ...day.pieces.map((piece) => ({ key: piece.block.id, startAt: piece.block.startAt, endAt: piece.block.endAt, color: "var(--mod-calendar)",
            content: <SessionRow block={piece.block}><BlockItem piece={piece} date={today} timezone={timezone} onOpen={() => edit(piece.block)} className="min-w-0 flex-1" /></SessionRow> })),
          ...fixed!.map((item) => ({ key: item.key, startAt: item.startAt, endAt: item.endAt!, color: toneOf(item),
            content: <Link href={item.subjectId ? `/subjects/${item.subjectId}` : "/calendar"} className="flex rounded-xl p-2 hover:bg-(--flat-chip)"><AgendaItem item={item} subject={subjects.data?.find(({ id }) => id === item.subjectId)?.name} timezone={timezone} /></Link> })),
        ]} />
      ) : <EmptyState icon={<CalendarClock />} title="Hôm nay chưa có gì trên lịch" description="Xếp giờ cho một task để biết hôm nay làm gì, lúc nào." />}
      {day && error && <Stale error={error} />}
      {form}
    </Card>
  );
}
