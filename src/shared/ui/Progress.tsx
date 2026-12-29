import { useId } from "react";
import { cn } from "./utils";
import "./controls.css";

export interface ProgressProps {
  label: string;
  /** 0 to `max`. Leave it out while the amount is not known. */
  value?: number;
  max?: number;
  /** Shown on the right, such as "3/8 bài". The percentage when left out. */
  valueText?: string;
  /** The colour of the bar, such as that of a subject. */
  color?: string;
  className?: string;
}

export function Progress({ label, value, max = 100, valueText, color, className }: ProgressProps) {
  const id = useId();
  const share = value === undefined || max <= 0 ? 0 : Math.min(Math.max(value / max, 0), 1) * 100;
  const text = value === undefined ? valueText : valueText ?? `${Math.round(share)}%`;
  return (
    <div className={cn("grid gap-1.5 text-[0.8125rem]", className)}>
      <div className="flex justify-between gap-3">
        <span id={id} className="min-w-0 truncate font-medium">{label}</span>
        {text && <span className="shrink-0 text-(--text-2) tabular-nums">{text}</span>}
      </div>
      <div role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={max}
        aria-valuenow={value === undefined ? undefined : Math.min(Math.max(value, 0), max)} aria-valuetext={text}
        className="recess h-2 overflow-hidden rounded-full bg-(--flat-trough)">
        <div className={cn("bar h-full rounded-full bg-primary", value === undefined && "progress__sweep")}
          style={value === undefined ? undefined : { width: `${share}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}
