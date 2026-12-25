"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import "./spheres.css";

/** The top left stays free: the title of a page lies there without glass. x and y are the middle in % of the screen, size in % of its longer side; far spheres are blurred, near ones sharp. */
const SPHERES = [
  { x: 40, y: 40, size: 11, depth: "far", kind: 2 },
  { x: 58, y: 80, size: 8, depth: "far", kind: 1 },
  { x: 50, y: 8, size: 9, depth: "mid", kind: 1 },
  { x: 96, y: 88, size: 22, depth: "mid", kind: 2 },
  { x: 11, y: 92, size: 36, depth: "near", kind: 2 },
  { x: 79, y: 22, size: 34, depth: "near", kind: 1 },
] as const;

/** The backdrop of the whole app: spheres lit from the top-left that stay in place while the page scrolls over them.
    On the screens where people work it is quiet: three pale, blurred spheres at the edges. `vivid` is for signing in.
    It lies behind the content of the page, so nothing between it and <html> may have a background or a stacking context.
    Whether it moves is up to <html data-motion>, see ../ui/motion.ts. */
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
      {SPHERES.map(({ x, y, size, depth, kind }, i) => (
        <span key={i} className={`sphere sphere--${depth} sphere--${kind}`} style={{ "--x": `${x}%`, "--y": `${y}%`, "--size": `${size}vmax`, "--n": i } as CSSProperties} />
      ))}
    </div>
  );
}
