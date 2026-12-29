"use client";

import { ChartLine } from "lucide-react";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { useClock } from "@/modules/hubs/ui/useClock";
import { dayLabel, localParts, showDate } from "@/shared/time/local";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Segmented } from "@/shared/ui/Segmented";
import { cn } from "@/shared/ui/utils";
import { burndownGap, dayLabels, hasPoints, linePath, seriesOf, ticksFor, xOf, type Measure } from "../chart";
import type { BurndownDayDTO, SprintDTO } from "../domain";
import { Part } from "./Part";

const MEASURES = [{ value: "tasks" as const, label: "Task" }, { value: "points" as const, label: "Điểm" }];
const UNIT: Record<Measure, string> = { tasks: "task", points: "điểm" };
const number = (value: number) => value.toLocaleString("vi", { maximumFractionDigits: 1 });
const short = (date: string) => showDate(date).slice(0, 5);

/** What is left of a sprint at the end of each of its days, beside an even pace. */
export function Burndown({ sprint, days }: { sprint: SprintDTO; days: BurndownDayDTO[] | null }) {
  const { now, timezone } = useClock(), today = localParts(now, timezone).date;
  const [wanted, setWanted] = useState<Measure>("tasks");
  const gap = burndownGap(sprint, days, today), pointed = days !== null && hasPoints(days), measure = pointed ? wanted : "tasks";
  return (
    <Part guide="hub-pace" title="Việc còn lại theo ngày" side={!gap && pointed && <Segmented label="Đo bằng" options={MEASURES} value={measure} onValueChange={setWanted} className="w-36" />}>
      {gap ? <EmptyState icon={<ChartLine />} title="Chưa có biểu đồ" description={gap} /> : <Chart sprint={sprint} days={days!} measure={measure} today={today} />}
    </Part>
  );
}

function Chart({ sprint, days, measure, today }: { sprint: SprintDTO; days: BurndownDayDTO[]; measure: Measure; today: string }) {
  const { left, ideal } = seriesOf(days, measure), unit = UNIT[measure], count = days.length;
  const known = days.map((_, i) => i).filter((i) => left[i] !== null), last = known.at(-1);
  const ticks = ticksFor(Math.max(...left.map((n) => n ?? 0), ...ideal.map((n) => n ?? 0))), top = ticks.at(-1)!;
  const end = days.findIndex(({ date }) => date === sprint.endOn), labels = dayLabels(days.map(({ date }) => date), sprint.endOn);
  /** The day that is looked at. The pointer and the keyboard move the same one. */
  const [at, setAt] = useState<number | null>(null), shown = at === null ? null : Math.min(at, count - 1);
  const y = (value: number) => 100 - (value / top) * 100;

  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.round(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * (count - 1)));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const from = shown ?? last ?? 0, to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, Home: 0, End: count - 1 }[e.key];
    if (e.key === "Escape") return setAt(null);
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(Math.max(to, 0), count - 1));
  };
  const facts = (i: number): string[] => {
    const { actual, date } = days[i]!;
    return [
      left[i] === null ? (date > today ? "Ngày chưa tới" : "Chưa có số") : `Còn ${number(left[i]!)} ${unit}`,
      ...(ideal[i] === null ? [] : [`Đều tay: ${number(ideal[i]!)}`]),
      ...(actual?.added ? [`Thêm ${actual.added} task`] : []),
      ...(actual?.removed ? [`Rút ${actual.removed} task`] : []),
      ...(measure === "points" && actual?.unpointed ? [`${actual.unpointed} task chưa có điểm`] : []),
      ...(date > sprint.endOn ? ["Sau ngày cuối"] : []),
    ];
  };
  const focus = shown ?? last ?? 0, latest = last === undefined ? null : days[last]!.actual;
  return (
    <>
      {last !== undefined && (
        <p className="mb-3 text-sm">
          <b className="font-semibold">{sprint.state === "completed" ? "Khi kết thúc còn" : "Còn"} {number(left[last]!)}</b> trong {number(measure === "tasks" ? latest!.total : latest!.points!.total)} {unit}.
          {ideal[last] !== null && sprint.state === "active" && ` Nếu làm đều tay thì giờ này còn ${number(ideal[last]!)}.`}
        </p>
      )}
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-(--text-2)">
        <li className="flex items-center gap-2"><svg aria-hidden width="20" height="4"><path d="M1 2H19" stroke="var(--chart-1)" strokeWidth="2" strokeLinecap="round" /></svg>Còn lại</li>
        <li className="flex items-center gap-2"><svg aria-hidden width="20" height="4"><path d="M0 2H20" stroke="var(--text-2)" strokeWidth="1.5" strokeDasharray="5 4" /></svg>Nếu làm đều tay</li>
        {days.some(({ actual }) => actual?.added || actual?.removed) && <li><span aria-hidden className="font-semibold">+1</span><span className="sr-only">Số trên đường</span>: task thêm hoặc rút giữa chừng</li>}
      </ul>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-(--text-2) tabular-nums">
        <div aria-hidden className="relative h-52 min-w-5">
          <span className="invisible">{ticks.at(-1)}</span>
          {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>{tick}</span>)}
        </div>
        <div className="mx-3">
          <div role="slider" tabIndex={0} aria-label={`Số ${unit} còn lại, xem từng ngày`} aria-valuemin={1} aria-valuemax={count} aria-valuenow={focus + 1} aria-valuetext={`${dayLabel(days[focus]!.date, today)}: ${facts(focus).join(", ")}`}
            onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setAt(focus); }} onBlur={() => setAt(null)} onKeyDown={onKeyDown} onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }}
            className="relative h-52 cursor-crosshair touch-pan-y">
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-y-0 -left-3 h-full w-[calc(100%+24px)] overflow-visible">
              {ticks.map((tick) => <path key={tick} d={`M0 ${y(tick)}H100`} stroke={tick ? "var(--grid-line)" : "var(--control-edge)"} vectorEffect="non-scaling-stroke" />)}
            </svg>
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              {end >= 0 && <path data-end d={`M${xOf(end, count)} 0V100`} stroke="var(--control-edge)" vectorEffect="non-scaling-stroke" />}
              {shown !== null && <path d={`M${xOf(shown, count)} 0V100`} stroke="var(--glass-accent-ink)" vectorEffect="non-scaling-stroke" />}
              <path data-line="ideal" d={linePath(ideal, top)} fill="none" stroke="var(--text-2)" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
              <path data-line="left" d={linePath(left, top)} fill="none" stroke="var(--chart-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {/* A line of no length with round ends is a circle, also in a drawing that is stretched. */}
              {[last, shown].map((i, which) => i !== undefined && i !== null && left[i] !== null && [["var(--surface)", 10], ["var(--chart-1)", 6]].map(([color, size]) =>
                <path key={`${which} ${size}`} d={`M${xOf(i, count)} ${y(left[i]!)}h0`} stroke={color as string} strokeWidth={size} strokeLinecap="round" vectorEffect="non-scaling-stroke" />))}
            </svg>
            {days.map(({ date, actual }, i) => left[i] !== null && (actual!.added > 0 || actual!.removed > 0) && (
              <span key={date} aria-hidden className="absolute -translate-x-1/2 -translate-y-[calc(100%+6px)] font-semibold whitespace-nowrap" style={{ left: `${xOf(i, count)}%`, top: `${y(left[i]!)}%` }}>{[actual!.added && `+${actual!.added}`, actual!.removed && `−${actual!.removed}`].filter(Boolean).join(" ")}</span>
            ))}
            {shown !== null && (
              <div aria-hidden data-tip className="pointer-events-none absolute top-0 z-10 grid w-max max-w-[calc(50%-4px)] gap-0.5 rounded-xl border border-(--separator) bg-(--surface) px-3 py-2 text-foreground shadow-(--glass-shadow)"
                style={xOf(shown, count) < 50 ? { left: `calc(${xOf(shown, count)}% + 10px)` } : { right: `calc(${100 - xOf(shown, count)}% + 10px)` }}>
                <span className="font-semibold">{dayLabel(days[shown]!.date, today)}</span>
                {facts(shown).map((fact) => <span key={fact}>{fact}</span>)}
              </div>
            )}
          </div>
          <div aria-hidden className="relative mt-1.5 h-9">
            {labels.map((i) => <span key={i} className={cn("absolute -translate-x-1/2 text-center whitespace-nowrap", i === end && "font-semibold text-foreground")} style={{ left: `${xOf(i, count)}%` }}>{short(days[i]!.date)}{i === end && <span className={cn("block", end === count - 1 && "-translate-x-2.5")}>Ngày cuối</span>}</span>)}
          </div>
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>Số {unit} còn lại lúc hết mỗi ngày của {sprint.name}</caption>
          <thead><tr><th scope="col">Ngày</th><th scope="col">Còn lại</th><th scope="col">Nếu làm đều tay</th><th scope="col">Task thêm</th><th scope="col">Task rút</th></tr></thead>
          <tbody>{days.map(({ date, actual }, i) => <tr key={date}><th scope="row">{showDate(date)}</th><td>{left[i] === null ? "Chưa có" : number(left[i]!)}</td><td>{ideal[i] === null ? "Chưa có" : number(ideal[i]!)}</td><td>{actual?.added ?? "Chưa có"}</td><td>{actual?.removed ?? "Chưa có"}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}
