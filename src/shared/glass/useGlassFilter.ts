"use client";

import { useEffect, useId, useLayoutEffect, useState, type RefObject } from "react";
import { mountFilter, supportsSvgBackdrop, type GlassOptics } from "./liquidGlass";

const MARGIN = 200; // px, how far outside the viewport, or a scroller, a body already has its filter

/** Bends the page behind `optic` while the body is on or near the screen. Null optics: size not known yet. */
export function useGlassFilter(optic: RefObject<HTMLElement | null>, optics: GlassOptics | null): void {
  const id = `glass-${useId().replace(/[^\w-]/g, "")}`;
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!supportsSvgBackdrop) document.documentElement.classList.add("glass-frost-only");
  }, []);

  // Before the first paint, so that a dialog or a menu never shows a frame of plain frost. A popup counts as near
  // wherever it is: Radix parks it above the screen until it is placed. The observer takes over after this.
  useLayoutEffect(() => {
    if (!supportsSvgBackdrop) return;
    const el = optic.current!, { top, bottom } = el.getBoundingClientRect();
    setNear((top < innerHeight + MARGIN && bottom > -MARGIN) || el.closest("[data-radix-popper-content-wrapper]") !== null);
  }, [optic]);

  useEffect(() => {
    if (!supportsSvgBackdrop) return;
    const observer = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting),
      { rootMargin: `${MARGIN}px`, scrollMargin: `${MARGIN}px` } as IntersectionObserverInit);
    observer.observe(optic.current!);
    return () => observer.disconnect();
  }, [optic]);

  const key = JSON.stringify(optics); // equal optics keep the filter, whatever object they arrive in
  useLayoutEffect(() => {
    const el = optic.current;
    if (!near || !optics || !el) return;
    const unmount = mountFilter(id, optics);
    // A custom property, not an inline backdrop-filter, so the reduced-transparency rule still wins.
    el.style.setProperty("--glass-filter", `url(#${id})`);
    return () => {
      unmount();
      el.style.removeProperty("--glass-filter");
    };
  }, [optic, id, near, key]);
}
