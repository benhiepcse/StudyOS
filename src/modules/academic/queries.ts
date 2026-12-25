"use client";

// Phần của module này mà màn hình của module khác được dùng, như service.ts ở phía server.
import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { SemesterDTO, SubjectDTO, SubjectOverviewDTO } from "./service";

export const SUBJECTS = ["subjects"], SEMESTERS = ["semesters"];

/** Mọi môn, cả môn đã lưu trữ: task cũ vẫn cần tên và màu của môn. */
export const useSubjects = () =>
  useQuery({ queryKey: SUBJECTS, queryFn: () => api<SubjectDTO[]>("GET", "/subjects?includeArchived=true") });

/** Tiến độ và lịch sắp tới của từng môn. Task và lịch đổi ở trang khác, nên luôn hỏi lại khi mở trang. */
export const useSubjectsOverview = () =>
  useQuery({ queryKey: [...SUBJECTS, "overview"], queryFn: () => api<SubjectOverviewDTO[]>("GET", "/subjects/overview"), staleTime: 0 });

export const useSemesters = () => useQuery({ queryKey: SEMESTERS, queryFn: () => api<SemesterDTO[]>("GET", "/semesters") });
