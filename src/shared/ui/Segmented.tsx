"use client";

import * as R from "@radix-ui/react-radio-group";
import Link from "next/link";
import { useEffect, useRef, useState, use, type CSSProperties, type ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { cn } from "./utils";
import "./controls.css";

export interface SegmentedProps<V extends string> {
  /** The accessible name of the group. */
  label: string;
  options: { value: V; label: ReactNode; disabled?: boolean }[];
  value: V;
  onValueChange: (value: V) => void;
  className?: string;
}

/** How one choice on the track looks. The caller adds what the chosen one looks like. */
const SEGMENT = "relative flex min-w-0 items-center justify-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap text-foreground select-none [&_svg]:size-4 [&_svg]:shrink-0";

/** The track and the lens that travels to the choice at `index` of `count`. */
function Track({ index, count, className, children, ...rest }: { index: number; count: number; className?: string; children: ReactNode }) {
  const onPage = use(GlassScope) === "page";
  const [last, setLast] = useState({ index, toward: "right" });
  if (last.index !== index) setLast({ index, toward: index > last.index ? "right" : "left" });

  const share = 100 / count;
  const lens = {
    left: `${index * share}%`, right: `${100 - (index + 1) * share}%`,
    // A chip's fill, so the choice shows on a calm track. Capped, or its label loses contrast at the tinted end.
    "--fill": "var(--flat-chip)", "--fill-scale": "min(var(--glass-amount, 1), 1.2)",
  } as CSSProperties;
  const content = (
    <span className="relative isolate grid h-full w-full auto-cols-fr grid-flow-col">
      {index >= 0 && (
        <Glass as="span" material="interactive" interactive={false} radius={999} data-toward={last.toward} style={lens}
          className="segmented__lens pointer-events-none absolute inset-y-0" />
      )}
      {children}
    </span>
  );
  const track = cn("h-9 w-full rounded-full p-[3px] pointer-coarse:h-[50px]", className);
  return onPage
    ? <Glass material="frosted" radius={999} className={track} {...rest}>{content}</Glass>
    : <div className={cn("recess bg-(--flat-trough)", track)} {...rest}>{content}</div>;
}

/** Two to five short choices of which one is on. The selected one is a lens that travels. */
export function Segmented<V extends string>({ label, options, value, onValueChange, className }: SegmentedProps<V>) {
  return (
    <R.Root asChild value={value} onValueChange={(v) => onValueChange(v as V)} orientation="horizontal" aria-label={label}>
      <Track index={options.findIndex((o) => o.value === value)} count={options.length} className={className}>
        {options.map((o) => (
          <R.Item key={o.value} value={o.value} disabled={o.disabled}
            className={cn(SEGMENT, "disabled:cursor-not-allowed disabled:opacity-40 data-[state=checked]:font-semibold")}>
            {o.label}
          </R.Item>
        ))}
      </Track>
    </R.Root>
  );
}

/** The parts of one page, each with its own address, so that Back, a reload and a link from elsewhere open the right one. */
export function Tabs({ label, tabs, current, className }: { label: string; tabs: { href: string; label: ReactNode }[]; current: string; className?: string }) {
  return (
    <nav aria-label={label} className={className}>
      <Track index={tabs.findIndex(({ href }) => href === current)} count={tabs.length}>
        {tabs.map((tab) => (
          <Link key={tab.href} href={tab.href} scroll={false} aria-current={tab.href === current ? "page" : undefined}
            className={cn(SEGMENT, "aria-[current=page]:font-semibold")}>{tab.label}</Link>
        ))}
      </Track>
    </nav>
  );
}

/** A track that is as wide as its choices and scrolls sideways when they do not fit: for more or longer choices than Segmented
    and Tabs have room for. The chosen one is a flat chip, as a lens cannot leave the track with it. */
function StripTrack({ chosen, className, children }: { chosen: string; className?: string; children: ReactNode }) {
  const onPage = use(GlassScope) === "page", row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = row.current!, el = box.querySelector<HTMLElement>("[aria-current=page], [data-state=checked]");
    if (el) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
  }, [chosen]);
  const content = <div ref={row} className="relative flex h-full overflow-x-auto overscroll-x-contain rounded-full [scrollbar-width:none]">{children}</div>;
  const track = cn("h-11 w-fit max-w-full rounded-full p-1 pointer-coarse:h-[52px]", className);
  return onPage ? <Glass material="frosted" radius={999} className={track}>{content}</Glass> : <div className={cn("bg-(--flat-trough)", track)}>{content}</div>;
}
const STRIP_ITEM = "flex shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap text-(--text-2) -outline-offset-2 select-none";

/** Like Tabs, for the main parts of a page. */
export function StripTabs({ label, tabs, current, className }: { label: string; tabs: { href: string; label: ReactNode }[]; current: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("min-w-0", className)}>
      <StripTrack chosen={current}>
        {tabs.map((tab) => (
          <Link key={tab.href} href={tab.href} scroll={false} aria-current={tab.href === current ? "page" : undefined}
            className={cn(STRIP_ITEM, "aria-[current=page]:bg-(--flat-chip) aria-[current=page]:text-(--glass-accent-ink)")}>{tab.label}</Link>
        ))}
      </StripTrack>
    </nav>
  );
}

/** Like Segmented. */
export function Strip<V extends string>({ label, options, value, onValueChange, className }: SegmentedProps<V>) {
  return (
    <R.Root value={value} onValueChange={(v) => onValueChange(v as V)} orientation="horizontal" aria-label={label} className={cn("min-w-0", className)}>
      <StripTrack chosen={value}>
        {options.map((o) => (
          <R.Item key={o.value} value={o.value} disabled={o.disabled}
            className={cn(STRIP_ITEM, "max-md:px-2.5 max-md:text-[13px] disabled:cursor-not-allowed disabled:opacity-40 data-[state=checked]:bg-(--flat-chip) data-[state=checked]:text-(--glass-accent-ink)")}>{o.label}</R.Item>
        ))}
      </StripTrack>
    </R.Root>
  );
}
