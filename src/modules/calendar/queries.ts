"use client";

// Phần của module này mà màn hình của module khác được dùng, như service.ts ở phía server.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { TaskDTO } from "@/modules/tasks/domain";
import { OPEN, TASKS } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { WEEKDAY_NAMES, localParts, showDate, weekdayOf } from "@/shared/time/local";
import { toast } from "@/shared/ui/Toast";
import type { BlockDTO, DailyDTO, UnscheduledDTO } from "./domain";
import { shifted } from "./plan";

/** Khóa này cũng được viết trong tasks/queries.ts: đổi một task thì phiên của nó được tải lại. */
export const BLOCKS = ["time-blocks"];
const LISTS = [...BLOCKS, "list"];
const blockKey = (id: string) => [...BLOCKS, "one", id];

export const loadBlock = (id: string) => api<BlockDTO>("GET", `/time-blocks/${id}`);

/** Mọi phiên chạm vào các ngày `from` đến `to`, tính cả hai. */
const useBlockList = (from: string, to: string, timezone: string) =>
  useQuery({ queryKey: [...LISTS, from, to, timezone], queryFn: () => api<BlockDTO[]>("GET", `/time-blocks?from=${from}&to=${to}`) });

/** Bản mới nhất của phiên đang mở trong form. `block` là bản mà nơi mở form đang có. */
export function useBlock(block: BlockDTO | null) {
  const { data } = useQuery({ queryKey: blockKey(block?.id ?? ""), queryFn: () => loadBlock(block!.id), initialData: block ?? undefined, enabled: block !== null });
  return block && data && data.version >= block.version ? data : block;
}

/** Mọi task chưa xong, để chọn cho phiên mới. Luôn hỏi lại khi mở form: task có thể vừa được thêm. */
export const useOpenTasks = (enabled: boolean) =>
  useQuery({
    queryKey: [...TASKS, "open"], enabled, staleTime: 0,
    queryFn: async () => {
      const tasks: TaskDTO[] = [];
      for (let after: string | null = ""; after !== null;) {
        const page: { items: TaskDTO[]; nextAfter: string | null } =
          await api("GET", `/tasks?${new URLSearchParams({ status: OPEN.join(), limit: "100", ...(after && { after }) })}`);
        tasks.push(...page.items);
        after = page.nextAfter;
      }
      return tasks;
    },
  });

/** Task cá nhân và task nhóm của mình chưa có phiên nào sắp tới. Khóa bắt đầu bằng khóa của Lịch nên được tải lại cùng Lịch. */
export const useUnscheduled = (enabled = true) =>
  useQuery({ queryKey: ["calendar", "unscheduled"], enabled, queryFn: () => api<UnscheduledDTO>("GET", "/calendar/unscheduled") });

/** Việc của một ngày cho cột Nhiệm vụ. Cũng tải lại cùng Lịch. */
export const useDaily = (date: string) =>
  useQuery({ queryKey: ["calendar", "day", date], queryFn: () => api<DailyDTO>("GET", `/calendar/day?date=${date}`) });

export function useBlockWrites() {
  const cache = useQueryClient();
  const setLists = (change: (list: BlockDTO[]) => BlockDTO[]) => cache.setQueriesData<BlockDTO[]>({ queryKey: LISTS }, (list) => list && change(list));
  // Phiên cũng nằm trên Lịch.
  const refresh = () => Promise.all([LISTS, ["calendar"]].map((queryKey) => cache.invalidateQueries({ queryKey })));
  return {
    refresh,
    /** Đưa bản vừa lưu vào mọi nơi đang hiện nó, rồi tải lại: phiên có thể sang một khoảng ngày khác. */
    put(block: BlockDTO) {
      cache.setQueryData(blockKey(block.id), block);
      setLists((list) => list.map((old) => (old.id === block.id ? block : old)));
      void refresh();
    },
    async reload(id: string) {
      const block = await loadBlock(id).finally(() => void refresh());
      cache.setQueryData(blockKey(id), block);
      return block;
    },
    async remove(id: string, opts: { version: number; idempotencyKey: string }) {
      await api("DELETE", `/time-blocks/${id}`, undefined, opts);
      setLists((list) => list.filter((block) => block.id !== id));
      void cache.invalidateQueries({ queryKey: blockKey(id), refetchType: "none" }); // form của nó đang đóng
      void refresh();
    },
  };
}

/**
 * Các phiên của những ngày đang xem, và lệnh kéo một phiên sang ngày khác. Phiên hiện ở chỗ mới ngay; lưu hỏng thì chỉ
 * việc bỏ `moving` là nó về chỗ cũ, và bộ nhớ dữ liệu chưa từng chứa điều chưa được lưu.
 */
export function useBlocks(from: string, to: string, timezone: string) {
  const list = useBlockList(from, to, timezone), { put, refresh } = useBlockWrites(), saveKey = useSaveKey();
  const [moving, setMoving] = useState<Record<string, Partial<BlockDTO>>>({});
  const busy = useRef(new Set<string>());

  async function move(block: BlockDTO, days: number) {
    if (busy.current.has(block.id)) return;
    busy.current.add(block.id);
    const { send, shown } = shifted(block, days, timezone);
    setMoving((now) => ({ ...now, [block.id]: { ...shown, displaced: false } }));
    try {
      const saved = await api<BlockDTO>("PATCH", `/time-blocks/${block.id}`, send, { version: block.version, idempotencyKey: saveKey.keyFor([block.id, block.version, send]) });
      saveKey.saved();
      put(saved);
      const { date } = localParts(saved.startAt, timezone);
      toast({ title: `Đã dời “${saved.taskTitle}”`, description: `Sang ${WEEKDAY_NAMES[weekdayOf(date)]}, ${showDate(date)}. Hạn của task không đổi.`, tone: "success" });
    } catch (error) {
      void refresh();
      toast({ title: `Chưa dời được “${block.taskTitle}”`, tone: "error", description: isCode(error, "VERSION_CONFLICT")
        ? "Phiên vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy xem lại rồi thử lại." : Object.values(fieldErrors(error))[0]?.[0] ?? messageOf(error) });
    } finally {
      busy.current.delete(block.id);
      setMoving(({ [block.id]: _, ...rest }) => rest);
    }
  }
  return { ...list, blocks: list.data?.map((block) => ({ ...block, ...moving[block.id] })), move, isMoving: (id: string) => id in moving };
}
