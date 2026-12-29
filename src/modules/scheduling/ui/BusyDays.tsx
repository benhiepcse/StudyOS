"use client";

import { CalendarOff, Coffee, X } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/http/problems";
import { showDate, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { toast } from "@/shared/ui/Toast";
import { type BusySpan, EXCEPTION_NAMES, rearranged } from "../form";
import { useAvailabilityWrites } from "../queries";
import { usePlanner } from "./Planner";

/** A session that stands on a blocked day. */
export interface SessionOnDay { date: string; locked: boolean; studyPlanId: string | null }
const short = (date: string) => `${WEEKDAYS[weekdayOf(date)]} ${showDate(date).slice(0, 5)}`;

/** The blocked days in view, each run of days as one chip that also opens them again, and the sessions that still stand on them. */
export function BusyDays({ spans, sessions, today }: { spans: BusySpan[]; sessions: SessionOnDay[]; today: string }) {
  const { remove } = useAvailabilityWrites(), plan = usePlanner(), [leaving, setLeaving] = useState("");
  async function open({ ids, from }: BusySpan) {
    setLeaving(from);
    try {
      for (const id of ids) await remove(id);
      toast({ title: ids.length > 1 ? `Đã bỏ chặn ${ids.length} ngày` : "Đã bỏ chặn ngày này", tone: "success" });
    } catch (error) {
      toast({ title: "Chưa bỏ chặn được", description: messageOf(error), tone: "error" });
    } finally {
      setLeaving("");
    }
  }
  const held = sessions.filter(({ date }) => date >= today && spans.some(({ from, to }) => from <= date && date <= to));
  const own = held.filter(({ locked, studyPlanId }) => !locked && !studyPlanId), study = held.find(({ locked, studyPlanId }) => !locked && studyPlanId);
  if (!spans.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <ul aria-label="Ngày đã chặn" className="flex flex-wrap gap-1.5">
        {spans.map((span) => {
          const Icon = span.kind === "break" ? Coffee : CalendarOff, days = span.from === span.to ? short(span.from) : `${short(span.from)} – ${short(span.to)}`;
          return (
            <li key={span.kind + span.from} className="flex items-center gap-1.5 rounded-full bg-(--flat-chip) pl-3 text-[0.8125rem] font-semibold tabular-nums">
              <Icon aria-hidden className="size-4 shrink-0 text-(--glass-accent-ink)" />{EXCEPTION_NAMES[span.kind]} {days}
              <IconButton className="size-8 bg-transparent hover:bg-(--flat-trough)" label={`Bỏ chặn ${days}`} disabled={leaving !== ""} onClick={() => void open(span)}><X aria-hidden /></IconButton>
            </li>
          );
        })}
      </ul>
      {held.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.8125rem]">
          <p><b className="font-semibold">{held.length} phiên</b> vẫn nằm trong ngày đã chặn{!own.length && !study && ", và đã khóa giờ nên app không dời"}.</p>
          {own.length > 0 && <Button onClick={() => plan({ trigger: "optimize_range", ...rearranged(own.map(({ date }) => date)) })}>Xếp lại phiên</Button>}
          {study && <Button onClick={() => plan({ trigger: "rebalance_study", studyPlanId: study.studyPlanId! })}>Xếp lại kế hoạch học</Button>}
        </div>
      )}
    </div>
  );
}
