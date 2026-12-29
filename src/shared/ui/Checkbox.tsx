"use client";

import * as C from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";
import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./utils";
import "./controls.css";

export interface CheckboxProps extends Omit<ComponentPropsWithRef<typeof C.Root>, "children"> {
  label: ReactNode;
}

/** `checked` may be true, false or "indeterminate". A flat tile: at 18 px glass shows no bend. */
export function Checkbox({ label, id, disabled, className, ...rest }: CheckboxProps) {
  const own = useId();
  const boxId = id ?? own;
  return (
    <div className={cn("flex min-h-7 items-center pointer-coarse:min-h-11", disabled && "opacity-40", className)}>
      <C.Root {...rest} id={boxId} disabled={disabled}
        className="press-area [--row:28px] group control-edge size-[18px] shrink-0 recess rounded-[6px] bg-(--flat-chip) text-primary-foreground not-data-[state=unchecked]:bg-primary not-data-[state=unchecked]:shadow-none! not-data-[state=unchecked]:after:hidden">
        <C.Indicator className="grid size-full place-items-center">
          <Check aria-hidden strokeWidth={3} className="size-3.5 group-data-[state=indeterminate]:hidden" />
          <Minus aria-hidden strokeWidth={3} className="hidden size-3.5 group-data-[state=indeterminate]:block" />
        </C.Indicator>
      </C.Root>
      {/* The padding belongs to the label, so the gap can be pressed too. */}
      <label htmlFor={boxId} className="min-w-0 flex-1 self-stretch py-1 pl-2.5 text-sm pointer-coarse:py-3">{label}</label>
    </div>
  );
}
