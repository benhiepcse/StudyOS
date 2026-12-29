"use client";

import * as M from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { InertPage } from "./InertPage";
import { cn } from "./utils";
import "./overlay.css";

const PANEL = "overlay z-(--z-overlay) min-w-[200px] origin-(--radix-dropdown-menu-content-transform-origin) outline-none";
const SCROLL = "max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto p-1.5";
const ROW = "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-sm -outline-offset-2 select-none data-disabled:cursor-not-allowed data-disabled:opacity-40 data-highlighted:bg-(--primary-tint) pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0";

/** A list of commands. `trigger` is the Button or IconButton that opens it, `gap` the px between the two. `onClosed` runs
    once the menu lets go of the focus, and gives it to something else than the trigger by `event.preventDefault()`. */
export function Menu({ trigger, align = "start", gap = 8, onClosed, children }: { trigger: ReactElement; align?: "start" | "end"; gap?: number; onClosed?: (event: Event) => void; children: ReactNode }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content asChild align={align} sideOffset={gap} collisionPadding={8} onCloseAutoFocus={onClosed}>
          <Glass material="elevated" radius={16} className={PANEL}>
            <InertPage />
            <div className={SCROLL}>{children}</div>
          </Glass>
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

interface RowProps { icon?: ReactNode; disabled?: boolean; children: ReactNode }

/** With `href` it is a real link, which opens in a new tab too; `current` marks the page that is open. */
export function MenuItem({ icon, shortcut, danger, disabled, href, current, onSelect, children }:
  RowProps & { shortcut?: string; danger?: boolean; href?: string; current?: boolean; onSelect?: () => void }) {
  const content = (
    <>
      {icon}
      <span className="flex-1">{children}</span>
      {shortcut && <kbd className="font-sans text-xs text-(--text-2) in-data-highlighted:text-foreground">{shortcut}</kbd>}
    </>
  );
  return (
    <M.Item asChild={href !== undefined} disabled={disabled} onSelect={onSelect} aria-current={current ? "page" : undefined}
      className={cn(ROW, danger && "text-(--glass-danger-ink)", current && "bg-(--flat-chip) font-semibold")}>
      {href === undefined ? content : <Link href={href}>{content}</Link>}
    </M.Item>
  );
}

export function MenuCheckboxItem({ checked, onCheckedChange, disabled, children }:
  Omit<RowProps, "icon"> & { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <M.CheckboxItem checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} className={ROW}>
      <span className="flex-1">{children}</span>
      <M.ItemIndicator><Check aria-hidden /></M.ItemIndicator>
    </M.CheckboxItem>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <M.Label className="px-2.5 pt-2 pb-1 text-xs font-semibold text-(--text-2)">{children}</M.Label>;
}

export function MenuSeparator() {
  return <M.Separator className="mx-3 my-1.5 h-px bg-(--separator)" />;
}
