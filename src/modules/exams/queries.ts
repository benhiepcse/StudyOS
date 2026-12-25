"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { ExamDTO } from "./domain";

// Ghi xong thì `changed` của lịch tải lại mọi thứ, vì kỳ thi cũng nằm trên lịch, Hôm nay và Tổng quan.

const EXAMS = ["exams"];
const examKey = (id: string | undefined) => [...EXAMS, "one", id];

/** Mọi kỳ thi, cả đã qua. Luôn hỏi lại khi mở trang: sự kiện trên lịch cũng có thể vừa thành kỳ thi. */
export const useExams = () => useQuery({ queryKey: [...EXAMS, "list"], queryFn: () => api<ExamDTO[]>("GET", "/exams"), staleTime: 0 });

/** `enabled` tắt khi form đã đóng: kỳ thi có thể vừa bị xóa. */
export const useExam = (id: string | undefined, enabled: boolean) =>
  useQuery({ queryKey: examKey(id), queryFn: () => api<ExamDTO>("GET", `/exams/${id}`), enabled: enabled && id !== undefined });

/** Bản mới nhất sau lỗi 409. */
export function useNewestExam() {
  const cache = useQueryClient();
  return async (id: string) => {
    const exam = await api<ExamDTO>("GET", `/exams/${id}`);
    cache.setQueryData(examKey(id), exam);
    return exam;
  };
}
