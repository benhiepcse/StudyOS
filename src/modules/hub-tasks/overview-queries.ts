"use client";

import { useQuery } from "@tanstack/react-query";
import { hubKey } from "@/modules/hubs/queries";
import { api } from "@/shared/http/client";
import type { InsightDTO, OverviewDTO } from "./domain";
import { workQuery } from "./queries";

/** Luôn tải lại khi mở: kéo thẻ trên Board chỉ làm mới dữ liệu của Board. */
export const useOverview = (hubId: string) =>
  useQuery({ queryKey: [...hubKey(hubId), "overview"], queryFn: () => api<OverviewDTO>("GET", `/hubs/${hubId}/overview`), staleTime: 0 });

/** Cùng một bản với Board. Mọi mốc và task của Sprint chỉ có ở đây. */
export const useWork = (hubId: string) =>
  useQuery(workQuery(hubId));

export const insightKey = (hubId: string, sprintId: string | undefined) => [...hubKey(hubId), "insight", sprintId ?? ""];
/** Không có `sprintId` thì chỉ có số của cả Hub. */
export const useInsight = (hubId: string, sprintId: string | undefined) =>
  useQuery({ queryKey: insightKey(hubId, sprintId), queryFn: () => api<InsightDTO>("GET", `/hubs/${hubId}/insight${sprintId ? `?sprintId=${sprintId}` : ""}`), staleTime: 0 });
