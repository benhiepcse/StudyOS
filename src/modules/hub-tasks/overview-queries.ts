"use client";

import { useQuery } from "@tanstack/react-query";
import { hubKey } from "@/modules/hubs/queries";
import { api } from "@/shared/http/client";
import type { OverviewDTO } from "./domain";
import { workQuery } from "./queries";

/** Luôn tải lại khi mở: kéo thẻ trên Board chỉ làm mới dữ liệu của Board. */
export const useOverview = (hubId: string) =>
  useQuery({ queryKey: [...hubKey(hubId), "overview"], queryFn: () => api<OverviewDTO>("GET", `/hubs/${hubId}/overview`), staleTime: 0 });

/** Cùng một bản với Board. Mọi mốc và task của Sprint chỉ có ở đây. */
export const useWork = (hubId: string) =>
  useQuery(workQuery(hubId));
