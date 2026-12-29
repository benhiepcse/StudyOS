"use client";

import { ArrowRight, CalendarDays, MoveHorizontal, Plus, Timer, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { type Piece, showMinutes } from "@/modules/calendar/plan";
import { dayLabel, localParts } from "@/shared/time/local";
import { Segmented } from "@/shared/ui/Segmented";
import { useWide } from "@/shared/ui/useWide";
import { cn } from "@/shared/ui/utils";
import { compareDays, type Entry, type EntryState, type PlanView } from "../view";

const SIDES = [{ value: "before" as const, label: "Trước" }, { value: "after" as const, label: "Sau" }];
const WORDS: Record<Exclude<EntryState, "same" | "fixed">, { before: string; after: string; Icon: LucideIcon; ink: string }> = {
  new: { before: "Mới", after: "Mới", Icon: Plus, ink: "text-(--glass-success-ink)" },
  moved: { before: "Dời đi", after: "Dời tới", Icon: ArrowRight, ink: "text-(--glass-accent-ink)" },
  resized: { before: "Đổi độ dài", after: "Đổi độ dài", Icon: MoveHorizontal, ink: "text-(--glass-accent-ink)" },
  removed: { before: "Bỏ", after: "Bỏ", Icon: X, ink: "text-(--glass-danger-ink)" },
};
type Side = "before" | "after";

/** The days that change, as they are and as they would be with what is ticked: side by side, or one of the two on a phone. */
export function Compare({ view, chosen }: { view: PlanView; chosen: Set<string> }) {
  const wide = useWide(), [side, setSide] = useState<Side>("after"), { today, timezone } = view.viewer;
  const sides: Side[] = wide ? ["before", "after"] : [side];
  return (
    <section aria-labelledby="plan-compare" className="grid min-w-0 gap-3">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 id="plan-compare" className="text-[0.9375rem] font-bold">Trước và sau</h3>
        {!wide && <Segmented label="Xem lịch" options={SIDES} value={side} onValueChange={setSide} className="max-w-44" />}
      </div>
      {compareDays(view, chosen).map((day) => (
        <section key={day.date} aria-label={dayLabel(day.date, today)} className="grid gap-1.5">
          <h4 className="font-semibold">{dayLabel(day.date, today)}</h4>
          <div className="grid gap-2 md:grid-cols-2">
            {sides.map((one) => {
              const pieces = day[one], minutes = one === "before" ? day.beforeMin : day.afterMin;
              return (
                <div key={one} className="recess min-w-0 rounded-2xl bg-(--flat-trough) p-2">
                  <p className="flex flex-wrap justify-between gap-x-2 px-1 pb-1.5 text-[0.8125rem]"><span className="font-semibold">{one === "before" ? "Trước" : "Sau"}</span><span className="text-(--text-2)">{minutes ? showMinutes(minutes) : "Không có phiên"}</span></p>
                  <ul className="grid gap-1 empty:hidden">{pieces.map((piece) => <Row key={piece.block.key} piece={piece} side={one} timezone={timezone} />)}</ul>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}

function Row({ piece: { block, before, after }, side, timezone }: { piece: Piece<Entry>; side: Side; timezone: string }) {
  const { state, title, startAt, endAt, late } = block, mark = state === "same" || state === "fixed" ? null : WORDS[state];
  const Icon = state === "fixed" ? CalendarDays : Timer;
  return (
    <li className={cn("flex min-w-0 gap-2 rounded-xl px-2 py-1.5 text-[0.8125rem]", state !== "fixed" && "bg-(--flat-chip)")}>
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-(--text-2)" />
      <span className="grid min-w-0 flex-1">
        <span className="text-(--text-2) tabular-nums">{before ? "00:00" : localParts(startAt, timezone).time}–{after ? "24:00" : localParts(endAt, timezone).time}</span>
        <span className={cn("wrap-anywhere", state !== "fixed" && "font-semibold", state === "removed" && "line-through")}>{title}</span>
        {mark && <span className="flex items-center gap-1 text-xs font-medium"><mark.Icon aria-hidden className={cn("size-3.5 shrink-0", mark.ink)} />{mark[side]}{late && ", trễ hạn"}</span>}
      </span>
    </li>
  );
}
