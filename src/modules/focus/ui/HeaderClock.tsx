"use client";

import { Pause, Timer } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { type Clock, clockMinutes, clockText, type News, newsBetween } from "../clock";
import { allowSound, ring } from "../device";
import type { FocusDTO } from "../domain";
import { useFocusClock } from "../queries";

const TEXTS: Record<News, { title: string; description?: string }> = {
  five_left: { title: "Còn 5 phút." },
  target: { title: "Hết giờ học", description: "Đồng hồ đã dừng. Mở trang Học để ghi lại." },
  break: { title: "Hết một vòng học", description: "Giờ nghỉ đã bắt đầu." },
  break_over: { title: "Hết giờ nghỉ", description: "Bấm tiếp tục khi bạn sẵn sàng học." },
  idle: { title: "Bạn còn học không?", description: "Đồng hồ đã chạy 4 giờ liền nên tự dừng." },
};
/** After this much time the end is no news to the ear: the computer was asleep. */
const LATE_MS = 90_000;

/** The small running time in the bar of every page. It also puts the minutes in the title of the tab, rings at the end, and
    tells screen readers the start, five minutes left and the end. */
export function HeaderClock() {
  const { query, session, clock } = useFocusClock(), router = useRouter(), path = usePathname();
  const [said, setSaid] = useState("");
  const last = useRef<{ session: FocusDTO; clock: Clock } | null>(null), known = useRef(false), seen = useRef(0);

  useEffect(() => {
    const gap = Date.now() - seen.current;
    seen.current = Date.now();
    if (!query.data) return;
    const before = last.current, first = !known.current;
    known.current = true;
    last.current = session && clock && { session, clock };
    if (!session || !clock) return void setSaid("");
    if (before?.session.id !== session.id) {
      if (!first && clock.state === "running") setSaid(clock.leftMs === null ? "Bắt đầu học, bấm giờ." : `Bắt đầu học, còn ${clockMinutes(clock)} phút.`);
      return;
    }
    const news = newsBetween(before.clock, clock);
    if (!news) return;
    const { title, description } = TEXTS[news], here = path === "/focus";
    if (news !== "five_left") {
      if (gap < LATE_MS) ring(`${session.id} ${session.version} ${clock.round} ${news}`);
      // A toast is read out by itself; the page of the clock shows what to do next.
      if (!here) return toast({ title, description, action: { label: "Mở trang Học", onClick: () => router.push("/focus") } });
    }
    setSaid(title);
  });

  // The page can be opened again while the clock runs: the first press anywhere lets it ring.
  const running = session !== null;
  useEffect(() => {
    if (!running) return;
    addEventListener("pointerdown", allowSound, { once: true });
    addEventListener("keydown", allowSound, { once: true });
    return () => { removeEventListener("pointerdown", allowSound); removeEventListener("keydown", allowSound); };
  }, [running]);

  const minutes = clock && clockMinutes(clock), paused = clock?.state !== "running";
  const front = clock && (paused ? "Đang dừng" : clock.phase === "break" ? `Nghỉ ${minutes} phút` : `${minutes} phút`);
  useTabTitle(front);

  return (
    <>
      <span role="status" className="sr-only">{said}</span>
      {clock && (
        <Link href="/focus"
          className={cn("focus-clock flat-button glass--press flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold tabular-nums max-md:text-[13px] pointer-coarse:h-11",
            clock.phase === "break" || paused ? "bg-(--flat-chip)" : "bg-(--primary-tint) text-(--glass-accent-ink)")}>
          {/* Read by the minute; the seconds are for the eye. */}
          <span className="sr-only">{`Đồng hồ học: ${paused ? "đang dừng" : clock.phase === "break" ? "đang nghỉ" : "đang học"}, ${clock.leftMs === null ? "đã học" : "còn"} ${minutes} phút`}</span>
          {paused ? <Pause aria-hidden className="size-4 max-md:size-3.5" /> : <Timer aria-hidden className="size-4 max-xl:hidden" />}
          <span aria-hidden>{clockText(clock)}</span>
        </Link>
      )}
    </>
  );
}

/** Puts `front` before the title of the page. Next.js writes a new title when the page changes, so the title is watched. */
function useTabTitle(front: string | null) {
  useEffect(() => {
    if (!front) return;
    const start = `${front} · `;
    const put = () => { if (!document.title.startsWith(start)) document.title = start + document.title; };
    put();
    const observer = new MutationObserver(put);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title.startsWith(start)) document.title = document.title.slice(start.length);
    };
  }, [front]);
}
