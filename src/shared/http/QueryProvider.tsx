"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { actAs } from "./client";
import { ApiError } from "./errors";

const create = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Lỗi mà máy chủ đã trả lời rõ (4xx) thì gửi lại cũng vậy.
      retry: (failures, error) => failures < 2 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

/** Bộ nhớ dữ liệu của phần sau đăng nhập. Đăng xuất là tải lại cả trang, nên dữ liệu không còn cho người kế tiếp. */
export function QueryProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [client] = useState(() => {
    actAs(userId); // trước yêu cầu đầu tiên, và mãi là người mà bộ nhớ này thuộc về
    return create();
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
