"use client";

import * as D from "@radix-ui/react-dialog";
import { useEffect, useRef, type ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { takeEscape } from "./toastStore";
import { useWide } from "./useWide";
import "./overlay.css";

export interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  /** What it is about: its accessible name. The content shows its own title. */
  label: string;
  /** Something else is shown now: the focus goes to the top of the panel again. */
  about: string | null;
  /** Puts the focus back when the panel has closed. */
  onClosed: () => void;
  children: ReactNode;
}

/** Details of one thing at the right edge. The page beside it stays usable; on a phone the panel covers it, and then nothing
    behind it can be reached. */
export function SidePanel({ open, onClose, label, about, onClosed, children }: SidePanelProps) {
  const panel = useRef<HTMLDivElement>(null), covers = !useWide() && open;
  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true });
  }, [open, about]);
  useEffect(() => {
    if (!covers) return;
    const page = document.querySelector(".shell");
    page?.setAttribute("inert", "");
    return () => page?.removeAttribute("inert");
  }, [covers]);
  return (
    <D.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }} modal={false}>
      <D.Portal>
        {covers && <div aria-hidden className="overlay-dim" onClick={onClose} />}
        <D.Content asChild aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()} onKeyDown={takeEscape(onClose)}
          onOpenAutoFocus={(e) => { e.preventDefault(); panel.current?.focus({ preventScroll: true }); }} onCloseAutoFocus={(e) => { e.preventDefault(); onClosed(); }}>
          <Glass ref={panel} tabIndex={-1} material="elevated" radius={28}
            className="side-panel fixed top-[max(12px,env(safe-area-inset-top))] right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-(--z-overlay) flex w-[min(440px,calc(100vw-24px))] flex-col outline-none">
            <D.Title className="sr-only">{label}</D.Title>
            {children}
          </Glass>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
