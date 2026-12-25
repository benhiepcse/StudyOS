"use client";

import { Draggable } from "@fullcalendar/react/interaction";
import { CalendarPlus, GripVertical } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";
import { messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { cn } from "@/shared/ui/utils";
import { draftSession, sessionMinutes } from "../calendarView";
import type { UnscheduledItem } from "../domain";
import { showMinutes } from "../plan";
import { useUnscheduled } from "../queries";
import { toneOf } from "./CalendarItemView";

export interface UnscheduledProps {
  /** Being placed at this moment. */
  hidden: (item: UnscheduledItem) => boolean;
  /** Opens the form of a session for this task. */
  onPlace: (item: UnscheduledItem) => void;
  /** The rows can be dragged into the calendar next to them. */
  draggable?: boolean;
}

/** The tasks without a session to come, nearest due date first. The button of a row does what dragging does. */
export function Unscheduled({ hidden, onPlace, draggable = false }: UnscheduledProps) {
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const { data, error, isFetching, refetch } = useUnscheduled(), list = useRef<HTMLUListElement>(null);
  const items = data?.items.filter((item) => !hidden(item)), known = useRef(items), some = Boolean(items?.length);
  useEffect(() => { known.current = items; });
  useEffect(() => {
    if (!draggable || !some) return;
    const drag = new Draggable(list.current!, {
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
      ? <div className="grid justify-items-start gap-2 text-sm"><p role="alert">Chưa tải được danh sách. {messageOf(error)}</p><Button loading={isFetching} onClick={() => void refetch()}>Thử lại</Button></div>
      : <div role="status" aria-busy aria-label="Đang tải task chưa xếp lịch" className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>;
  }
  if (!items.length) return <p className="text-sm text-(--text-2)">Mọi task đang mở đều đã có phiên làm việc sắp tới.</p>;
  return (
    <>
      <ul ref={list} aria-label="Task chưa xếp lịch" className="grid gap-2">
        {items.map((item) => {
          const due = item.dueAt && localParts(item.dueAt, timezone), minutes = item.remainingMin ?? item.estimatedMin;
          return (
            <li key={item.id} data-task-row={item.id} style={{ "--tone": toneOf(draftSession(item)) } as CSSProperties}
              className={cn("flex min-h-14 items-center gap-1.5 rounded-xl border-l-[3px] border-(--tone) bg-(--flat-chip) py-1.5 pr-1.5 pl-2.5", draggable && "cursor-grab select-none")}>
              {draggable && <GripVertical aria-hidden className="-ml-1 size-4 shrink-0 text-(--text-2)" />}
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="line-clamp-2 text-sm leading-[18px] font-semibold wrap-anywhere">{item.title}</span>
                <span className="text-[13px] leading-4 wrap-anywhere text-(--text-2)">
                  {[item.hub?.name, due ? `Hạn: ${dayLabel(due.date, today)}` : "Chưa có hạn", minutes ? showMinutes(minutes) : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              {draggable
                ? <IconButton label={`Xếp lịch cho ${item.title}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => onPlace(item)}><CalendarPlus aria-hidden /></IconButton>
                : <Button aria-label={`Xếp lịch cho ${item.title}`} onClick={() => onPlace(item)}>Xếp lịch</Button>}
            </li>
          );
        })}
      </ul>
      {data!.total > data!.items.length && <p className="mt-2 text-[13px] text-(--text-2)">Đang hiện {data!.items.length} trong {data!.total} task, hạn gần nhất trước.</p>}
    </>
  );
}
