"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { hubKey, HUBS } from "@/modules/hubs/queries";
import { api, sendFile } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { isCode, messageOf, unanswered } from "@/shared/http/problems";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { BusyDayDTO } from "./busy";
import type { DocsDTO, HubTaskDetailDTO, HubTaskDTO, LabelDTO, SprintDTO, TrashedTaskDTO, WorkDTO } from "./domain";
import { gathered } from "./fresh";
import { activeAssignees, applyMove, type Move } from "./plan";

const workKey = (hubId: string) => [...hubKey(hubId), "work"];
/** Mỗi lệnh của mình cũng làm tín hiệu đồng bộ quay về, và `/work` có thể lớn, nên các lần tải được gộp lại. */
const loadWork = gathered((hubId) => api<WorkDTO>("GET", `/hubs/${hubId}/work`));
const loadTask = gathered((id) => api<HubTaskDetailDTO>("GET", `/hub-tasks/${id}`));

export const workQuery = (hubId: string) => ({ queryKey: workKey(hubId), queryFn: () => loadWork(hubId) });

export const useTrash = (hubId: string, enabled: boolean) =>
  useQuery({ queryKey: [...hubKey(hubId), "trash"], queryFn: () => api<TrashedTaskDTO[]>("GET", `/hubs/${hubId}/trash`), enabled });

/** Lệnh di chuyển của một Hub đi lần lượt, đúng thứ tự người dùng đã kéo; dấu tick và nhãn của một task cũng vậy. */
const lines = new Map<string, Promise<unknown>>();
function inLine<T>(id: string, job: () => Promise<T>): Promise<T> {
  const next = (lines.get(id) ?? Promise.resolve()).then(job);
  lines.set(id, next.catch(() => {}));
  return next;
}
const NOT_BUSY: BusyDayDTO[] = [];
const RETRY_MS = 600;
/** Mất trả lời thì gửi lại một lần. `send` phải dùng cùng một khóa idempotency cho cả hai lần. */
export const twice = <T>(send: () => Promise<T>): Promise<T> => send().catch(async (error) => {
  if (!unanswered(error)) throw error;
  await new Promise((done) => setTimeout(done, RETRY_MS));
  return send();
});

export type HubWork = ReturnType<typeof useHubWork>;

/**
 * Task và Sprint của một Hub, và lệnh di chuyển. Lệnh chưa xong nằm trong `pending` và được vẽ đè lên bản của server, nên
 * bản tải lại giữa chừng không kéo thẻ về chỗ cũ rồi lại đẩy đi.
 */
export function useHubWork(hubId: string, enabled: boolean, members: MemberDTO[]) {
  const cache = useQueryClient(), key = workKey(hubId), me = usePerson().id;
  const query = useQuery({ ...workQuery(hubId), enabled });
  // Ai đó chặn ngày thì không có tín hiệu đồng bộ cho cả nhóm, nên hỏi lại mỗi phút. Chưa đọc được thì không cảnh báo, và không chặn việc gì.
  const busy = useQuery({ queryKey: [...hubKey(hubId), "busy-days"], queryFn: () => api<BusyDayDTO[]>("GET", `/hubs/${hubId}/busy-days`), enabled, staleTime: 0,
    refetchInterval: ({ state }) => (isCode(state.error, "UNAUTHENTICATED") ? false : 60_000) }).data ?? NOT_BUSY;
  const [pending, setPending] = useState<(Move & { key: string })[]>([]);
  const data = query.data && pending.length ? { ...query.data, tasks: pending.reduce(applyMove, query.data.tasks) } : query.data;

  /** Xong khi trình duyệt đã có bản được đọc sau lúc gọi. */
  async function refresh(): Promise<WorkDTO> {
    const work = await loadWork(hubId);
    cache.setQueryData(key, work);
    return work;
  }
  /** Người làm, hoặc `open`: những người khác còn phần chưa xong. Phần của chính mình thì lệnh sang Xong đã tự đánh dấu. */
  const names = (task: HubTaskDTO, open = false) => activeAssignees(task, members).filter(({ userId, done }) => !open || (!done && userId !== me))
    .map(({ userId }) => members.find((one) => one.userId === userId)!.name).join(", ");
  function reason(error: unknown, task: HubTaskDTO): string {
    if (isCode(error, "NOT_ASSIGNEE") && names(task)) return `Task này do ${names(task)} làm, nên chỉ người làm mới đổi được cột.`;
    if (isCode(error, "PARTS_OPEN") && names(task, true)) return `Phần của ${names(task, true)} chưa xong.`;
    if (isCode(error, "NOT_FOUND")) return "Task này đã bị xóa ở nơi khác.";
    return messageOf(error);
  }

  /** Thẻ đổi chỗ ngay. Gửi lại cũng với cùng khóa, nên không bao giờ chuyển hai lần. */
  async function move(task: HubTaskDTO, to: Omit<Move, "id">): Promise<boolean> {
    const one = { id: task.id, ...to, key: crypto.randomUUID() };
    setPending((list) => [...list, one]);
    let moved = true;
    try {
      await inLine(hubId, () => twice(() => api<HubTaskDTO>("POST", `/hub-tasks/${task.id}/move`, to, { idempotencyKey: one.key })));
    } catch (error) {
      moved = false;
      toast({ title: `Chưa chuyển được “${clip(task.title)}”`, description: reason(error, task), tone: "error" });
    }
    await refresh().catch(() => void cache.invalidateQueries({ queryKey: key }));
    setPending((list) => list.filter((other) => other !== one));
    return moved;
  }

  return {
    hubId, members, data, busy, error: query.error, refetch: query.refetch, refresh, move, reason,
    moving: (id: string) => pending.some((one) => one.id === id),
    /** Đưa bản vừa lưu vào mọi nơi đang hiện, rồi tải lại phần còn lại. */
    put(task: HubTaskDTO) {
      cache.setQueryData<WorkDTO>(key, (old) => old && { ...old, tasks: old.tasks.some(({ id }) => id === task.id) ? old.tasks.map((one) => (one.id === task.id ? task : one)) : [...old.tasks, task] });
      void refresh().catch(() => {});
      void cache.invalidateQueries({ queryKey: HUBS, predicate: ({ queryKey }) => queryKey[3] !== "work" });
    },
    /** Bản mới nhất, cho form sau khi bị từ chối vì bản cũ. */
    async newestTask(id: string): Promise<HubTaskDTO> {
      return found((await refresh()).tasks, id);
    },
    async newestSprint(id: string): Promise<SprintDTO> {
      return found((await refresh()).sprints, id);
    },
    async newestLabel(id: string): Promise<LabelDTO> {
      return found((await refresh()).labels, id);
    },
  };
}

/** Lệnh ghi, rồi chờ `shown` đưa kết quả lên màn hình. */
const commands = (shown: () => Promise<unknown>) => ({
  async write<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown, opts?: { version?: number; idempotencyKey?: string }): Promise<T> {
    const result = await api<T>(method, path, body, opts);
    await shown();
    return result;
  },
  async attach<T>(path: string, file: File, idempotencyKey: string): Promise<T> {
    const result = await sendFile<T>(path, file, { idempotencyKey });
    await shown();
    return result;
  },
});

export type Docs = ReturnType<typeof useDocs>;
/** Link chung và file của cả Hub. */
export function useDocs(hubId: string) {
  const cache = useQueryClient(), key = [...hubKey(hubId), "docs"];
  const query = useQuery({ queryKey: key, queryFn: () => api<DocsDTO>("GET", `/hubs/${hubId}/docs`) });
  const refresh = (): Promise<unknown> => cache.invalidateQueries({ queryKey: key });
  return {
    data: query.data, error: query.error, refetch: query.refetch, refresh,
    ...commands(async () => {
      void cache.invalidateQueries({ queryKey: hubKey(hubId), predicate: ({ queryKey }) => queryKey[3] !== "docs" });
      await refresh();
    }),
  };
}

export type TaskParts = ReturnType<typeof useTaskParts>;

/** Những gì nằm bên trong một task: việc nhỏ, link, bình luận, lịch sử, và lệnh trên chúng cùng nhãn. */
export function useTaskParts(work: HubWork, id: string) {
  const cache = useQueryClient(), key = [...hubKey(work.hubId), "task", id];
  const query = useQuery({ queryKey: key, queryFn: () => loadTask(id) });

  async function refresh(): Promise<HubTaskDetailDTO> {
    const detail = await loadTask(id);
    cache.setQueryData(key, detail);
    return detail;
  }
  /** Xong khi thay đổi đã hiện ra. Các con số trên thẻ đi theo sau. */
  const { write, attach } = commands(async () => {
    void work.refresh().catch(() => {});
    await refresh().catch(() => void cache.invalidateQueries({ queryKey: key }));
  });
  return {
    id, data: query.data, error: query.error, refetch: query.refetch, refresh, write, attach,
    tick: (itemId: string, done: boolean) => inLine(id, () => write("PATCH", `/hub-checklist/${itemId}`, { done })),
    /** Lệnh nói "gắn" hay "gỡ" một nhãn, nên bị từ chối vì bản cũ thì làm lại trên bản mới nhất mà không đè lên thay đổi của ai. */
    label: (labelId: string, on: boolean) => inLine(id, async () => {
      const send = (task: HubTaskDTO) => {
        const others = task.labelIds.filter((one) => one !== labelId);
        return api<HubTaskDTO>("PUT", `/hub-tasks/${id}/labels`, { labelIds: on ? [...others, labelId] : others }, { version: task.version });
      };
      const known = cache.getQueryData<WorkDTO>(workKey(work.hubId))?.tasks.find((task) => task.id === id);
      work.put(await send(known ?? await work.newestTask(id)).catch(async (error) => {
        if (!isCode(error, "VERSION_CONFLICT")) throw error;
        return send(await work.newestTask(id));
      }));
    }),
  };
}

function found<T extends { id: string }>(list: T[], id: string): T {
  const one = list.find((item) => item.id === id);
  if (!one) throw new ApiError("NOT_FOUND", 404);
  return one;
}

/** Tên dài trong một thông báo. */
export const clip = (title: string, max = 60) => (title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title);
