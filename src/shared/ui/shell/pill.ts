import { useLayoutEffect, useRef } from "react";

interface Place { left: number; width: number }

/** Moves the `.nav-pill` inside a row to its new place whenever `key` changes. It starts from where it is on the screen at that
    moment, also halfway through the last move, so that quick presses never make it jump. Positions are within the row. */
export function usePill<T extends HTMLElement>(key: string | undefined) {
  const row = useRef<T>(null), last = useRef<{ from: Place; to: Place; move?: Animation }>(null);
  useLayoutEffect(() => {
    const pill = row.current?.querySelector<HTMLElement>(".nav-pill"), old = last.current;
    if (!pill?.offsetWidth) { last.current = null; return; }
    // The size on the screen without what the press does to the button around it.
    const item = pill.parentElement!, to = { left: item.offsetLeft, width: item.offsetWidth };
    last.current = { from: to, to };
    if (!old || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const done = old.move?.effect?.getComputedTiming().progress ?? 1;
    const from = { left: old.from.left + (old.to.left - old.from.left) * done, width: old.from.width + (old.to.width - old.from.width) * done };
    const style = getComputedStyle(pill);
    const timing = { duration: parseFloat(style.getPropertyValue("--time-travel")) * 1000, easing: style.getPropertyValue("--spring-calm").trim() };
    // Apart from the width, so that the way itself goes on while the browser is busy with the next page.
    const move = pill.animate({ translate: [`${from.left - to.left}px 0`, "0 0"] }, timing);
    pill.animate({ width: [`${from.width}px`, `${to.width}px`] }, timing);
    last.current = { from, to, move };
  }, [key]);
  return row;
}
