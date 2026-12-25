"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { draftSession, moveBody } from "./calendarView";
import type { BlockDTO, CalendarItem, Clash, Interval, UnscheduledItem } from "./domain";
import { clashLines, fullDay, hours, readWhen, type When, whenInput } from "./eventForm";
import { taskInput, taskValue } from "./form";
import { patchSeries, type Opts } from "./eventQueries";
import type { Scope } from "./ui/SeriesForm";

/** Khóa này cũng được viết trong tasks/queries.ts: đổi một task thì hạn chót và phiên của nó đổi theo; và trong queries.ts. */
const CALENDAR = ["calendar"];
export interface Drag { item: CalendarItem; to: Interval }

/**
 * Mọi mục của các ngày đang xem, và lệnh kéo. Mục hiện ở chỗ mới ngay khi thả; lưu hỏng hoặc đổi ý thì chỉ việc bỏ
 * `moving` là nó về chỗ cũ. Lưu xong thì giữ `moving` cho tới khi dữ liệu mới về, để mục không nhảy qua lại.
 */
export function useCalendar(from: string, to: string) {
  const { timezone } = usePerson(), cache = useQueryClient(), saveKey = useSaveKey();
  const query = useQuery({ queryKey: [...CALENDAR, from, to, timezone], queryFn: () => api<CalendarItem[]>("GET", `/calendar?from=${from}&to=${to}`) });
  const [moving, setMoving] = useState<Record<string, Interval>>({});
  const [asking, setAsking] = useState<Drag & { open: boolean } | null>(null); // một buổi học vừa được kéo, chờ chọn phạm vi; còn lại khi hộp hỏi đang đóng
  const busy = useRef(new Set<string>());
  const items = useMemo(() => query.data?.map((item) => ({ ...item, ...moving[item.key] })), [query.data, moving]);

  const drop = ({ key }: CalendarItem) => {
    busy.current.delete(key);
    setMoving(({ [key]: _, ...rest }) => rest);
  };
  async function done({ item, to }: Drag, warnings: Clash[] = [], late = false) {
    const when = readWhen(to, timezone), clashes = clashLines(warnings, timezone).map(({ what, when }) => `${what}, ${when}`).join("; ");
    toast({ title: `Đã dời “${item.title}”`, description: `Sang ${fullDay(when.start.date)}, ${hours(when)}.${late ? " Phiên kết thúc sau hạn của task." : ""}${clashes && ` Trùng giờ: ${clashes}.`}`, tone: "success" });
    await cache.invalidateQueries();
    drop(item);
  }

  async function move(drag: Drag) {
    const { item, to } = drag;
    if (busy.current.has(item.key)) return;
    busy.current.add(item.key);
    setMoving((now) => ({ ...now, [item.key]: to }));
    if (item.source === "series") return setAsking({ ...drag, open: true });
    const body = moveBody(item, to, "one", timezone);
    try {
      const saved = await api<{ warnings?: Clash[]; conflict?: BlockDTO["conflict"] }>("PATCH", `/${item.source === "event" ? "events" : "time-blocks"}/${item.sourceId}`, body,
        { version: item.version, idempotencyKey: saveKey.keyFor([item.key, item.version, body]) });
      saveKey.saved();
      await done(drag, saved.warnings, saved.conflict === "DEADLINE_MOVED");
    } catch (error) {
      drop(item);
      void cache.invalidateQueries();
      toast({ title: `Chưa dời được “${item.title}”`, tone: "error", description: isCode(error, "VERSION_CONFLICT")
        ? "Mục này vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy xem lại rồi thử lại." : Object.values(fieldErrors(error))[0]?.[0] ?? messageOf(error) });
    }
  }

  return {
    query, items, moving, move, asking,
    /** Phiên bản mới nhất đã tải, cho lần thử sau lỗi 409. */
    askingVersion: query.data?.find(({ key }) => key === asking?.item.key)?.version ?? asking?.item.version ?? 0,
    async moveSession(scope: Scope, opts: Opts) {
      const { warnings } = await patchSeries(asking!.item.sourceId, moveBody(asking!.item, asking!.to, scope, timezone), opts);
      setAsking({ ...asking!, open: false });
      void done(asking!, warnings);
    },
    putBack() {
      drop(asking!.item);
      setAsking({ ...asking!, open: false });
    },
  };
}

/** Kéo task từ danh sách "Chưa xếp lịch" vào lịch, và kéo phiên trở ra. Cả hai hiện ra ngay; lưu hỏng thì về như cũ. */
export function useSessions() {
  const { timezone } = usePerson(), cache = useQueryClient(), saveKey = useSaveKey(), removeKey = useSaveKey();
  const [placing, setPlacing] = useState<Record<string, CalendarItem>>({}), [leaving, setLeaving] = useState<Record<string, true>>({});
  const without = <T,>(all: Record<string, T>, key: string) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== key));
  const create = (task: string, when: When) => {
    const body = { ...taskInput(task), ...whenInput(when) };
    return api<BlockDTO>("POST", "/time-blocks", body, { idempotencyKey: saveKey.keyFor(body) });
  };
  const why = (error: unknown) => Object.values(fieldErrors(error))[0]?.[0] ?? messageOf(error);

  /** `openForm`: lối đi tiếp khi không lưu được, với đúng giờ vừa thả. */
  async function place(item: UnscheduledItem, when: When, shown: Interval, openForm: () => void) {
    const draft = draftSession(item, shown);
    if (draft.key in placing) return;
    setPlacing((all) => ({ ...all, [draft.key]: draft }));
    try {
      const { conflict } = await create(taskValue(item), when);
      saveKey.saved();
      toast({
        title: conflict === "DEADLINE_MOVED" ? `Đã xếp “${item.title}”, nhưng sau hạn` : `Đã xếp phiên cho “${item.title}”`,
        description: `${fullDay(when.start.date)}, ${hours(when)}.${conflict === "OVERLAP" ? " Trùng giờ với một mục khác trên lịch." : ""}`,
        tone: conflict === "DEADLINE_MOVED" ? undefined : "success",
      });
    } catch (error) {
      toast({ title: `Chưa xếp được “${item.title}”`, description: why(error), tone: "error", action: { label: "Chọn giờ khác", onClick: openForm } });
    }
    await cache.invalidateQueries();
    setPlacing((all) => without(all, draft.key));
  }

  /** Bỏ một phiên và giữ task. Hoàn tác là tạo lại đúng phiên đó. */
  async function remove(item: CalendarItem) {
    if (item.key in leaving) return;
    setLeaving((all) => ({ ...all, [item.key]: true }));
    const when = readWhen({ startAt: item.startAt, endAt: item.endAt! }, timezone);
    // Task nhóm không còn là việc của mình thì không tạo lại phiên được.
    const task = item.taskId ?? (item.hub && item.hubTaskId ? `hub:${item.hubTaskId}` : null);
    const undo = async () => {
      try {
        await create(task!, when);
        saveKey.saved();
        toast({ title: `Đã xếp lại “${item.title}”`, tone: "success" });
      } catch (error) {
        toast({ title: `Chưa xếp lại được “${item.title}”`, description: why(error), tone: "error" });
      }
      void cache.invalidateQueries();
    };
    try {
      await api("DELETE", `/time-blocks/${item.sourceId}`, undefined, { version: item.version, idempotencyKey: removeKey.keyFor([item.key, item.version]) });
      removeKey.saved();
      toast({ title: `Đã bỏ phiên của “${item.title}”`, description: "Task vẫn còn.", action: task ? { label: "Hoàn tác", onClick: () => void undo() } : undefined });
    } catch (error) {
      toast({ title: `Chưa bỏ được phiên của “${item.title}”`, tone: "error", description: isCode(error, "VERSION_CONFLICT")
        ? "Phiên vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy xem lại rồi thử lại." : messageOf(error) });
    }
    await cache.invalidateQueries();
    setLeaving((all) => without(all, item.key));
  }
  return { placing, leaving, place, remove };
}
