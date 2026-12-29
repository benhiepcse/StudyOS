"use client";

import { CalendarClock, Ellipsis, Flag, ListChecks, Play, Repeat, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { SubjectDTO } from "@/modules/academic/service";
import { useStudyNow } from "@/modules/focus/queries";
import { dayLabel, localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Checkbox } from "@/shared/ui/Checkbox";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/shared/ui/Menu";
import { cn } from "@/shared/ui/utils";
import { isOverdue, reopenStatus, TASK_STATUSES, transition, type TaskDTO, type TaskStatus } from "../domain";
import { STATUS_NAMES } from "../queries";
import { repeatText } from "../repeat";

/** The statuses that a task can go to now. A finished one can only be opened again, and the server says as what. */
export const nextStatuses = (task: TaskDTO): TaskStatus[] =>
  task.status === "completed" ? [reopenStatus(task.progressPct)] : TASK_STATUSES.filter((to) => transition(task.status, to));

export interface TaskRowProps {
  task: TaskDTO;
  /** Shown with the task; leave it out where the whole list is about one subject. */
  subject?: SubjectDTO;
  now: number;
  timezone: string;
  onMove: (to: TaskStatus) => Promise<void>;
  onDelete: () => void;
}

/** What to know about a task besides its name. */
export function TaskMeta({ task, status, subject, now, timezone, column }: Pick<TaskRowProps, "task" | "subject" | "now" | "timezone"> & { status: TaskStatus; /** Leaves out the status, which the column says. */ column?: boolean }) {
  const due = task.dueAt && localParts(task.dueAt, timezone);
  const late = status !== "completed" && isOverdue(task, { epochMilliseconds: now } as Temporal.Instant);
  const checked = task.checklist.filter((item) => item.checked).length;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-(--text-2) empty:hidden [&_svg]:size-3.5 [&_svg]:shrink-0">
      {late && <Badge tone="overdue">Quá hạn</Badge>}
      {!column && status === "in_progress" && <Badge tone="progress">Đang làm</Badge>}
      {!column && status === "blocked" && <Badge tone="warning">Bị chặn</Badge>}
      {due && <span className="flex items-center gap-1"><CalendarClock aria-hidden />{dayLabel(due.date, localParts(now, timezone).date)}, {due.time}</span>}
      {subject && (
        <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: `var(--mod-${subject.color})` }} /><span className="truncate">{subject.name}</span></span>
      )}
      {task.repeat && <span className="flex items-center gap-1"><Repeat aria-hidden />{repeatText(task.repeat)}</span>}
      {task.priority === "high" && <span className="flex items-center gap-1"><Flag aria-hidden />Ưu tiên cao</span>}
      {task.priority === "low" && <span>Ưu tiên thấp</span>}
      {task.checklist.length > 0 && <span className="flex items-center gap-1 tabular-nums"><ListChecks aria-hidden />{checked}/{task.checklist.length}<span className="sr-only"> mục đã xong</span></span>}
    </span>
  );
}

export function TaskMenu({ task, done, onMove, onDelete }: { task: TaskDTO; done: boolean; onMove: (to: TaskStatus) => void; onDelete: () => void }) {
  const { study } = useStudyNow();
  return (
    <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${task.title}`} className="bg-transparent hover:bg-(--flat-chip)"><Ellipsis aria-hidden /></IconButton>}>
      {!done && <><MenuItem icon={<Play aria-hidden />} onSelect={() => void study(`task:${task.id}`)}>Học ngay</MenuItem><MenuSeparator /></>}
      <MenuLabel>{done ? "Mở lại task" : "Chuyển sang"}</MenuLabel>
      {nextStatuses(task).map((to) => <MenuItem key={to} onSelect={() => onMove(to)}>{STATUS_NAMES[to]}</MenuItem>)}
      <MenuSeparator />
      <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={onDelete}>Xóa task</MenuItem>
    </Menu>
  );
}

/** One task in a list: tick it, open it, or pick a command. Flat, on the glass of the list. */
export function TaskRow({ task, subject, now, timezone, onMove, onDelete }: TaskRowProps) {
  const [wanted, setWanted] = useState<TaskStatus | null>(null); // shown at once, while the server is still busy
  const status = wanted ?? task.status, done = status === "completed";
  const move = async (to: TaskStatus) => {
    if (wanted) return;
    setWanted(to);
    await onMove(to);
    setWanted(null);
  };
  return (
    <li data-row className="flex items-start gap-1 border-b border-(--separator) py-1.5 last:border-0">
      <Checkbox className="w-8 shrink-0 pointer-coarse:w-11" label={<span className="sr-only">Xong: {task.title}</span>} checked={done}
        onCheckedChange={(on) => void move(on === true ? "completed" : reopenStatus(task.progressPct))} />
      <Link href={`/tasks/${task.id}`} className="min-w-0 flex-1 rounded-lg py-1 pointer-coarse:py-2.5">
        <span className={cn("block text-[0.9375rem] leading-5 font-medium wrap-anywhere", done && "text-(--text-2) line-through")}>{task.title}</span>
        <TaskMeta task={task} status={status} subject={subject} now={now} timezone={timezone} />
      </Link>
      <TaskMenu task={task} done={done} onMove={(to) => void move(to)} onDelete={onDelete} />
    </li>
  );
}
