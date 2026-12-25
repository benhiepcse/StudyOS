"use client";

import * as T from "@radix-ui/react-tooltip";
import type { ReactElement } from "react";
import { Glass } from "../glass/Glass";
import "./overlay.css";

/** A short label above a control, after half a second of hover or at once on keyboard focus. Touch screens do not show it,
    so the control needs an accessible name of its own. */
export function Tooltip({ label, shortcut, children }: { label: string; shortcut?: string; children: ReactElement }) {
  return (
    <T.Provider delayDuration={500}>
      <T.Root>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content asChild side="top" sideOffset={8} collisionPadding={8}>
            <Glass material="elevated" radius={999}
              className="overlay z-(--z-overlay) flex h-[26px] origin-(--radix-tooltip-content-transform-origin) items-center gap-2 px-3 text-xs font-medium whitespace-nowrap">
              {label}
              {shortcut && <kbd className="font-sans text-(--text-2)">{shortcut}</kbd>}
            </Glass>
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
