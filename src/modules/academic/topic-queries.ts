"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTaskWrites } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { toast } from "@/shared/ui/Toast";
import { withMoves, type Move, type Spot, type TopicDTO } from "./tree";

/** Khóa này cũng được viết trong tasks/queries.ts: xong task là xong bài. */
const TOPICS = ["topics"];
const topicsOf = (subjectId: string) => [...TOPICS, subjectId];

export const useTopics = (subjectId: string | undefined) =>
  useQuery({ queryKey: topicsOf(subjectId ?? ""), enabled: subjectId !== undefined, queryFn: () => api<TopicDTO[]>("GET", `/topics?subjectId=${subjectId}`) });

/** Điều đầu tiên mà server nói về các trường, vì ở đây không có form nào để đặt nó cạnh ô. */
export const reasonOf = (error: unknown) => Object.values(fieldErrors(error)).flat()[0] ?? messageOf(error);

export function useTopicWrites(subjectId: string) {
  const cache = useQueryClient(), saveKey = useSaveKey(), key = topicsOf(subjectId), { refreshLists } = useTaskWrites();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set()), [moves, setMoves] = useState<readonly Move[]>([]);
  // Các lần chuyển chỗ được gửi lần lượt, để lần sau dùng đúng phiên bản mà lần trước vừa tạo ra. Một lần hỏng thì các lần xếp sau nó bị bỏ.
  const line = useRef({ last: Promise.resolve(), waiting: 0, round: 0 });
  // Mục tiêu đếm theo bài.
  const refresh = () => Promise.all([key, ["goals"]].map((queryKey) => cache.invalidateQueries({ queryKey })));
  const failed = (error: unknown, title: string) => {
    void refresh();
    toast({ title, description: isCode(error, "VERSION_CONFLICT") ? "Nội dung vừa được sửa ở nơi khác. Đã tải bản mới, hãy thử lại." : reasonOf(error), tone: "error" });
  };
  const during = async (id: string, run: () => Promise<void>) => {
    setBusy((old) => new Set(old).add(id));
    try { await run(); } finally { setBusy((old) => new Set([...old].filter((one) => one !== id))); }
  };
  return {
    busy, refresh,
    set: (topics: TopicDTO[]) => { cache.setQueryData(key, topics); void refresh(); },
    /** Các lần chuyển đang chờ server, theo thứ tự. Đặt chồng lên danh sách bằng `withMoves`: dữ liệu tải lại giữa chừng không đè được lên chúng. */
    moves,
    /** Hiện ngay ở chỗ mới, và trở về chỗ cũ khi server từ chối. */
    move: (topic: TopicDTO, spot: Spot, moveTask = false) => during(topic.id, async () => {
      const queue = line.current, { round } = queue, one = { id: topic.id, spot };
      queue.waiting++;
      setMoves((old) => [...old, one]);
      const send = async () => {
        queue.waiting--;
        if (round !== queue.round) return;
        const version = cache.getQueryData<TopicDTO[]>(key)?.find(({ id }) => id === topic.id)?.version ?? topic.version;
        try {
          const saved = await api<TopicDTO>("POST", `/topics/${topic.id}/move`, { ...spot, moveTask }, { version, idempotencyKey: saveKey.keyFor([topic.id, version, spot]) });
          await cache.cancelQueries({ queryKey: key });
          cache.setQueryData<TopicDTO[]>(key, (list) => list && withMoves(list, [one]).map((each) => (each.id === saved.id ? { ...each, version: saved.version } : each)));
          setMoves((old) => old.filter((each) => each !== one));
          if (!queue.waiting) await refresh();
        } catch (error) {
          queue.round++;
          setMoves([]);
          failed(error, `Chưa chuyển được “${topic.name}”`);
        }
      };
      await (queue.last = queue.last.then(send));
    }),
    duplicate: (topic: TopicDTO) => during(topic.id, async () => {
      try {
        await api("POST", `/topics/${topic.id}/duplicate`);
        await refresh();
      } catch (error) {
        failed(error, "Chưa nhân bản được");
      }
    }),
    /** `done` bỏ trống: chỉ tạo task cho bài. */
    task: (topic: TopicDTO, done?: boolean) => during(topic.id, async () => {
      try {
        const saved = await api<TopicDTO>("POST", `/topics/${topic.id}/task`, { done });
        cache.setQueryData<TopicDTO[]>(key, (list) => list?.map((one) => (one.id === saved.id ? saved : one)));
        if (done === undefined) toast({ title: `Đã tạo task “${topic.name}”`, description: "Xếp giờ cho nó trên Lịch, hoặc để kế hoạch học xếp giúp.", tone: "success" });
        void refreshLists();
      } catch (error) {
        failed(error, done === undefined ? "Chưa tạo được task" : "Chưa lưu được");
      }
    }),
    async remove(topic: TopicDTO, opts: { version: number; idempotencyKey: string }) {
      await api("DELETE", `/topics/${topic.id}`, undefined, opts);
      await refresh();
    },
  };
}
