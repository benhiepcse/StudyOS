"use client";

import { useEffect, useRef } from "react";
import "./spheres.css";

/** The backdrop of the whole app: a scene of glass bodies lit from the top-left that stays in place while the page scrolls over it.
    `vivid` marks the screens for signing in. It lies behind the content of the page, so nothing between it and <html> may have a
    background or a stacking context. Whether it moves is up to <html data-motion>, see ../ui/motion.ts. */
export function Spheres({ vivid = false }: { vivid?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const onMove = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== "mouse" || document.documentElement.dataset.motion !== "rich" || reduced.matches) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // -1..1 from the middle of the screen.
        box.current?.style.setProperty("--mouse-x", ((2 * clientX) / innerWidth - 1).toFixed(3));
        box.current?.style.setProperty("--mouse-y", ((2 * clientY) / innerHeight - 1).toFixed(3));
      });
    };
    addEventListener("pointermove", onMove, { passive: true });
    return () => { cancelAnimationFrame(frame); removeEventListener("pointermove", onMove); };
  }, []);
  return (
    <div ref={box} className="spheres" data-vivid={vivid || undefined} aria-hidden="true">
      <span className="sphere" />
    </div>
  );
}
