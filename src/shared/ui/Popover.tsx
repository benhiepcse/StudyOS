"use client";

import * as P from "@radix-ui/react-popover";
import { useId, useState, type ReactElement, type ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { Button } from "./Button";
import { takeEscape } from "./toastStore";
import { cn } from "./utils";
import "./overlay.css";

export interface PopoverProps {
  /** The Button or IconButton that opens it. */
  trigger: ReactElement;
  title: string;
  /** Only read out, when the field that the panel belongs to already shows it. */
  hideTitle?: boolean;
  description?: string;
  /** Shows a button with this text that closes the panel. */
  doneLabel?: string;
  align?: "start" | "center" | "end";
  /** px between the button and the panel. */
  gap?: number;
  /** Only for the width of the panel. */
  className?: string;
  children?: ReactNode;
}

/** A small panel of settings or details next to its button. The page stays usable. */
export function Popover({ trigger, title, hideTitle, description, doneLabel, align = "start", gap = 8, className, children }: PopoverProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      {/* ModalPanel finds the button of a popover by this. */}
      <P.Trigger asChild data-popover-trigger={id}>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content asChild align={align} sideOffset={gap} collisionPadding={8} aria-labelledby={id} onKeyDown={takeEscape(() => setOpen(false))}
          aria-describedby={description ? `${id}-text` : undefined}>
          <Glass material="elevated" radius={20}
            className={cn("overlay z-(--z-overlay) w-[min(300px,calc(100vw-16px))] origin-(--radix-popover-content-transform-origin) outline-none", className)}>
            <div className="max-h-(--radix-popover-content-available-height) overflow-y-auto p-4">
              <h2 id={id} className={hideTitle ? "sr-only" : "text-sm font-semibold"}>{title}</h2>
              {description && <p id={`${id}-text`} className="mt-0.5 text-[0.8125rem] text-(--text-2)">{description}</p>}
              {children && <div className={cn("grid gap-2", !hideTitle && "mt-3")}>{children}</div>}
              {doneLabel && (
                <div className="mt-3 flex justify-end">
                  <GlassScope value="footer"><P.Close asChild><Button>{doneLabel}</Button></P.Close></GlassScope>
                </div>
              )}
            </div>
          </Glass>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
