"use client";

import { ArrowUp, CalendarClock, Flag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { SubjectDTO } from "@/modules/academic/service";
import { dayLabel, localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { cn } from "@/shared/ui/utils";
import type { GoalTask } from "../domain";
import { whyFirst } from "../form";
import { useGoalWrites } from "../queries";

const SHOWN = 5;

export interface GoalTasksProps { title: string; tasks: GoalTask[]; subjects?: SubjectDTO[]; now: number; timezone: string }

/** The tasks of a goal in the order in which to do them, with the reason for that order. Flat, on the card of the goal. */
export function GoalTasks({ title, tasks, subjects, now, timezone }: GoalTasksProps) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul aria-label={`Task của ${title}`}>
        {(all ? tasks : tasks.slice(0, SHOWN)).map((task, i) => (
          <Row key={task.id} {...{ task, now, timezone }} subject={subjects?.find(({ id }) => id === task.subjectId)} why={whyFirst(tasks, i)} />
        ))}
      </ul>
      {tasks.length > SHOWN && <div><Button aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Thu gọn" : `Xem cả ${tasks.length} task`}</Button></div>}
    </>
  );
}

function Row({ task, subject, why, now, timezone }: { task: GoalTask; subject?: SubjectDTO; why?: string; now: number; timezone: string }) {
  const { tick } = useGoalWrites();
  const [wanted, setWanted] = useState<boolean | null>(null); // shown at once, while the server is still busy
  const done = wanted ?? task.status === "completed";
  const due = task.dueAt && localParts(task.dueAt, timezone);
  async function change(on: boolean) {
    if (wanted !== null) return;
    setWanted(on);
    await tick(task);
    setWanted(null);
  }
  return (
    <li data-row className="flex items-start gap-1 border-b border-(--separator) py-1 last:border-0">
      <Checkbox className="w-8 shrink-0 pointer-coarse:w-11" label={<span className="sr-only">Xong: {task.title}</span>} checked={done} onCheckedChange={(on) => void change(on === true)} />
      <Link href={`/tasks/${task.id}`} className="min-w-0 flex-1 rounded-lg py-1 pointer-coarse:py-2.5">
        <span className={cn("block text-sm leading-5 font-medium wrap-anywhere", done && "text-(--text-2) line-through")}>{task.title}</span>
        {!done && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-(--text-2) empty:hidden [&_svg]:size-3.5 [&_svg]:shrink-0">
            {task.dueAt && Date.parse(task.dueAt) < now && <Badge tone="overdue">Quá hạn</Badge>}
            {due && <span className="flex items-center gap-1"><CalendarClock aria-hidden />{dayLabel(due.date, localParts(now, timezone).date)}, {due.time}</span>}
            {task.priority === "high" && <span className="flex items-center gap-1"><Flag aria-hidden />Ưu tiên cao</span>}
            {task.priority === "low" && <span>Ưu tiên thấp</span>}
            {subject && <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: `var(--mod-${subject.color})` }} /><span className="truncate">{subject.name}</span></span>}
            {why && <span className="flex items-center gap-1"><ArrowUp aria-hidden />{why}{!due && task.reason === "due" && " (tính theo hạn mục tiêu)"}</span>}
          </span>
        )}
      </Link>
    </li>
  );
}
