"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { NotificationPage } from "./service";

export const NOTIFICATIONS = ["notifications"];

/** Số chưa đọc nằm trong trang đầu (`pages[0].unread`), nên chuông và danh sách dùng chung một lần tải. */
export const useNotifications = () =>
  useInfiniteQuery({
    queryKey: NOTIFICATIONS,
    queryFn: ({ pageParam }) => api<NotificationPage>("GET", `/notifications${pageParam ? `?cursor=${pageParam}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor,
  });
