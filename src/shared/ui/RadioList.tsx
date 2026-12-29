"use client";

import * as R from "@radix-ui/react-radio-group";
import { useId } from "react";
import "./controls.css";

export interface RadioListProps<V extends string> {
  /** The accessible name of the group. */
  label: string;
  /** `hint` is a second line under the label. */
  options: { value: V; label: string; hint?: string }[];
  value: V;
  onValueChange: (value: V) => void;
}

/** One of a few choices that need a line of text each. For short ones use Segmented. Flat: at 18 px glass shows no bend. */
export function RadioList<V extends string>({ label, options, value, onValueChange }: RadioListProps<V>) {
  const id = useId();
  return (
    <R.Root aria-label={label} value={value} onValueChange={(v) => onValueChange(v as V)} className="grid">
      {options.map((o) => (
        <div key={o.value} className="flex min-h-11 items-center">
          <R.Item value={o.value} id={`${id}-${o.value}`} aria-describedby={o.hint && `${id}-${o.value}-hint`}
            className="control-edge grid size-[18px] shrink-0 place-items-center rounded-full bg-(--flat-chip) data-[state=checked]:bg-primary data-[state=checked]:after:hidden">
            <R.Indicator className="size-2 rounded-full bg-primary-foreground" />
          </R.Item>
          {/* The label lies under the circle too, so the whole row can be pressed, however many lines it has. */}
          <label htmlFor={`${id}-${o.value}`} className="min-w-0 flex-1 self-stretch py-2 -ml-[18px] pl-[30px] text-sm">
            <span className="block font-medium">{o.label}</span>
            {o.hint && <span id={`${id}-${o.value}-hint`} className="block text-[0.8125rem] text-(--text-2)">{o.hint}</span>}
          </label>
        </div>
      ))}
    </R.Root>
  );
}
