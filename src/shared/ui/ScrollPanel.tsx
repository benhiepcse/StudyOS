"use client";

import type { ReactNode, Ref } from "react";
import type { Material } from "../glass/materials";
import { Card } from "./Card";
import { cn } from "./utils";

export interface ScrollPanelProps {
  /** What the list is: its accessible name. */
  label: string;
  /** dense for a calendar or a table with a lot of text. */
  material?: Extract<Material, "frosted" | "dense">;
  /** Stays above the rows while they scroll, such as filters. */
  top?: ReactNode;
  /** The page has buttons in its header, which on a phone take a row above the panel. */
  below?: "actions";
  /** The part that scrolls. */
  ref?: Ref<HTMLDivElement>;
  /** Set the height here when there is more on the page than the header and this panel. */
  className?: string;
  children: ReactNode;
}

/** For long lists: a glass panel that fills the screen under the header, with the rows scrolling inside it. The glass keeps
    its size however long the list gets, so its bend is drawn once. */
export function ScrollPanel({ label, material = "frosted", top, below, ref, className, children }: ScrollPanelProps) {
  return (
    <Card material={material} className={cn("flex h-[calc(100dvh-var(--shell-top)-var(--shell-bottom))] min-h-72 flex-col overflow-clip p-0",
      below && "max-md:h-[calc(100dvh-var(--shell-top)-var(--shell-bottom)-60px)]", className)}>
      {top && <div className="shrink-0 px-5 pt-4 pb-3">{top}</div>}
      {/* Focusable, so that the arrow keys can scroll it. It ends just above the rim, which would run through a line of text. */}
      <div ref={ref} role="region" aria-label={label} tabIndex={0} className="mb-0.5 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-[inherit] px-5 py-4 -outline-offset-4">
        {children}
      </div>
    </Card>
  );
}
