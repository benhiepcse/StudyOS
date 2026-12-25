"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import { Field } from "./Field";
import { Popover } from "./Popover";
import type { FieldTexts } from "./Trough";
import { cn } from "./utils";

export interface TypedFieldProps extends FieldTexts {
  value: string;
  /** Gets the value once the text is one, "" when it is empty, and until then the text itself. */
  onValueChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

interface Parts {
  parse: (text: string) => string | null;
  show: (value: string) => string;
  placeholder: string;
  /** Said when the text is no value and the person has left the field. */
  problem: string;
  /** Opens the panel: its name and its icon. */
  open: string;
  icon: ReactElement;
  panelClass?: string;
  panel: ReactNode;
}

/** What DateField and TimeField share: a text that can be typed, and a button for a panel to pick from. */
export function TypedField({ value, onValueChange, parse, show, problem, open, icon, panel, panelClass, error, disabled, ...rest }: TypedFieldProps & Parts) {
  const [typed, setTyped] = useState<string | null>(null); // the text as it was typed, while the field has the focus
  const wrong = value !== "" && parse(show(value)) === null;
  return (
    <Field {...rest} disabled={disabled} inputMode="numeric" autoComplete="off" error={error ?? (wrong && typed === null ? problem : undefined)}
      value={typed ?? show(value)} onBlur={() => setTyped(null)}
      onChange={(e) => {
        const text = e.target.value;
        setTyped(text);
        onValueChange(text.trim() && (parse(text) ?? text));
      }}
      trailing={
        <Popover title={rest.label} hideTitle align="end" className={cn("pointer-coarse:w-[min(340px,calc(100vw-16px))]", panelClass)} trigger={
          <button type="button" aria-label={open} disabled={disabled}
            className="mr-1 grid size-7 shrink-0 place-items-center rounded-full -outline-offset-2 hover:bg-(--flat-chip) disabled:opacity-40 pointer-coarse:mr-0 pointer-coarse:size-11 [&_svg]:size-4">
            {icon}
          </button>
        }>
          {panel}
        </Popover>
      } />
  );
}
