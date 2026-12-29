"use client";

import { CalendarSync } from "lucide-react";
import Link from "next/link";
import { showMinutes } from "@/modules/calendar/plan";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { KIND_PREFIX } from "../domain";
import { usePending } from "../queries";
import { whenText } from "../view";
import { Answer } from "./Answer";

const SHOWN = 3;

/** Asks how the study sessions went that are over, and offers to put a plan right that has fallen behind. Nothing when there is
    neither: like the warnings, it takes no room for a list that could not be loaded. */
export function AfterSessions({ className }: { className?: string }) {
  const { data } = usePending(), { timezone } = usePerson(), today = localParts(useNow(), timezone).date, plan = usePlanner();
  if (!data || (!data.sessions.length && !data.plans.length)) return null;
  return (
    <Card aria-labelledby="after-sessions" data-guide-id="after-sessions" className={cn("grid gap-1", className)}>
      <h2 id="after-sessions" className="text-lg leading-7 font-bold">{data.sessions.length ? "Phiên học vừa rồi thế nào?" : "Kế hoạch học cần xếp lại"}</h2>
      <ul>
        {data.sessions.slice(0, SHOWN).map((one) => (
          <li key={`${one.id}${one.version}`} className="grid items-center gap-x-6 gap-y-3 md:grid-cols-[1fr_minmax(340px,auto)] border-b border-(--separator) py-3 last:border-0">
            <div className="text-sm">
              <p className="font-semibold wrap-anywhere">{KIND_PREFIX[one.kind]}{one.title}</p>
              <p className="text-[0.8125rem] text-(--text-2)"><span className="tabular-nums">{whenText(one, timezone, today)}</span> · <Link href={`/study-plans/${one.planId}`} className="underline underline-offset-2">{one.planTitle}</Link></p>
              {one.note && <p className="mt-1 text-[0.8125rem] wrap-anywhere">{one.note}</p>}
            </div>
            <Answer session={one} title={one.title} planId={one.planId} />
          </li>
        ))}
        {data.plans.map(({ id, title, missed, behindMin }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--separator) py-3 last:border-0">
            <CalendarSync aria-hidden className="size-5 shrink-0 text-(--glass-warning-ink)" />
            <p className="min-w-0 flex-1 basis-52 text-sm wrap-anywhere"><Link href={`/study-plans/${id}`} className="font-semibold underline underline-offset-2">{title}</Link>: {[missed && `${missed} phiên chưa học đủ`, behindMin && `${showMinutes(behindMin)} chưa có chỗ trên lịch`].filter(Boolean).join(", ")}.</p>
            <Button className="max-sm:ml-8" onClick={() => plan({ trigger: "rebalance_study", studyPlanId: id })}>Xếp lại</Button>
          </li>
        ))}
      </ul>
      {data.sessions.length > SHOWN && <p className="text-[0.8125rem] text-(--text-2)">Còn {data.sessions.length - SHOWN} phiên nữa cần trả lời.</p>}
    </Card>
  );
}
