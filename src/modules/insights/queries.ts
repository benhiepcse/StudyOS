"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { INSIGHTS } from "@/modules/focus/queries";
import { api } from "@/shared/http/client";
import type { InsightsDTO } from "./service";

/** Task, lịch và phiên học đều làm đổi số ở đây, nên mỗi lần mở đều hỏi lại. Hồ sơ nằm trong khóa: nó quyết định kỳ nào là kỳ nào. */
export const useInsights = (period: InsightsDTO["period"], date: string, profile: { timezone: string; weekStart: number }) =>
  useQuery({
    queryKey: [...INSIGHTS, period, date, profile.timezone, profile.weekStart],
    queryFn: () => api<InsightsDTO>("GET", `/insights?${new URLSearchParams({ period, ...(date && { date }) })}`),
    staleTime: 0, placeholderData: keepPreviousData,
  });
