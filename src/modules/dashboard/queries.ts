"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import { isCode } from "@/shared/http/problems";
import type { DashboardDTO } from "./service";

/** Đổi task thì tải lại mọi thứ dưới khóa này: xem `refreshLists` trong tasks/queries.ts. */
export const DASHBOARD = ["dashboard"];

/**
 * Lịch, môn và phiên cũng làm đổi số ở đây, nên mỗi lần mở trang đều hỏi lại. Mỗi phút hỏi lại một lần, vì task quá hạn
 * và ngày mới đến mà không ai ghi gì. Hồ sơ nằm trong khóa: "hôm nay" của múi giờ cũ không được hiện dưới múi giờ mới.
 */
export const useDashboard = (timezone: string, weekStart: number) =>
  useQuery({
    queryKey: [...DASHBOARD, "numbers", timezone, weekStart],
    queryFn: () => api<DashboardDTO>("GET", "/dashboard"),
    staleTime: 0,
    // Phiên đã hết thì dừng: hỏi đăng nhập lại mỗi phút sẽ cắt ngang người đã chọn "Để sau".
    refetchInterval: ({ state }) => (isCode(state.error, "UNAUTHENTICATED") ? false : 60_000),
  });

/** Người dùng đã có task nào, và lịch lặp nào chưa. */
export const useStarted = () =>
  useQuery({
    queryKey: [...DASHBOARD, "started"],
    queryFn: async () => {
      const [tasks, series] = await Promise.all([api<{ items: unknown[] }>("GET", "/tasks?limit=1"), api<unknown[]>("GET", "/event-series")]);
      return { task: tasks.items.length > 0, timetable: series.length > 0 };
    },
    staleTime: 0,
  });
