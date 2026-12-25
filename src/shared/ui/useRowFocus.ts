"use client";

import { useEffect, type RefObject } from "react";

/** Keeps the keyboard in a list when the row that holds the focus goes away, such as a task that is ticked: the focus moves
    to the same control of the row that takes its place, or to the container. Rows carry `data-row`. The container has to be
    there from the start and needs a tabindex. */
export function useRowFocus(container: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = container.current!;
    const rows = () => [...box.querySelectorAll<HTMLElement>("[data-row]")];
    const controls = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>("a[href], button")];
    let last: { row: HTMLElement; index: number; control: number } | null = null;

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement, all = rows(), row = target.closest<HTMLElement>("[data-row]");
      last = row && { row, index: all.indexOf(row), control: controls(row).indexOf(target) };
    };
    const onFocusOut = (e: FocusEvent) => {
      const to = e.relatedTarget as Element | null;
      if (to && !box.contains(to) && !to.closest("[role=menu]")) last = null; // the menu of a row still belongs to it
    };
    const observer = new MutationObserver(() => {
      if (!last || last.row.isConnected) return;
      const { index, control } = last;
      last = null;
      moveOn(index, control);
    });
    function moveOn(index: number, control: number) {
      const active = document.activeElement;
      // The menu that the row was deleted from is still closing.
      if (active?.closest("[role=menu]")) return void requestAnimationFrame(() => moveOn(index, control));
      if (!box.isConnected || (active && active !== document.body)) return;
      const all = rows(), next = all[Math.min(index, all.length - 1)];
      ((next && controls(next)[control]) ?? box).focus({ preventScroll: true });
    }
    observer.observe(box, { childList: true, subtree: true });
    box.addEventListener("focusin", onFocusIn);
    box.addEventListener("focusout", onFocusOut);
    return () => {
      observer.disconnect();
      box.removeEventListener("focusin", onFocusIn);
      box.removeEventListener("focusout", onFocusOut);
    };
  }, [container]);
}
