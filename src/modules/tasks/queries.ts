"use client";

import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { DASHBOARD } from "@/modules/dashboard/queries";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { dayLabel, localParts } from "@/shared/time/local";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { reopenStatus, type TaskDTO, type TaskStatus, type TransitionDTO } from "./domain";

export const TASKS = ["tasks"];
const LISTS = [...TASKS, "list"];
export const taskKey = (id: string) => [...TASKS, "one", id];

export const OPEN: TaskStatus[] = ["todo", "in_progress", "blocked"];
export const STATUS_NAMES: Record<TaskStatus, string> = { todo: "Cần làm", in_progress: "Đang làm", blocked: "Bị chặn", completed: "Đã xong" };

export interface TaskFilters { inbox?: boolean; overdue?: boolean; subjectId?: string; status?: TaskStatus[]; q?: string }
/** Đủ để đổi trạng thái: danh sách của module khác không giữ cả task. */
export type MovableTask = Pick<TaskDTO, "id" | "title" | "status" | "version">;
type Page = { items: TaskDTO[]; nextAfter: string | null };

/** Tải lại luôn bắt đầu từ trang đầu, nên task đổi hạn về đúng chỗ của nó. */
export const useTaskList = (filters: TaskFilters) =>
  useInfiniteQuery({
    queryKey: [...LISTS, filters],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams();
      for (const [name, value] of Object.entries({ ...filters, after: pageParam })) if (value) query.set(name, String(value));
      return api<Page>("GET", `/tasks?${query}`);
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.nextAfter,
    placeholderData: keepPreviousData, // danh sách cũ ở lại trong lúc gõ từ khóa
  });

export const useTask = (id: string) => useQuery({ queryKey: taskKey(id), queryFn: () => api<TaskDTO>("GET", `/tasks/${id}`) });

/** Lệnh ghi trên cùng một task chạy lần lượt, vì lệnh sau cần số phiên bản mà lệnh trước trả về. */
const queues = new Map<string, Promise<unknown>>();
export function inOrder<T>(taskId: string, job: () => Promise<T>): Promise<T> {
  const next = (queues.get(taskId) ?? Promise.resolve()).then(job);
  queues.set(taskId, next.catch(() => {}));
  return next;
}

/** Mọi lệnh ghi trên task đã có. `onWritten` nhận từng bản mới, để form đang mở đi theo. */
export function useTaskWrites(onWritten?: (task: TaskDTO) => void) {
  const cache = useQueryClient(), saveKey = useSaveKey(), { timezone } = usePerson();
  const nextText = (at: string) => dayLabel(localParts(at, timezone).date, localParts(Date.now(), timezone).date).toLowerCase();

  /** Đưa bản mới vào mọi nơi đang hiện task này. */
  function put(task: TaskDTO) {
    cache.setQueryData(taskKey(task.id), task);
    cache.setQueriesData<InfiniteData<Page>>({ queryKey: LISTS }, (data) => data && {
      ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((old) => (old.id === task.id ? task : old)) })),
    });
    onWritten?.(task);
  }
  // Phiên làm việc đổi theo task của nó: xong thì ẩn, mở lại thì hiện, xóa thì mất, và mang tên của task. Lịch hiện cả hai,
  // số trên Dashboard và tiến độ của mục tiêu cũng đếm từ các task này.
  const refreshLists = () => Promise.all([LISTS, DASHBOARD, ["time-blocks"], ["calendar"], ["goals"], ["topics"]].map((queryKey) => cache.invalidateQueries({ queryKey })));

  /** Phiên bản mới nhất đã thấy: bản trong `task` có thể cũ hơn lệnh vừa chạy xong trước nó. */
  const newest = <T extends MovableTask>(task: T): T | TaskDTO => {
    const seen = cache.getQueryData<TaskDTO>(taskKey(task.id));
    return seen && seen.version > task.version ? seen : task;
  };

  async function reload(id: string): Promise<TaskDTO> {
    const task = await api<TaskDTO>("GET", `/tasks/${id}`);
    cache.setQueryData(taskKey(id), task);
    void refreshLists();
    return task;
  }

  function failed(error: unknown, task: MovableTask) {
    if ((["VERSION_CONFLICT", "INVALID_TRANSITION", "NOT_FOUND"] as const).some((code) => isCode(error, code))) {
      void reload(task.id).catch(() => refreshLists());
      toast({ title: "Dữ liệu đã đổi ở nơi khác", description: "Đã tải bản mới nhất. Hãy xem lại rồi thử lại.", tone: "error" });
    } else toast({ title: "Chưa lưu được", description: messageOf(error), tone: "error" });
  }

  const send = (task: MovableTask, to: TaskStatus) => inOrder(task.id, async () => {
    const { version } = newest(task);
    const { displacedBlocks, next, ...saved } = await api<TransitionDTO>("POST", `/tasks/${task.id}/transition`, { to },
      { version, idempotencyKey: saveKey.keyFor([task.id, version, to]) });
    saveKey.saved();
    put(saved);
    return { saved, displacedBlocks, next };
  });
  const displaced = (count: number) => (count ? `${count} phiên học chưa có chỗ, vì giờ cũ đã có phiên khác.` : undefined);

  /** Mở lại luôn về Cần làm hoặc Đang làm theo tiến độ, nên trạng thái khác thế cần thêm một lần chuyển. */
  async function undo(task: TaskDTO, before: TaskStatus) {
    try {
      const now = newest(task);
      const first = await send(task, now.status === "completed" ? reopenStatus(now.progressPct) : before);
      if (first.saved.status !== before) await send(task, before);
      toast({ title: `Task trở lại “${STATUS_NAMES[before]}”`, description: displaced(first.displacedBlocks) });
    } catch (error) {
      failed(error, task);
    }
    void refreshLists();
  }

  return {
    put, reload, refreshLists,
    /** Đổi trạng thái, có nút Hoàn tác. Mở lại task đã xong thì không: tick lại là đủ. */
    async move(task: MovableTask, to: TaskStatus) {
      const before = newest(task).status;
      try {
        const { saved, displacedBlocks, next } = await send(task, to);
        toast({
          title: before === "completed" ? `Đã mở lại “${task.title}”` : to === "completed" ? `Đã xong “${task.title}”` : `“${task.title}”: ${STATUS_NAMES[saved.status].toLowerCase()}`,
          description: next ? `Lần tới: ${nextText(next.dueAt)}.` : displaced(displacedBlocks), tone: "success",
          action: before === "completed" ? undefined : { label: "Hoàn tác", onClick: () => void undo(saved, before) },
        });
      } catch (error) {
        failed(error, task);
      }
      await refreshLists();
    },
    /** Lệnh trên checklist: không cần phiên bản, trả về cả task. */
    async checklist(task: TaskDTO, method: "POST" | "PATCH" | "DELETE", itemId: string | null, body: unknown, idempotencyKey?: string) {
      return inOrder(task.id, async () => {
        const saved = await api<TaskDTO>(method, `/tasks/${task.id}/checklist${itemId ? `/${itemId}` : ""}`, body, { idempotencyKey });
        put(saved);
        return saved;
      });
    },
    async remove(task: TaskDTO, idempotencyKey: string, version: number) {
      await inOrder(task.id, () => api("DELETE", `/tasks/${task.id}`, undefined, { version, idempotencyKey }));
      cache.setQueriesData<InfiniteData<Page>>({ queryKey: LISTS }, (data) => data && {
        ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.filter(({ id }) => id !== task.id) })),
      });
      // Trang của nó đang trên đường đóng: chỉ đánh dấu cũ, để lần mở sau hỏi lại máy chủ.
      void cache.invalidateQueries({ queryKey: taskKey(task.id), refetchType: "none" });
      void refreshLists();
    },
  };
}
