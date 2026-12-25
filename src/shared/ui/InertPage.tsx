"use client";

import { useLayoutEffect, useRef } from "react";

/** Inside an open menu or listbox: nothing else on the page can be focused or pressed. Radix hides the page from screen
    readers but leaves its controls focusable; `inert` closes that gap. Messages (role=region) stay reachable, and the <svg>
    with the glass filters is left alone. */
export function InertPage() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!ref.current!.isConnected) return; // Radix renders the rows of a closed select outside the document
    const page = [...document.body.children].filter((el) =>
      !el.contains(ref.current) && !el.hasAttribute("inert") && !el.matches("[role=region], svg, script, style"));
    page.forEach((el) => el.setAttribute("inert", ""));
    return () => page.forEach((el) => el.removeAttribute("inert"));
  }, []);
  return <span ref={ref} hidden />;
}
