"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import { isCode } from "@/shared/http/problems";
import type { PendingDTO, PreviewDTO, StudyPlanDTO, StudyPlanSummary, TemplateDTO } from "./domain";
import type { ConfirmInput, NewTemplate, OutcomeInput, PlanPatch, PreviewInput } from "./schema";

const PLANS = ["study-plans"], TEMPLATES = ["study-templates"];
type Opts = { version?: number; idempotencyKey?: string };

export const usePlans = (subjectId?: string) =>
  useQuery({ queryKey: [...PLANS, "list", subjectId ?? "all"], queryFn: () => api<StudyPlanSummary[]>("GET", `/study-plans${subjectId ? `?subjectId=${subjectId}` : ""}`), staleTime: 0 });
export const usePlanDetail = (id: string) => useQuery({ queryKey: [...PLANS, "one", id], queryFn: () => api<StudyPlanDTO>("GET", `/study-plans/${id}`), staleTime: 0 });
/** Mỗi phút hỏi lại: phiên vừa hết giờ thì câu hỏi hiện ra. */
export const usePending = () => useQuery({
  queryKey: [...PLANS, "pending"], queryFn: () => api<PendingDTO>("GET", "/study-plans/pending"), staleTime: 0,
  refetchInterval: ({ state }) => (isCode(state.error, "UNAUTHENTICATED") ? false : 60_000),
});
export const useTemplates = () => useQuery({ queryKey: TEMPLATES, queryFn: () => api<TemplateDTO[]>("GET", "/study-templates") });

/** Bản xem trước đứng yên trong lúc người dùng đọc nó; đổi một ô là tính lại, và bản cũ còn đó cho tới khi có bản mới. */
export const usePreview = (request: PreviewInput) => useQuery({
  queryKey: [...PLANS, "preview", request], queryFn: () => api<PreviewDTO>("POST", "/study-plans/preview", request),
  placeholderData: keepPreviousData, staleTime: Infinity, gcTime: 0, retry: false,
});

export function useStudyWrites() {
  const cache = useQueryClient();
  // Kế hoạch, lịch, task, mục tiêu và nội dung môn đều đổi theo.
  const all = async <T>(result: Promise<T>) => { const value = await result; void cache.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] !== "preview" }); return value; };
  return {
    refresh: () => cache.invalidateQueries({ queryKey: PLANS }),
    confirm: (body: ConfirmInput, idempotencyKey: string) => all(api<{ id: string }>("POST", "/study-plans", body, { idempotencyKey })),
    patch: (id: string, body: PlanPatch, opts: Opts) => all(api<{ id: string }>("PATCH", `/study-plans/${id}`, body, opts)),
    stop: (id: string, opts: Opts) => all(api("DELETE", `/study-plans/${id}`, undefined, opts)),
    answer: (id: string, version: number, body: OutcomeInput, idempotencyKey?: string) => all(api<{ planId: string; learned: boolean }>("POST", `/time-blocks/${id}/outcome`, body, { version, idempotencyKey })),
    master: (id: string, taskId: string, mastered: boolean) => all(api("PATCH", `/study-plans/${id}/items/${taskId}`, { mastered })),
    saveTemplate: (body: NewTemplate, idempotencyKey: string) => all(api<TemplateDTO>("POST", "/study-templates", body, { idempotencyKey })),
    dropTemplate: ({ id, version }: TemplateDTO) => all(api("DELETE", `/study-templates/${id}`, undefined, { version })),
  };
}
