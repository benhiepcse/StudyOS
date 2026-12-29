"use client";

import { ConfirmDelete, type ConfirmDeleteProps } from "@/shared/ui/ConfirmDelete";
import { toast } from "@/shared/ui/Toast";
import type { TaskDTO } from "../domain";
import { useTaskWrites } from "../queries";

export function DeleteTask({ task, onDeleted, ...rest }: { task: TaskDTO; onDeleted?: () => void } & Pick<ConfirmDeleteProps, "open" | "onOpenChange" | "returnFocus">) {
  const { remove, reload } = useTaskWrites();
  return (
    // One dialog serves a whole list: another task must not get the save key or the failure of the one before.
    <ConfirmDelete key={task.id} {...rest} title="Xóa task này?" version={task.version}
      description={`“${task.title}” sẽ bị xóa cùng checklist và mọi phiên học đã xếp cho nó. ${task.repeat ? "Việc này cũng thôi lặp lại. " : ""}Không khôi phục được.`}
      run={async ({ version, idempotencyKey }) => {
        await remove(task, idempotencyKey, version);
        toast({ title: `Đã xóa “${task.title}”` });
        onDeleted?.();
      }}
      reload={() => reload(task.id)} />
  );
}
