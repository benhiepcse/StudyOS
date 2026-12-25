"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { moveBody } from "./calendarView";
import type { CalendarItem, Clash, Interval } from "./domain";
import { clashLines, fullDay, hours, readWhen } from "./eventForm";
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
  async function done({ item, to }: Drag, warnings: Clash[] = []) {
    const when = readWhen(to, timezone), clashes = clashLines(warnings, timezone).map(({ what, when }) => `${what}, ${when}`).join("; ");
    toast({ title: `Đã dời “${item.title}”`, description: `Sang ${fullDay(when.start.date)}, ${hours(when)}.${clashes && ` Trùng giờ: ${clashes}.`}`, tone: "success" });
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
      const saved = await api<{ warnings?: Clash[] }>("PATCH", `/${item.source === "event" ? "events" : "time-blocks"}/${item.sourceId}`, body,
        { version: item.version, idempotencyKey: saveKey.keyFor([item.key, item.version, body]) });
      saveKey.saved();
      await done(drag, saved.warnings);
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
