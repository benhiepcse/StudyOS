"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { ProgressDTO } from "./domain";
import type { ProgressInput } from "./schema";

const KEY = ["guides", "progress"];
export const useProgress = () => useQuery({ queryKey: KEY, queryFn: () => api<ProgressDTO[]>("GET", "/guides/progress") });

/** Tiến độ chỉ là chuyện phụ: lưu hỏng thì bài hướng dẫn vẫn chạy tiếp, không báo lỗi. */
export function useSaveProgress() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: ProgressInput & { id: string }) => api<ProgressDTO>("PUT", `/guides/${id}/progress`, input, { quiet: true }),
    scope: { id: "guide-progress" }, // lần lượt, để bước sau không bị bước trước ghi đè
    onSuccess: (row) => cache.setQueryData<ProgressDTO[]>(KEY, (rows) => rows && [...rows.filter(({ guideId }) => guideId !== row.guideId), row]),
  }).mutate;
}
