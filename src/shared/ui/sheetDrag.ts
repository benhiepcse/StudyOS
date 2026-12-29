import { useEffect, useRef, type PointerEvent } from "react";

/** How far a sheet may come to rest from its place before letting go closes it. */
const CLOSE_AT = 96;
/** Only the last moment before letting go says how fast the finger was. */
const RECENT = 80;

export interface Sample { at: number; y: number }

/** Where something thrown at `speed` (px/s) comes to rest, from here: it slows down the way scrolling does. */
export const thrown = (speed: number) => (speed / 1000) * (0.998 / (1 - 0.998));

/** Above its place a sheet follows less and less, the further it is pulled. */
export const resisted = (by: number, size: number) => (by * size * 0.55) / (size + 0.55 * Math.abs(by));

/** px/s when the finger let go at `now`; 0 when it had stopped before that. */
export function speedOf(samples: Sample[], now: number): number {
  const recent = samples.filter(({ at }) => now - at <= RECENT), first = recent[0], last = recent.at(-1);
  return first && last && last.at > first.at ? ((last.y - first.y) / (last.at - first.at)) * 1000 : 0;
}

/** One step of a spring that pulls towards 0. `damping` 1 does not overshoot; `response` is in seconds. */
export function springStep(x: number, speed: number, seconds: number, damping: number, response: number): [x: number, speed: number] {
  const pull = (2 * Math.PI) / response, parts = Math.max(1, Math.ceil(seconds * 240)), dt = seconds / parts;
  for (let i = 0; i < parts; i++) {
    speed += (-pull * pull * x - 2 * damping * pull * speed) * dt;
    x += speed * dt;
  }
  return [x, speed];
}

/** The second length of a computed `translate`, in px. Halfway through an animation it reads like "0px calc(40% + 6px)". */
export function lengthOf(translate: string, size: number): number {
  const y = translate.replace(/^\S+\s*/, "");
  return [...y.matchAll(/(-?[\d.]+)(px|%)/g)].reduce((sum, [, n, unit]) => sum + (unit === "%" ? (Number(n) * size) / 100 : Number(n)), 0);
}
const offset = (el: HTMLElement) => lengthOf(getComputedStyle(el).translate, el.offsetHeight);
const put = (el: HTMLElement, y: number) => { el.style.translate = `0 ${y}px`; };

/**
 * Pulls a sheet down by its head. It stays under the finger, can be caught again while it moves, and goes on at the speed of
 * the finger: a short flick closes it, and a long pull that ends upwards does not.
 */
export function useSheetDrag(open: boolean, close: () => void) {
  const hold = useRef<{ id: number; from: number; samples: Sample[] } | null>(null);
  const sheet = useRef<HTMLElement | null>(null), frame = useRef(0);
  useEffect(() => {
    // Opened again while it was still leaving: it is the same element.
    if (open && sheet.current) {
      sheet.current.style.removeProperty("translate");
      delete sheet.current.dataset.grabbed;
    }
    return () => cancelAnimationFrame(frame.current);
  }, [open]);

  function settle(el: HTMLElement, speed: number) {
    let x = offset(el), last = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return put(el, 0);
    const damping = Math.abs(speed) > 200 ? 0.8 : 1; // it only swings when it was thrown
    const step = (now: number) => {
      [x, speed] = springStep(x, speed, Math.min(0.05, Math.max(0, now - last) / 1000), damping, 0.3);
      last = now;
      if (Math.abs(x) < 0.5 && Math.abs(speed) < 20) return put(el, 0);
      put(el, x);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  function release(e: PointerEvent, cancelled = false) {
    const el = sheet.current, held = hold.current;
    if (!el || held?.id !== e.pointerId) return;
    hold.current = null;
    const y = offset(el), speed = cancelled ? 0 : speedOf(held.samples, e.timeStamp);
    if (cancelled || y <= 0 || y + thrown(speed) <= CLOSE_AT) return settle(el, speed);
    // The way out starts here, about as fast as the finger was.
    const left = el.offsetHeight + 16 - y;
    el.style.setProperty("--time-sheet-out", `${Math.min(0.28, Math.max(0.12, (2 * left) / Math.max(speed, 1)))}s`);
    close();
    // Whoever owns the sheet may keep it open, for example to ask about unsaved changes.
    frame.current = requestAnimationFrame(() => { frame.current = requestAnimationFrame(() => { if (el.dataset.state === "open") settle(el, 0); }); });
  }

  return {
    onPointerDown(e: PointerEvent) {
      const el = e.currentTarget.closest<HTMLElement>("[data-modal]");
      if (!el || hold.current || e.button !== 0 || (e.target as Element).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      cancelAnimationFrame(frame.current);
      put(el, offset(el)); // where it is now, also halfway in
      el.dataset.grabbed = "";
      sheet.current = el;
      hold.current = { id: e.pointerId, from: e.clientY - offset(el), samples: [{ at: e.timeStamp, y: e.clientY }] };
    },
    onPointerMove(e: PointerEvent) {
      const held = hold.current, el = sheet.current;
      if (!el || held?.id !== e.pointerId) return;
      held.samples = [...held.samples.filter(({ at }) => e.timeStamp - at <= RECENT), { at: e.timeStamp, y: e.clientY }];
      const by = e.clientY - held.from;
      put(el, by >= 0 ? by : resisted(by, el.offsetHeight));
    },
    onPointerUp: (e: PointerEvent) => release(e),
    onPointerCancel: (e: PointerEvent) => release(e, true),
  };
}
