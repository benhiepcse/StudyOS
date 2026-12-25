"use client";

import { CircleAlert } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { messageOf } from "@/shared/http/problems";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { TaskDTO } from "../domain";
import { useTaskList, useTaskWrites, type TaskFilters } from "../queries";
import { DeleteTask } from "./DeleteTask";
import { TaskRow } from "./TaskRow";

export interface TaskListProps {
  filters: TaskFilters;
  /** Shown when nothing matches. */
  empty: ReactNode;
  /** The box around the list. It gets the focus when the last row goes. */
  box: RefObject<HTMLElement | null>;
}

/** The tasks that match the filters, in the order of the server: the closest due date first. */
export function TaskList({ filters, empty, box }: TaskListProps) {
  const list = useTaskList(filters), subjects = useSubjects();
  const writes = useTaskWrites();
  const { timezone } = usePerson(), now = useNow();
  const [deleting, setDeleting] = useState<{ task: TaskDTO; open: boolean } | null>(null);
  useRowFocus(box);

  const tasks = list.data?.pages.flatMap((page) => page.items);
  // The row of the newest version, after a conflict.
  const target = deleting && (tasks?.find(({ id }) => id === deleting.task.id) ?? deleting.task);
  return (
    <>
      {!tasks ? (
        list.error ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được task" description={messageOf(list.error)} action={<Button onClick={() => void list.refetch()}>Thử lại</Button>} />
        ) : (
          <div role="status" aria-busy="true" aria-label="Đang tải task" className="grid gap-5 py-2">
            {[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-3"><Skeleton className="size-[18px]" /><div className="grid flex-1 gap-2"><Skeleton className="w-3/5" /><Skeleton className="w-1/3" /></div></div>)}
          </div>
        )
      ) : tasks.length === 0 ? empty : (
        <ul aria-busy={list.isPlaceholderData || undefined}>
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} now={now} timezone={timezone} subject={filters.subjectId ? undefined : subjects.data?.find(({ id }) => id === task.subjectId)}
              onMove={(to) => writes.move(task, to)} onDelete={() => setDeleting({ task, open: true })} />
          ))}
        </ul>
      )}
      {tasks && list.error && <p role="alert" className="py-2 text-sm font-medium text-(--glass-danger-ink)">Danh sách có thể đã cũ. {messageOf(list.error)}</p>}
      {/* Not while the list is loading again: the next page starts after the last row of the newest list. */}
      {list.hasNextPage && <div className="flex justify-center py-3"><Button loading={list.isFetching} onClick={() => void list.fetchNextPage()}>Tải thêm</Button></div>}
      {target && <DeleteTask task={target} open={deleting.open} onOpenChange={(open) => setDeleting({ task: target, open })} returnFocus={box} />}
    </>
  );
}
