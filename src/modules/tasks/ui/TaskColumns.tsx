"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { messageOf } from "@/shared/http/problems";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import { TASK_STATUSES, type TaskDTO, type TaskStatus } from "../domain";
import { STATUS_NAMES, useTaskList, useTaskWrites, type TaskFilters } from "../queries";
import { DeleteTask } from "./DeleteTask";
import { nextStatuses, TaskMenu, TaskMeta } from "./TaskRow";

const DOTS: Record<TaskStatus, string> = { todo: "var(--mod-documents)", in_progress: "var(--st-progress)", blocked: "var(--st-warning)", completed: "var(--st-completed)" };

/** The tasks by status, a column each. A card is dragged to another column with the mouse; its menu does the same with the keyboard and by touch. */
export function TaskColumns({ filters, box }: { filters: Omit<TaskFilters, "status" | "overdue">; /** Gets the focus when a card leaves. */ box: RefObject<HTMLElement | null> }) {
  const writes = useTaskWrites();
  const [deleting, setDeleting] = useState<{ task: TaskDTO; open: boolean } | null>(null);
  const [dragged, setDragged] = useState<TaskDTO | null>(null), [over, setOver] = useState<TaskStatus | null>(null);
  const [moving, setMoving] = useState<Record<string, { task: TaskDTO; to: TaskStatus }>>({}); // shown in the new column at once
  const busy = useRef(new Set<string>());
  useRowFocus(box);
  async function move(task: TaskDTO, to: TaskStatus) {
    if (busy.current.has(task.id)) return;
    busy.current.add(task.id);
    setMoving((all) => ({ ...all, [task.id]: { task, to } }));
    await writes.move(task, to);
    busy.current.delete(task.id);
    setMoving(({ [task.id]: _, ...rest }) => rest);
  }
  return (
    <>
      <div className="task-columns">
        {TASK_STATUSES.map((status) => {
          const open = dragged !== null && nextStatuses(dragged).includes(status);
          return (
            <Column key={status} status={status} filters={filters} moving={Object.values(moving)}
              className={cn(open && "outline-2 outline-dashed outline-(--control-edge)", open && over === status && "outline-solid outline-(--ring)")}
              onDragOver={(e) => { if (open) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(status); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); if (dragged && open) void move(dragged, status); setDragged(null); setOver(null); }}
              card={(task, subject) => (
                <Card key={task.id} task={task} meta={subject} menu={<TaskMenu task={task} done={task.status === "completed"} onMove={(to) => void move(task, to)} onDelete={() => setDeleting({ task, open: true })} />}
                  faded={dragged?.id === task.id || task.id in moving}
                  onDragStart={(e) => { e.dataTransfer.setData("text/plain", task.title); e.dataTransfer.effectAllowed = "move"; setDragged(task); }}
                  onDragEnd={() => { setDragged(null); setOver(null); }} />
              )} />
          );
        })}
      </div>
      {deleting && <DeleteTask task={deleting.task} open={deleting.open} onOpenChange={(open) => setDeleting({ ...deleting, open })} returnFocus={box} />}
    </>
  );
}

type Drag = Pick<React.ComponentProps<"section">, "onDragOver" | "onDragLeave" | "onDrop" | "className">;
function Column({ status, filters, moving, card, className, ...drag }: Drag & { status: TaskStatus; filters: TaskFilters; moving: { task: TaskDTO; to: TaskStatus }[]; card: (task: TaskDTO, meta: ReactNode) => ReactNode }) {
  const list = useTaskList({ ...filters, status: [status] }), subjects = useSubjects(), { timezone } = usePerson(), now = useNow();
  const here = list.data?.pages.flatMap(({ items }) => items).filter(({ id }) => !moving.some(({ task, to }) => task.id === id && to !== status));
  const coming = moving.filter(({ task, to }) => to === status && !here?.some(({ id }) => id === task.id)).map(({ task }) => task);
  const tasks = here && [...coming, ...here];
  return (
    <section {...drag} aria-labelledby={`column-${status}`} data-column={status} className={cn("flex min-h-40 flex-col gap-2.5 rounded-2xl bg-(--flat-trough) p-2.5", className)}>
      <h2 id={`column-${status}`} className="flex items-center gap-2 px-1.5 pt-0.5 text-[0.9375rem] leading-6 font-bold">
        <span aria-hidden className="size-2.5 rounded-full" style={{ background: DOTS[status] }} />{STATUS_NAMES[status]}
        {tasks && <span className="ml-auto text-sm font-semibold text-(--text-2) tabular-nums">{tasks.length}{list.hasNextPage && "+"}<span className="sr-only"> task</span></span>}
      </h2>
      {!tasks ? (
        list.error ? <p role="alert" className="grid justify-items-start gap-2 px-1.5 text-sm">{messageOf(list.error)}<Button onClick={() => void list.refetch()}>Thử lại</Button></p>
          : <div role="status" aria-busy="true" aria-label={`Đang tải ${STATUS_NAMES[status]}`} className="grid gap-2.5"><Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" /></div>
      ) : tasks.length ? (
        <ul className="grid gap-2.5">
          {tasks.map((task) => card(task, <TaskMeta column task={task} status={status} subject={filters.subjectId ? undefined : subjects.data?.find(({ id }) => id === task.subjectId)} now={now} timezone={timezone} />))}
        </ul>
      ) : <p className="px-1.5 text-sm text-(--text-2)">Không có task nào.</p>}
      {list.hasNextPage && <Button loading={list.isFetching} onClick={() => void list.fetchNextPage()}>Tải thêm</Button>}
    </section>
  );
}

function Card({ task, meta, menu, faded, ...drag }: { task: TaskDTO; meta: ReactNode; menu: ReactNode; faded: boolean } & Pick<React.ComponentProps<"li">, "onDragStart" | "onDragEnd">) {
  return (
    <li {...drag} data-row draggable className={cn("flex items-start gap-1 rounded-xl bg-(--flat-chip) py-2 pr-1 pl-3 md:cursor-grab", faded && "opacity-60")}>
      <Link href={`/tasks/${task.id}`} draggable={false} className="min-w-0 flex-1 rounded-lg py-1">
        <span className={cn("block text-[0.9375rem] leading-5 font-semibold wrap-anywhere", task.status === "completed" && "text-(--text-2) line-through")}>{task.title}</span>
        {meta}
      </Link>
      {menu}
    </li>
  );
}
