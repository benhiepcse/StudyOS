"use client";

import { CalendarClock } from "lucide-react";
import { useState, type RefObject } from "react";
import { useSubjects } from "@/modules/academic/queries";
import type { TaskDTO } from "@/modules/tasks/domain";
import { useTaskWrites } from "@/modules/tasks/queries";
import { DeleteTask } from "@/modules/tasks/ui/DeleteTask";
import { TaskRow } from "@/modules/tasks/ui/TaskRow";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { usePerson } from "@/shared/ui/shell/Shell";

/** The tasks that are due next. `box` gets the focus when the last row goes. */
export function UpcomingDeadlines({ tasks, now, box }: { tasks: TaskDTO[]; now: number; box: RefObject<HTMLElement | null> }) {
  const { timezone } = usePerson(), subjects = useSubjects(), writes = useTaskWrites();
  const [deleting, setDeleting] = useState<{ task: TaskDTO; open: boolean } | null>(null);
  // The row of the newest version, after a conflict.
  const target = deleting && (tasks.find(({ id }) => id === deleting.task.id) ?? deleting.task);
  return (
    <Card aria-labelledby="upcoming">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="upcoming" className="text-lg leading-7 font-bold">Sắp đến hạn</h2>
        <ButtonLink href="/tasks">Tất cả task</ButtonLink>
      </div>
      {tasks.length ? (
        <ul>
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} now={now} timezone={timezone} subject={subjects.data?.find(({ id }) => id === task.subjectId)}
              onMove={(to) => writes.move(task, to)} onDelete={() => setDeleting({ task, open: true })} />
          ))}
        </ul>
      ) : <EmptyState icon={<CalendarClock />} title="Không có task nào đến hạn" description="Task có hạn trong 7 ngày tới sẽ hiện ở đây." />}
      {target && <DeleteTask task={target} open={deleting.open} onOpenChange={(open) => setDeleting({ task: target, open })} returnFocus={box} />}
    </Card>
  );
}
