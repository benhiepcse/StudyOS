"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { use, type ComponentPropsWithRef, type CSSProperties, type MouseEvent } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { cn } from "./utils";
import "./controls.css";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  /** One primary per group. Danger is a red tint; in the footer of an overlay, where it confirms, it is solid red. */
  variant?: "primary" | "glass" | "danger";
  /** md is 36 px, and 44 px on a touch screen. touch is always 44 px. */
  size?: "md" | "touch";
  /** Shows a spinner and ignores presses, but keeps the focus and the width of the button. */
  loading?: boolean;
}

/** The size and shape that Button and ButtonLink share. */
const shape = (size: ButtonProps["size"], className?: string) =>
  cn("inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap select-none",
    size === "touch" ? "h-11 px-5 text-[15px]" : "pointer-coarse:h-11", className);
const CONTENT = "inline-flex items-center gap-1.5 [&_svg]:size-4 [&_svg]:shrink-0";

export function Button({ variant = "glass", size = "md", loading = false, disabled, type = "button", className, style,
  children, onClick, ...rest }: ButtonProps) {
  const scope = use(GlassScope);
  const solid = variant === "primary" || (variant === "danger" && scope === "footer");
  const props = {
    ...rest, type, disabled,
    "aria-busy": loading || undefined,
    "aria-disabled": loading || undefined,
    onClick: loading ? (event: MouseEvent) => event.preventDefault() : onClick,
  };
  const classes = shape(size, className);
  const content = (
    <>
      <span className={cn(CONTENT, loading && "opacity-0", disabled && "opacity-40")}>
        {children}
      </span>
      {loading && <LoaderCircle aria-hidden className="absolute size-4 animate-spin motion-reduce:animate-none" />}
    </>
  );

  if (solid || scope === "inside") {
    const fill = disabled ? "bg-(--flat-trough) text-foreground"
      : variant === "primary" ? "bg-primary text-primary-foreground"
      : solid ? "bg-destructive text-destructive-foreground"
      : variant === "danger" ? "bg-(--flat-chip) text-(--glass-danger-ink)"
      : "bg-(--flat-chip) text-foreground";
    return <button {...props} style={style} className={cn("glass--press flat-button relative", fill, classes)}>{content}</button>;
  }
  const danger = variant === "danger";
  return (
    // Disabled it is flat, but the same element, so whatever holds on to the button keeps it.
    <Glass {...props} as="button" data-flat={disabled ? "" : undefined} material={danger ? "tinted" : "clear"} radius={999} interactive className={classes}
      style={danger ? { "--glass-module": "var(--st-overdue)", ...style } as CSSProperties : style}>
      {content}
    </Glass>
  );
}

export interface ButtonLinkProps extends ComponentPropsWithRef<typeof Link> {
  /** As on Button. A link that leads somewhere is never dangerous. */
  variant?: "primary" | "glass";
  size?: ButtonProps["size"];
}

/** A link that looks like a Button, for going to another page. */
export function ButtonLink({ variant = "glass", size = "md", className, children, ...rest }: ButtonLinkProps) {
  const scope = use(GlassScope);
  const classes = shape(size, className);
  const content = <span className={CONTENT}>{children}</span>;
  if (variant === "primary" || scope === "inside") {
    const fill = variant === "primary" ? "bg-primary text-primary-foreground" : "bg-(--flat-chip) text-foreground";
    return <Link {...rest} className={cn("glass--press flat-button relative", fill, classes)}>{content}</Link>;
  }
  return <Glass {...rest} as={Link} material="clear" radius={999} interactive className={classes}>{content}</Glass>;
}
