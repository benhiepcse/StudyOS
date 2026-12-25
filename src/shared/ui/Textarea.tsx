"use client";

import { useId, type ComponentPropsWithRef } from "react";
import { FieldFrame, Trough, type FieldTexts } from "./Trough";
import { cn, joinIds } from "./utils";

export interface TextareaProps extends FieldTexts, Omit<ComponentPropsWithRef<"textarea">, "children"> {}

/** A labelled text of several lines, which grows with the text. `className` goes to the whole field. */
export function Textarea({ label, hint, error, id, className, disabled, rows = 3, "aria-describedby": describedBy, ...rest }: TextareaProps) {
  const own = useId();
  const inputId = id ?? own;
  return (
    <FieldFrame {...{ id: inputId, label, hint, error, className }}>
      <Trough radius={16} data-invalid={error ? "" : undefined} className="h-auto pointer-coarse:h-auto">
        <textarea {...rest} id={inputId} rows={rows} disabled={disabled} aria-invalid={error ? true : undefined}
          aria-describedby={joinIds(describedBy, (error || hint) && `${inputId}-help`)}
          className={cn("field-sizing-content max-h-72 min-h-20 w-full min-w-0 resize-none rounded-[inherit] bg-transparent px-4 py-2.5 text-sm leading-5 outline-none placeholder:text-(--text-2) placeholder:opacity-100 pointer-coarse:text-base pointer-coarse:leading-6",
            disabled && "cursor-not-allowed opacity-40")} />
      </Trough>
    </FieldFrame>
  );
}
