"use client";

import * as R from "@radix-ui/react-radio-group";
import { Check } from "lucide-react";
import { useId } from "react";
import { COLORS } from "../colors";
import type { SubjectColor } from "../schema";

/** The first colour that no subject has yet, or else the first one. */
export const freeColor = (used: SubjectColor[]) => (COLORS.find(([color]) => !used.includes(color)) ?? COLORS[0]!)[0];

export function ColorPicker({ value, onValueChange }: { value: SubjectColor; onValueChange: (color: SubjectColor) => void }) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-1.5 text-[0.8125rem] font-semibold">Màu: <span className="font-normal">{COLORS.find(([color]) => color === value)![1]}</span></p>
      <R.Root aria-labelledby={id} value={value} onValueChange={(color) => onValueChange(color as SubjectColor)} className="grid grid-cols-6 justify-items-center gap-y-1">
        {COLORS.map(([color, name]) => (
          <R.Item key={color} value={color} aria-label={name} className="grid size-11 place-items-center rounded-full">
            <span className="grid size-8 place-items-center rounded-full text-(--on-module) forced-color-adjust-none" style={{ background: `var(--mod-${color})` }}>
              <R.Indicator><Check aria-hidden strokeWidth={3} className="size-4" /></R.Indicator>
            </span>
          </R.Item>
        ))}
      </R.Root>
    </div>
  );
}
