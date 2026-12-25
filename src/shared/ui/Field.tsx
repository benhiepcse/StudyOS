"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { FieldFrame, Trough, type FieldTexts } from "./Trough";
import { cn, joinIds } from "./utils";

export interface FieldProps extends FieldTexts, Omit<ComponentPropsWithRef<"input">, "children"> {
  /** A small control at the end of the field, inside its outline, such as the eye of a password. */
  trailing?: ReactNode;
}

/** A labelled text input. `className` goes to the whole field. A caller's own `aria-describedby` and `aria-invalid` count too. */
export function Field({ label, hint, error, id, className, disabled, trailing, "aria-describedby": describedBy, "aria-invalid": invalid, ...rest }: FieldProps) {
  const own = useId();
  const inputId = id ?? own;
  return (
    <FieldFrame {...{ id: inputId, label, hint, error, className }}>
      <Trough data-invalid={error || (invalid && invalid !== "false") ? "" : undefined}>
        {/* 16 px on touch screens: iOS zooms the page into anything smaller. */}
        <input {...rest} id={inputId} disabled={disabled} aria-invalid={error ? true : invalid}
          aria-describedby={joinIds(describedBy, (error || hint) && `${inputId}-help`)}
          className={cn("h-full w-full min-w-0 rounded-full bg-transparent px-4 text-sm outline-none placeholder:text-(--text-2) placeholder:opacity-100 pointer-coarse:text-base",
            trailing && "pr-1", disabled && "cursor-not-allowed opacity-40")} />
        {trailing}
      </Trough>
    </FieldFrame>
  );
}
