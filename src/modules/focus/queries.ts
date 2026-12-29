"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DASHBOARD } from "@/modules/dashboard/queries";
import { TASKS } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { localParts } from "@/shared/time/local";
import { toast } from "@/shared/ui/Toast";
import { type Clock, clockAt, linkBody } from "./clock";
import { allowSound, type Choice, lastChoice } from "./device";
import type { FocusAction, FocusDTO } from "./domain";
import type { FocusList, HubChoice } from "./service";

export const FOCUS = ["focus"], INSIGHTS = ["insights"];
const CURRENT = [...FOCUS, "current"], LISTS = [...FOCUS, "list"];

/** `offset`: giờ server trừ giờ máy này. Chỉ lấy từ một lần GET mới, vì lệnh ghi gửi lại trả về giờ cũ. null: chưa biết. */
type Current = { session: FocusDTO | null; offset: number | null };

export function useFocus() {
  const cache = useQueryClient();
  return useQuery({
    queryKey: CURRENT,
    queryFn: async (): Promise<Current> => {
      const sent = Date.now(), session = await api<FocusDTO | null>("GET", "/focus/current");
      const offset = session ? Date.parse(session.now) - (sent + Date.now()) / 2 : cache.getQueryData<Current>(CURRENT)?.offset ?? null;
      return { session, offset };
    },
  });
}

/** Phiên đang mở và cách nó trông lúc này. Vẽ lại mỗi giây khi đồng hồ chạy. */
export function useFocusClock(): { query: ReturnType<typeof useFocus>; session: FocusDTO | null; clock: Clock | null } {
  const query = useFocus(), session = query.data?.session ?? null, offset = query.data?.offset ?? 0;
  const [now, setNow] = useState(0);
  const running = session?.state === "running";
  useEffect(() => {
    if (!running) return;
    // Tròn giây, nên bốn lần hỏi mỗi giây chỉ vẽ lại một lần, và không giây nào bị nhảy.
    const tick = () => setNow(Math.floor((Date.now() + offset) / 1000) * 1000);
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [running, offset]);
  return { query, session, clock: session && clockAt(session, Math.max(now, Date.parse(session.now))) };
}

/** Phiên đã xong của một ngày. */
export const useFocusDay = (date: string, timezone: string) =>
  useQuery({ queryKey: [...LISTS, date, timezone], queryFn: () => api<FocusList>("GET", `/focus/sessions?from=${date}&to=${date}`), staleTime: 0 });

/** Task nhóm được giao cho mình mà phần của mình chưa xong. */
export const useHubChoices = (enabled: boolean) =>
  useQuery({ queryKey: [...FOCUS, "hub-tasks"], queryFn: () => api<HubChoice[]>("GET", "/focus/hub-tasks"), enabled, staleTime: 0 });

export function useFocusWrites() {
  const cache = useQueryClient(), saveKey = useSaveKey();

  /** Đưa bản server vừa trả về lên màn hình ngay. Chưa biết lệch giờ thì phải hỏi lại trước khi vẽ được. */
  async function show(session: FocusDTO | null) {
    await cache.cancelQueries({ queryKey: CURRENT });
    const known = cache.getQueryData<Current>(CURRENT);
    if (known) cache.setQueryData<Current>(CURRENT, { ...known, session: session?.state === "done" ? null : session });
    const fresh = cache.invalidateQueries({ queryKey: CURRENT });
    if (session && known?.offset == null) await fresh;
  }
  /** Giờ học đổi thì danh sách, thống kê, Tổng quan và số phút còn lại của task cũng đổi. */
  const refresh = () => Promise.all([LISTS, INSIGHTS, DASHBOARD, TASKS].map((queryKey) => cache.invalidateQueries({ queryKey })));

  return {
    show, refresh,
    /** `undefined`: chưa làm được, và đã báo vì sao. null: phiên không được lưu. */
    async act(session: FocusDTO, action: FocusAction): Promise<FocusDTO | null | undefined> {
      allowSound();
      try {
        const saved = await api<FocusDTO | null>("POST", `/focus/sessions/${session.id}/action`, { action },
          { version: session.version, idempotencyKey: saveKey.keyFor([session.id, session.version, action]) });
        saveKey.saved();
        await show(saved);
        if (action === "finish") void refresh();
        return saved;
      } catch (error) {
        const moved = (["VERSION_CONFLICT", "INVALID_TRANSITION", "NOT_FOUND"] as const).some((code) => isCode(error, code));
        if (moved) await cache.invalidateQueries({ queryKey: CURRENT });
        toast(moved ? { title: "Phiên học đã đổi ở nơi khác", description: "Đã tải bản mới nhất. Hãy xem lại rồi thử lại.", tone: "error" }
          : { title: "Chưa làm được", description: messageOf(error), tone: "error" });
      }
    },
    /** Lỗi được ném ra. FOCUS_RUNNING: phiên đang có đã được đưa lên màn hình. */
    async start({ mode, minutes }: Choice, link: string): Promise<FocusDTO> {
      allowSound();
      const body = { mode, ...(mode === "countdown" ? { targetMin: minutes } : {}), ...linkBody(link) };
      try {
        const session = await api<FocusDTO>("POST", "/focus/sessions", body, { idempotencyKey: saveKey.keyFor(body) });
        saveKey.saved();
        await show(session);
        return session;
      } catch (error) {
        if (isCode(error, "FOCUS_RUNNING")) await cache.invalidateQueries({ queryKey: CURRENT });
        throw error;
      }
    },
    async remove(session: FocusDTO, opts: { version: number; idempotencyKey: string }) {
      await api("DELETE", `/focus/sessions/${session.id}`, undefined, opts);
      cache.setQueriesData<FocusList>({ queryKey: LISTS }, (list) => list && { ...list, sessions: list.sessions.filter(({ id }) => id !== session.id) });
      void refresh();
    },
    /** Bản mới nhất của một phiên đã xong. */
    async reload(session: FocusDTO, timezone: string): Promise<FocusDTO> {
      const { date } = localParts(session.startedAt, timezone);
      const { sessions } = await api<FocusList>("GET", `/focus/sessions?from=${date}&to=${date}`);
      void refresh();
      const found = sessions.find(({ id }) => id === session.id);
      if (!found) throw new ApiError("NOT_FOUND", 404);
      return found;
    },
  };
}

/** "Học ngay": bắt đầu với kiểu đồng hồ dùng lần trước rồi mở trang Timer. Đang có phiên khác thì trang đó hiện nó, và mời kết thúc. */
export function useStudyNow() {
  const { start } = useFocusWrites(), router = useRouter();
  const [starting, setStarting] = useState(false);
  return {
    starting,
    async study(link: string) {
      if (starting) return;
      setStarting(true);
      try {
        await start(lastChoice(), link);
        router.push("/focus");
      } catch (error) {
        if (isCode(error, "FOCUS_RUNNING")) router.push(`/focus?for=${link}`);
        else toast({ title: "Chưa bắt đầu được", description: messageOf(error), tone: "error" });
      }
      setStarting(false);
    },
  };
}
