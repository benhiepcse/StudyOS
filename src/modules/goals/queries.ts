"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { reopenStatus, type TaskDTO } from "@/modules/tasks/domain";
import { useTaskWrites } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { toast } from "@/shared/ui/Toast";
import type { GoalDTO, GoalTask } from "./domain";

/** Khóa này cũng được viết trong tasks/queries.ts, vì tiến độ đếm từ task, và trong SubjectPage.tsx. */
const GOALS = ["goals"];
const goalKey = (id: string | undefined) => [...GOALS, "one", id];

export const useGoals = () => useQuery({ queryKey: [...GOALS, "list"], queryFn: () => api<GoalDTO[]>("GET", "/goals"), staleTime: 0 });
/** Một mục tiêu với mọi task của nó: trong danh sách, mục tiêu đã xong không có task. */
export const useGoal = (id: string | undefined, enabled: boolean) =>
  useQuery({ queryKey: goalKey(id), queryFn: () => api<GoalDTO>("GET", `/goals/${id}`), enabled: enabled && id !== undefined, staleTime: 0 });

export function useGoalWrites() {
  const cache = useQueryClient(), { move, refreshLists } = useTaskWrites();
  return {
    refresh: () => cache.invalidateQueries({ queryKey: GOALS }),
    async reload(id: string) {
      const goal = await api<GoalDTO>("GET", `/goals/${id}`);
      cache.setQueryData(goalKey(id), goal);
      return goal;
    },
    /** Đánh dấu xong, hoặc bỏ dấu. Xong khi danh sách mới đã về. */
    async tick(task: GoalTask) {
      if (task.status !== "completed") return move(task, "completed");
      try {
        // Mở lại về trạng thái nào là tùy tiến độ, mà mục tiêu không giữ số đó.
        const now = await api<TaskDTO>("GET", `/tasks/${task.id}`);
        if (now.status === "completed") return await move(now, reopenStatus(now.progressPct));
      } catch (error) {
        toast({ title: "Chưa mở lại được task", description: messageOf(error), tone: "error" });
      }
      await refreshLists();
    },
  };
}
