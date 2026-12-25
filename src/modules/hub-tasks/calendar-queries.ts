"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import type { Interval } from "@/modules/calendar/domain";
import { fullDay, hours, readWhen, whenInput } from "@/modules/calendar/eventForm";
import { hubKey } from "@/modules/hubs/queries";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { addDays } from "@/shared/time/local";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { daysText, hubItems, plannedDays, shiftedDue, shiftedPlan, type HubItem } from "./calendar-view";
import type { HubCalendarDTO, HubEventDTO, HubTaskDTO } from "./domain";
import type { Filters } from "./plan";
import { clip, type HubWork } from "./queries";

type Place = Pick<HubItem, "from" | "to" | "startAt" | "endAt">;
/** Hạn hoặc lịch họp vừa được kéo, chờ trả lời. Còn lại khi hộp hỏi đang đóng. */
export interface HubDrag { item: HubItem; to: Interval & { days: number }; open: boolean }

const NO_MEETINGS: HubEventDTO[] = [];

/**
 * Lịch của Hub. Task, Sprint và mốc lấy từ cùng bản `/work` với Board và khung task, nên đổi ở đâu là thấy ở đây ngay;
 * `/calendar` cho lịch họp. Kéo thì mục hiện ở chỗ mới ngay, và bỏ `moving` là nó về chỗ cũ.
 */
export function useHubCalendar(work: HubWork, from: string, to: string, filters: Filters, now: number) {
  const { hubId, data } = work, { timezone } = usePerson(), cache = useQueryClient(), saveKey = useSaveKey(), askKey = useSaveKey();
  const key = [...hubKey(hubId), "calendar"];
  const query = useQuery({ queryKey: [...key, from, to, timezone], queryFn: () => api<HubCalendarDTO>("GET", `/hubs/${hubId}/calendar?from=${from}&to=${to}`) });
  const [moving, setMoving] = useState<Record<string, Place>>({}), [asking, setAsking] = useState<HubDrag | null>(null);
  const busy = useRef(new Set<string>());

  const meetings = query.data?.meetings ?? NO_MEETINGS, chosen = JSON.stringify(filters);
  const items = useMemo(
    () => data && query.data && hubItems(data, meetings, JSON.parse(chosen) as Filters, now, timezone).map((item) => ({ ...item, ...moving[item.key] })),
    [data, query.data, meetings, chosen, now, timezone, moving],
  );
  const hold = (item: HubItem, place: Place) => { busy.current.add(item.key); setMoving((all) => ({ ...all, [item.key]: place })); };
  const release = ({ key }: HubItem) => { busy.current.delete(key); setMoving(({ [key]: _, ...rest }) => rest); };
  const taskOf = (id: string) => data?.tasks.find((one) => one.id === id);
  const refresh = () => cache.invalidateQueries({ queryKey: hubKey(hubId) });

  /** Việc dự kiến được lưu ngay, vì chỉ là ước tính; hạn và lịch họp thì hỏi trước. */
  async function move(item: HubItem, to: HubDrag["to"]) {
    if (busy.current.has(item.key)) return;
    const shift = (date: string) => addDays(date, to.days);
    if (item.kind === "meeting") hold(item, { from: item.from, to: item.to, startAt: to.startAt, endAt: to.endAt });
    else hold(item, { from: shift(item.from), to: shift(item.to), startAt: item.startAt, endAt: null });
    if (item.kind !== "planned") return setAsking({ item, to, open: true });
    const task = taskOf(item.id)!, planned = shiftedPlan(task, to.days, timezone);
    try {
      const saved = await api<HubTaskDTO>("PATCH", `/hub-tasks/${task.id}`, { planned }, { version: task.version, idempotencyKey: saveKey.keyFor([task.id, task.version, planned]) });
      saveKey.saved();
      work.put(saved);
      const days = plannedDays(saved.plannedStartAt!, saved.plannedEndAt!, timezone);
      toast({ title: `Đã dời “${clip(task.title)}”`, description: `Dự kiến ${daysText(days.from, days.to)}. Hạn không đổi.`, tone: "success" });
    } catch (error) {
      toast({ title: `Chưa dời được “${clip(task.title)}”`, tone: "error", description: isCode(error, "VERSION_CONFLICT")
        ? "Task vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy xem lại rồi thử lại." : Object.values(fieldErrors(error))[0]?.[0] ?? work.reason(error, task) });
      await refresh();
    }
    release(item);
  }

  /** Lưu điều vừa hỏi. Lỗi để hộp hỏi tự nói; 409 thì bản mới nhất đã có sẵn cho lần bấm kế. */
  async function confirm() {
    const { item, to } = asking!;
    const send = async <T,>(path: string, body: unknown, version: number) => {
      const saved = await api<T>("PATCH", path, body, { version, idempotencyKey: askKey.keyFor([path, body, version]) });
      askKey.saved();
      return saved;
    };
    try {
      if (item.kind === "deadline") {
        const task = taskOf(item.id), due = shiftedDue(item.startAt, to.days, timezone); // đúng ngày vừa hỏi, dù hạn vừa được đổi ở nơi khác
        if (!task) throw new ApiError("NOT_FOUND", 404);
        work.put(await send<HubTaskDTO>(`/hub-tasks/${task.id}`, { due }, task.version));
        toast({ title: `Đã đổi hạn của “${clip(item.title)}”`, description: `${fullDay(due.date)}, ${due.time}.`, tone: "success" });
      } else {
        const meeting = meetings.find(({ id }) => id === item.id), when = readWhen(to, timezone);
        if (!meeting) throw new ApiError("NOT_FOUND", 404);
        await send(`/hub-events/${item.id}`, whenInput(when), meeting.version);
        toast({ title: `Đã dời “${clip(item.title)}”`, description: `${fullDay(when.start.date)}, ${hours(when)}.`, tone: "success" });
      }
    } catch (error) {
      if (isCode(error, "VERSION_CONFLICT")) await refresh();
      throw error;
    }
    setAsking({ ...asking!, open: false });
    await refresh();
    release(item);
  }

  return {
    items, meetings, moving, move, asking, confirm, refresh,
    error: work.error ?? query.error,
    retry: () => Promise.all([work.refetch(), query.refetch()]),
    putBack() {
      release(asking!.item);
      setAsking({ ...asking!, open: false });
    },
    async newestMeeting(id: string) {
      const meeting = await api<HubEventDTO>("GET", `/hub-events/${id}`);
      void refresh();
      return meeting;
    },
  };
}
export const problemOf = (error: unknown) => Object.values(fieldErrors(error))[0]?.[0] ?? messageOf(error);
