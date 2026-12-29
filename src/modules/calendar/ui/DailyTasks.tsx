"use client";

import { Draggable } from "@fullcalendar/react/interaction";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, GripVertical, Play, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { useStudyNow } from "@/modules/focus/queries";
import { HUBS } from "@/modules/hubs/queries";
import { reopenStatus } from "@/modules/tasks/domain";
import { useTaskWrites } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { addDays, dayLabel, localParts, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { draftSession, sessionMinutes } from "../calendarView";
import type { DailyItem } from "../domain";
import { showMinutes } from "../plan";
import { useDaily } from "../queries";
import { toneOf } from "./CalendarItemView";

/** The day of the column and of the calendar beside it, with how much of it is done. */
export function DailyHead({ date, onDate, onClose, note }: { date: string; onDate: (date: string) => void; onClose?: () => void; note?: string }) {
  const items = useDaily(date).data?.items ?? [], done = items.filter((item) => item.done).length;
  return (
    <div className="grid gap-2">
      {onClose && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[0.9375rem] font-bold">Nhiệm vụ</h2>
          <IconButton label="Ẩn cột nhiệm vụ" onClick={onClose}><X aria-hidden /></IconButton>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <IconButton label="Ngày trước" onClick={() => onDate(addDays(date, -1))}><ChevronLeft aria-hidden /></IconButton>
        <p aria-live="polite" className="text-[0.9375rem] font-semibold tabular-nums">{showDate(date)}</p>
        <IconButton label="Ngày sau" onClick={() => onDate(addDays(date, 1))}><ChevronRight aria-hidden /></IconButton>
      </div>
      <Progress label="Tiến độ" value={done} max={Math.max(items.length, 1)} valueText={`${done}/${items.length} nhiệm vụ`} />
      {note && <p className="text-[0.8125rem] font-semibold">{note}</p>}
    </div>
  );
}

export interface DailyListProps {
  date: string;
  /** Opens the form of a session for this task. */
  onPlace: (item: DailyItem) => void;
  /** The unfinished rows can be dragged into the calendar next to them. */
  draggable?: boolean;
}

/** The tasks of the chosen day: overdue ones (only on today), those of the day, and the finished ones. */
export function DailyList({ date, onPlace, draggable = false }: DailyListProps) {
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const { data, error, isFetching, refetch } = useDaily(date), box = useRef<HTMLDivElement>(null);
  const subjects = useSubjects().data, [folded, setFolded] = useState(false);
  const items = data?.items, known = useRef(items), some = Boolean(items?.some((item) => !item.done));
  useEffect(() => { known.current = items; });
  useEffect(() => {
    if (!draggable || !some) return;
    const drag = new Draggable(box.current!, {
      itemSelector: "[data-task-row]",
      eventData: (el: HTMLElement) => {
        const item = known.current!.find(({ id }) => id === el.dataset.taskRow)!, draft = draftSession(item);
        return { title: item.title, color: toneOf(draft), duration: { minutes: sessionMinutes(item) }, extendedProps: { item: draft, incoming: item } };
      },
    });
    return () => drag.destroy();
  }, [draggable, some]);

  if (!items) {
    return error
      ? <div className="grid justify-items-start gap-2 text-sm"><p role="alert">Chưa tải được nhiệm vụ. {messageOf(error)}</p><Button loading={isFetching} onClick={() => void refetch()}>Thử lại</Button></div>
      : <div role="status" aria-busy aria-label="Đang tải nhiệm vụ" className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>;
  }
  if (!items.length) return <p className="text-sm text-(--text-2)">Không có nhiệm vụ nào trong ngày này.</p>;

  const row = (item: DailyItem) => {
    const due = item.dueAt ? localParts(item.dueAt, timezone) : null;
    const minutes = item.remainingMin ?? item.estimatedMin;
    const about = item.hub?.name ?? subjects?.find(({ id }) => id === item.subjectId)?.name;
    const late = item.group === "overdue" || Boolean(!item.done && item.dueAt && Date.parse(item.dueAt) < Date.now());
    return (
      <DailyRow key={item.id} item={item} drag={draggable} late={late} onPlace={onPlace}
        meta={[about, due && (due.date === date && !late ? due.time : `Hạn: ${dayLabel(due.date, today)} · ${due.time}`), !item.done && minutes ? showMinutes(minutes) : null].filter(Boolean).join(" · ")} />
    );
  };
  const of = (group: DailyItem["group"]) => items.filter((item) => item.group === group);
  const overdue = of("overdue"), day = of("day"), done = of("done");
  const heading = "mb-1.5 flex items-center gap-1.5 text-[0.8125rem] font-bold tracking-wide uppercase";
  return (
    <div ref={box} className="grid gap-4">
      {overdue.length > 0 && (
        <section aria-label="Quá hạn">
          <h3 className={cn(heading, "text-(--glass-danger-ink)")}>Quá hạn <span className="tabular-nums">{overdue.length}</span></h3>
          <ul className="grid gap-2">{overdue.map(row)}</ul>
        </section>
      )}
      {day.length > 0 && (
        <section aria-label={date === today ? "Hôm nay" : `Ngày ${showDate(date)}`}>
          <h3 className={heading}>{date === today ? "Hôm nay" : `Ngày ${showDate(date).slice(0, 5)}`} <span className="text-(--text-2) tabular-nums">{day.length}</span></h3>
          <ul className="grid gap-2">{day.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section aria-label="Đã hoàn thành">
          <h3>
            <button type="button" aria-expanded={!folded} className={cn(heading, "min-h-7 w-full cursor-pointer rounded-lg text-(--text-2) pointer-coarse:min-h-11")} onClick={() => setFolded(!folded)}>
              Đã hoàn thành <span className="tabular-nums">{done.length}</span><ChevronDown aria-hidden className={cn("ml-auto size-4", folded && "-rotate-90")} />
            </button>
          </h3>
          {!folded && <ul className="grid gap-2">{done.map(row)}</ul>}
        </section>
      )}
    </div>
  );
}

function DailyRow({ item, meta, late, drag, onPlace }: { item: DailyItem; meta: ReactNode; late: boolean; drag: boolean; onPlace: (item: DailyItem) => void }) {
  const [wanted, setWanted] = useState<boolean | null>(null); // shown at once, while the server is still busy
  const writes = useTaskWrites(), cache = useQueryClient(), { study } = useStudyNow(), router = useRouter();
  const done = wanted ?? item.done, movable = drag && !done;
  const href = item.hub ? `/hubs/${item.hub.id}?task=${item.id}` : `/tasks/${item.id}`;
  async function tick(on: boolean) {
    if (wanted !== null) return;
    setWanted(on);
    if (item.source === "task") {
      await writes.move({ id: item.id, title: item.title, version: item.version, status: item.status! }, on ? "completed" : reopenStatus(item.progressPct));
    } else {
      try {
        await api("PUT", `/hub-tasks/${item.id}/part`, { done: on });
      } catch (failure) {
        toast({ title: "Chưa lưu được", description: messageOf(failure), tone: "error" });
      }
      await Promise.all([writes.refreshLists(), cache.invalidateQueries({ queryKey: HUBS })]);
    }
    setWanted(null);
  }
  return (
    <li data-task-row={movable ? item.id : undefined} style={{ "--tone": late ? "var(--glass-danger-ink)" : toneOf(draftSession(item)) } as CSSProperties}
      className={cn("flex min-h-14 items-center gap-1 rounded-lg border-l-[3px] border-(--tone) bg-(--flat-chip) py-1.5 pr-1 pl-2", movable && "cursor-grab select-none")}>
      {movable && <GripVertical aria-hidden className="-ml-1 size-4 shrink-0 text-(--text-2)" />}
      <Checkbox className="w-7 shrink-0 pointer-coarse:w-11" label={<span className="sr-only">Xong: {item.title}</span>} checked={done}
        onCheckedChange={(on) => void tick(on === true)} />
      <Link href={href} draggable={false} className="grid min-w-0 flex-1 gap-0.5 rounded-md py-0.5">
        <span className={cn("text-sm leading-[18px] font-semibold wrap-anywhere", done && "text-(--text-2) line-through")}>{item.title}</span>
        {meta && <span className={cn("text-[0.8125rem] leading-4 wrap-anywhere", late ? "text-[color-mix(in_oklab,var(--glass-danger-ink),var(--text)_25%)]" : "text-(--text-2)")}>{meta}</span>}
      </Link>
      <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${item.title}`} className="bg-transparent hover:bg-(--flat-trough)"><Ellipsis aria-hidden /></IconButton>}>
        {!done && <MenuItem icon={<CalendarPlus aria-hidden />} onSelect={() => onPlace(item)}>Xếp lịch</MenuItem>}
        {!done && item.source === "task" && <MenuItem icon={<Play aria-hidden />} onSelect={() => void study(`task:${item.id}`)}>Học ngay</MenuItem>}
        <MenuItem icon={<SquarePen aria-hidden />} onSelect={() => router.push(href)}>Mở task</MenuItem>
      </Menu>
    </li>
  );
}
