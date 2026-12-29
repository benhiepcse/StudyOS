"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { WEEKDAY_NAMES } from "@/shared/time/local";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Switch } from "@/shared/ui/Switch";
import { cn } from "@/shared/ui/utils";
import { WeekdayPicker } from "@/shared/ui/WeekdayPicker";
import type { StudyPlanSettings } from "../schema";
import { MoreSettings } from "./MoreSettings";
import { minuteChoices } from "./minutes";

const HOURS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360];

/** Which days, how long on each, and behind one button everything else a plan can be told. */
export function DaySettings({ settings, set, problems }: { settings: StudyPlanSettings; set: (settings: StudyPlanSettings) => void; problems: Record<string, string | undefined> }) {
  const { weekStart } = usePerson(), id = useId(), { dailyMin } = settings;
  const days = dailyMin.flatMap((min, day) => (min ? [day] : [])), usual = Math.max(...dailyMin) || 60;
  const [apart, setApart] = useState(() => days.some((day) => dailyMin[day] !== usual)), [more, setMore] = useState(false), shown = more || Boolean(problems.frames);
  const daily = (next: number[]) => set({ ...settings, dailyMin: next }), order = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <WeekdayPicker label="Ngày học trong tuần" weekStart={weekStart} value={days} error={problems.days} onChange={(next) => daily(dailyMin.map((min, day) => (next.includes(day) ? min || usual : 0)))} />
        {!apart && <Select label="Mỗi ngày học" value={String(usual)} options={minuteChoices(HOURS, usual)} onValueChange={(value) => daily(dailyMin.map((min) => (min ? Number(value) : 0)))} />}
      </div>
      <Switch label="Mỗi thứ học một thời lượng khác nhau" checked={apart} onCheckedChange={(on) => { setApart(on); if (!on) daily(dailyMin.map((min) => (min ? usual : 0))); }} />
      {apart && days.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {order.filter((day) => dailyMin[day]).map((day) => (
            <Select key={day} label={WEEKDAY_NAMES[day]!} value={String(dailyMin[day])} options={minuteChoices(HOURS, dailyMin[day]!)} onValueChange={(value) => daily(dailyMin.map((min, i) => (i === day ? Number(value) : min)))} />
          ))}
        </div>
      )}
      <div className="border-t border-(--separator) pt-2">
        <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setMore(!more)} data-guide-id="plan-more"
          className="-mx-2.5 flex min-h-11 w-[calc(100%+20px)] items-center gap-3 rounded-xl px-2.5 text-left text-sm font-semibold hover:bg-(--flat-chip)">
          <span className="flex-1">Tùy chỉnh thêm</span>
          <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", shown && "rotate-180")} />
        </button>
        <div id={id} hidden={!shown} className="pt-3">{shown && <MoreSettings settings={settings} set={(changes) => set({ ...settings, ...changes })} problem={problems.frames} />}</div>
      </div>
    </>
  );
}
