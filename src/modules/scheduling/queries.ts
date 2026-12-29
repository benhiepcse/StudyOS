"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AVAILABILITY, shareVersion } from "@/modules/identity/profileVersion";
import type { TaskDTO } from "@/modules/tasks/domain";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { AppliedDTO, AvailabilityDTO, EffortDTO, HistoryItem, PlanDTO, PlanItem, UndoDTO, WarningsDTO } from "./dto";
import type { ApplyInput, AvailabilityPatch, NewExceptionInput, NewPlanInput } from "./schema";
import { undoText } from "./view";

const SCHEDULE = ["schedule"], HISTORY = [...SCHEDULE, "history"];
const planKey = (id: string | null) => [...SCHEDULE, "plan", id], effortKey = (id: string) => [...SCHEDULE, "effort", id];
type Opts = { version?: number; idempotencyKey: string };
/** Phiên đã hết thì dừng: hỏi đăng nhập lại mỗi phút sẽ cắt ngang người đã chọn "Để sau". */
const eachMinute = ({ state }: { state: { error: unknown } }) => (isCode(state.error, "UNAUTHENTICATED") ? false : 60_000);

// Luôn hỏi lại khi mở trang: đổi task, lịch hay giờ rảnh ở đâu cũng làm các câu trả lời này khác đi.

export const useAvailability = () => useQuery({ queryKey: AVAILABILITY, queryFn: () => api<AvailabilityDTO>("GET", "/availability"), staleTime: 0 });
export const useEffort = (hubTaskId: string) =>
  useQuery({ queryKey: effortKey(hubTaskId), queryFn: () => api<EffortDTO>("GET", `/hub-tasks/${hubTaskId}/effort`), staleTime: 0 });
/** Mỗi phút hỏi lại: thời gian trôi thì việc cũng gần hạn hơn. Khóa bắt đầu bằng khóa của Lịch, nên đổi task hay phiên là tải lại. */
export const useWarnings = () => {
  const { timezone } = usePerson();
  return useQuery({ queryKey: ["calendar", "warnings", timezone], queryFn: () => api<WarningsDTO>("GET", "/schedule-warnings"), staleTime: 0, refetchInterval: eachMinute });
};
/** Mỗi phút hỏi lại: nhóm có phiên vừa bắt đầu thì không chọn được nữa. */
export const usePlan = (id: string | null, open: boolean) =>
  useQuery({ queryKey: planKey(id), queryFn: () => api<PlanDTO>("GET", `/schedule-plans/${id}`), enabled: open && id !== null, refetchInterval: eachMinute });
export const useHistory = (open: boolean) =>
  useQuery({ queryKey: HISTORY, queryFn: () => api<HistoryItem[]>("GET", "/schedule-plans"), enabled: open, staleTime: 0 });

export function useAvailabilityWrites() {
  const cache = useQueryClient();
  const put = (saved: AvailabilityDTO) => {
    cache.setQueryData(AVAILABILITY, saved);
    shareVersion(cache, saved.version);
    for (const queryKey of [["calendar", "warnings"], SCHEDULE]) void cache.invalidateQueries({ queryKey });
    return saved;
  };
  return {
    put,
    patch: (body: AvailabilityPatch, opts: Opts) => api<AvailabilityDTO>("PATCH", "/availability", body, opts),
    async reload() {
      const now = await api<AvailabilityDTO>("GET", "/availability");
      cache.setQueryData(AVAILABILITY, now);
      return now;
    },
    async add(body: NewExceptionInput, idempotencyKey: string) {
      const saved = put(await api<AvailabilityDTO>("POST", "/availability/exceptions", body, { idempotencyKey }));
      if (saved.moved) void cache.invalidateQueries(); // tasks that repeat have a new day
      return saved;
    },
    remove: async (id: string) => put(await api<AvailabilityDTO>("DELETE", `/availability/exceptions/${id}`)),
  };
}

export function useEffortWrite() {
  const cache = useQueryClient();
  return async (hubTaskId: string, remainingMin: number | null, idempotencyKey?: string) => {
    const saved = await api<EffortDTO>("PUT", `/hub-tasks/${hubTaskId}/effort`, { remainingMin }, { idempotencyKey });
    cache.setQueryData(effortKey(hubTaskId), saved);
    void cache.invalidateQueries({ queryKey: ["calendar", "warnings"] });
    return saved;
  };
}

export function usePlanWrites() {
  const cache = useQueryClient(), setEffort = useEffortWrite();
  return {
    async create(request: NewPlanInput) {
      const plan = await api<PlanDTO>("POST", "/schedule-plans", request);
      cache.setQueryData(planKey(plan.id), plan);
      return plan;
    },
    async apply(id: string, choice: ApplyInput, idempotencyKey: string) {
      const applied = await api<AppliedDTO>("POST", `/schedule-plans/${id}/apply`, choice, { idempotencyKey });
      void cache.invalidateQueries();
      return applied;
    },
    refresh: (id: string) => cache.invalidateQueries({ queryKey: planKey(id) }),
    reject: (id: string) => api("POST", `/schedule-plans/${id}/reject`),
    /** Số phút còn lại của một việc. Với task cá nhân chưa có ước lượng thì đó cũng là ước lượng. */
    async setRemaining(item: PlanItem, minutes: number) {
      if (item.kind === "hub_task") await setEffort(item.id, minutes);
      else {
        const { version, estimatedMin } = await api<TaskDTO>("GET", `/tasks/${item.id}`);
        await api("PATCH", `/tasks/${item.id}`, estimatedMin === null ? { estimatedMin: minutes } : { remainingMin: minutes }, { version });
      }
      void cache.invalidateQueries();
    },
  };
}

/** Hoàn tác, và nói kết quả. `null` khi không làm được. */
export function useUndo() {
  const cache = useQueryClient();
  return async (id: string): Promise<UndoDTO | null> => {
    try {
      const result = await api<UndoDTO>("POST", `/schedule-plans/${id}/undo`);
      // Có phiên phải giữ nguyên thì báo như một lỗi, để dòng này ở lại lâu hơn.
      toast({ ...undoText(result), tone: result.kept.length ? "error" : "success" });
      return result;
    } catch (error) {
      toast({ title: "Chưa hoàn tác được", description: messageOf(error), tone: "error" });
      return null;
    } finally {
      void cache.invalidateQueries();
    }
  };
}
