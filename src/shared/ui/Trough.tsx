"use client";

import { use, type ComponentPropsWithRef, type ElementType, type ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { cn } from "./utils";
import "./controls.css";

/** The body of Field and Select: a glass capsule on the page, a flat trough inside other glass. `radius` is for one with several lines. */
export function Trough({ as: Host = "div", radius = 999, className, ...rest }: { as?: ElementType; radius?: number } & ComponentPropsWithRef<"button">) {
  const scope = use(GlassScope);
  const classes = cn("control-edge flex h-9 w-full items-center rounded-full pointer-coarse:h-11", className);
  return scope === "page"
    ? <Glass {...rest} as={Host} material="frosted" radius={radius} className={classes} />
    : <Host {...rest} style={{ borderRadius: radius }} className={cn("recess bg-(--flat-trough)", classes)} />;
}

export interface FieldTexts {
  label: string;
  /** Help under the control. An error takes its place. */
  hint?: string;
  error?: string;
}

/** Label above, control, then the hint or the error. The live region is always there, or an error that appears in it
    would not be announced. */
export function FieldFrame({ id, label, hint, error, className, children }:
  FieldTexts & { id: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} id={`${id}-label`} className="mb-1.5 block w-fit text-[0.8125rem] font-semibold">{label}</label>
      {children}
      <div aria-live="polite">
        {error && <p id={`${id}-help`} className="mt-1.5 text-[0.8125rem] font-medium text-(--glass-danger-ink)">{error}</p>}
      </div>
      {hint && !error && <p id={`${id}-help`} className="mt-1.5 text-[0.8125rem] text-(--text-2)">{hint}</p>}
    </div>
  );
}
