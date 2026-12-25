"use client";

import { use, type ComponentPropsWithRef } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { cn } from "./utils";
import "./controls.css";

export interface IconButtonProps extends Omit<ComponentPropsWithRef<"button">, "aria-label"> {
  /** What the button does: its accessible name. */
  label: string;
  /** For a button that stays on: tints it and tells assistive technology. */
  active?: boolean;
  size?: "md" | "touch";
}

/** A round button with one icon as its child. */
export function IconButton({ label, active, size = "md", disabled, type = "button", className, children, ...rest }: IconButtonProps) {
  const props = { ...rest, type, disabled, "aria-label": label, "aria-pressed": active };
  const classes = cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full [--press:1.06] [&_svg]:size-[18px]",
    size === "touch" ? "size-11 [&_svg]:size-5" : "pointer-coarse:size-11", className);

  if (use(GlassScope) === "inside") {
    return (
      <button {...props} className={cn("glass--press flat-button relative", disabled ? "bg-(--flat-trough)" : "bg-(--flat-chip)",
        active && "bg-primary text-primary-foreground", classes)}>
        <span className={cn("contents", disabled && "[&_svg]:opacity-40")}>{children}</span>
      </button>
    );
  }
  return (
    <Glass {...props} as="button" data-flat={disabled ? "" : undefined} material={active ? "tinted" : "clear"} shape="convex"
      radius={999} interactive className={classes}>
      <span className={cn("contents", disabled && "[&_svg]:opacity-40")}>{children}</span>
    </Glass>
  );
}
