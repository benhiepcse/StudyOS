"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SUBJECTS } from "@/modules/academic/queries";
import { api } from "@/shared/http/client";
import type { BandsDTO, GradeSummaryDTO, SubjectGradesDTO } from "./domain";

/** Khóa này cũng được viết trong SubjectPage.tsx: xóa môn thì điểm của nó mất theo. */
const GRADES = ["grades"];
const oneKey = (subjectId: string) => [...GRADES, "one", subjectId], BANDS = [...GRADES, "bands"];

// Luôn hỏi lại khi mở trang: phiên bản của bảng điểm là của môn, nên đổi tên môn cũng làm nó cũ.

export const useGradeList = () => useQuery({ queryKey: [...GRADES, "list"], queryFn: () => api<GradeSummaryDTO[]>("GET", "/grades"), staleTime: 0 });
export const useGrades = (subjectId: string) =>
  useQuery({ queryKey: oneKey(subjectId), queryFn: () => api<SubjectGradesDTO>("GET", `/subjects/${subjectId}/grades`), staleTime: 0 });
export const useBands = () => useQuery({ queryKey: BANDS, queryFn: () => api<BandsDTO>("GET", "/grades/bands"), staleTime: 0 });

/**
 * Bản mới nhất giữa bộ nhớ dữ liệu và bản mà form vừa lưu. Bộ nhớ báo chậm hơn form một nhịp; thiếu bản này thì các dòng vừa
 * thêm biến mất trong nhịp đó, và ô đang gõ mất con trỏ.
 */
export function useNewest<T extends { version: number }>(cached: T): [T, (saved: T) => T] {
  const [own, setOwn] = useState(cached);
  return [own.version > cached.version ? own : cached, (saved) => { setOwn(saved); return saved; }];
}

export function useGradeWrites() {
  const cache = useQueryClient();
  return {
    put(grades: SubjectGradesDTO) {
      cache.setQueryData(oneKey(grades.subjectId), grades);
      for (const queryKey of [[...GRADES, "list"], SUBJECTS]) void cache.invalidateQueries({ queryKey }); // môn có phiên bản mới
    },
    async reload(subjectId: string) {
      const grades = await api<SubjectGradesDTO>("GET", `/subjects/${subjectId}/grades`);
      cache.setQueryData(oneKey(subjectId), grades);
      return grades;
    },
    putBands(bands: BandsDTO) {
      cache.setQueryData(BANDS, bands);
      void cache.invalidateQueries({ queryKey: [...GRADES, "list"] });
    },
    async reloadBands() {
      const bands = await api<BandsDTO>("GET", "/grades/bands");
      cache.setQueryData(BANDS, bands);
      return bands;
    },
  };
}
