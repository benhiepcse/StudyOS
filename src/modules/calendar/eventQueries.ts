"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import { invalid } from "@/shared/http/errors";
import { fieldErrors } from "@/shared/http/problems";
import type { Clash, EventDTO } from "./domain";
import type { SeriesDetail } from "./eventForm";
import type { Series } from "./series";

// Sự kiện và lịch lặp trong trình duyệt. Phiên làm việc nằm ở queries.ts.

const EVENTS = ["events", "one"], SERIES = ["event-series"];
export type Opts = { version?: number; idempotencyKey: string };
export type SeriesReply = { seriesId: string; series: Series; droppedExceptions: number; warnings: Clash[] };

/** `enabled` tắt khi form đã đóng: sự kiện có thể vừa bị xóa. */
export const useEvent = (id: string | undefined, enabled: boolean) =>
  useQuery({ queryKey: [...EVENTS, id], queryFn: () => api<EventDTO>("GET", `/events/${id}`), enabled: enabled && id !== undefined });

/** Mọi lịch lặp của người dùng, thứ Hai trước. */
export const useSeriesList = () => useQuery({ queryKey: [...SERIES, "list"], queryFn: () => api<Series[]>("GET", "/event-series") });

/** Một lịch lặp kèm các buổi đã dời hoặc đã hủy. */
export const useSeries = (id: string, enabled: boolean) =>
  useQuery({ queryKey: [...SERIES, "one", id], queryFn: () => api<SeriesDetail>("GET", `/event-series/${id}`), enabled });

/** Lỗi của lệnh sửa lịch lặp mang tên "patch.endDate"; ô trong form tên là "endDate". Buổi không còn trong lịch thì không thuộc ô nào. */
function asFields(error: unknown): never {
  const fields = Object.entries(fieldErrors(error));
  if (!fields.length) throw error;
  throw invalid(Object.fromEntries(fields.map(([name, texts]) => [name === "occurrenceDate" ? "_" : name.replace(/^patch\./, ""), texts ?? []])));
}
export const patchSeries = (id: string, body: unknown, opts: Opts) => api<SeriesReply>("PATCH", `/event-series/${id}`, body, opts).catch(asFields);

export function useCalendarWrites() {
  const cache = useQueryClient();
  async function newest<T>(key: string[], path: string): Promise<T> {
    const data = await api<T>("GET", path);
    cache.setQueryData(key, data);
    return data;
  }
  return {
    /** Đổi giờ của một mục đụng tới lịch, Hôm nay, Tuần, và cảnh báo trùng giờ của các phiên: tải lại mọi thứ đang hiện. */
    changed: () => void cache.invalidateQueries(),
    /** Bản mới nhất sau lỗi 409. */
    newestEvent: (id: string) => newest<EventDTO>([...EVENTS, id], `/events/${id}`),
    newestSeries: (id: string) => newest<SeriesDetail>([...SERIES, "one", id], `/event-series/${id}`),
  };
}

/** Buổi đã hủy trở lại giờ bình thường của lịch. */
export const restoreSession = (series: Series, date: string, idempotencyKey: string) =>
  patchSeries(series.id, { scope: "one", occurrenceDate: date, patch: { start: { date, time: series.localStart }, end: { date, time: series.localEnd } } }, { version: series.version, idempotencyKey });
