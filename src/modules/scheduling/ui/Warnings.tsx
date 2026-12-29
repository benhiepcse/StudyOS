"use client";

import { CalendarX2, Gauge, Hourglass } from "lucide-react";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { useWarnings } from "../queries";
import { warningLines } from "../view";
import { usePlanner } from "./Planner";

const ICONS = { clash: CalendarX2, overload: Gauge, risk: Hourglass };

/** What is wrong with the schedule, one line for each kind, with the button that puts it right. Nothing when all is well:
    a list that could not be loaded is no reason to take room from the page. */
export function Warnings({ className }: { className?: string }) {
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const { data } = useWarnings(), plan = usePlanner();
  const lines = data ? warningLines(data, { timezone, today }, weekStart) : [];
  if (!lines.length) return null;
  return (
    <Card aria-label="Cảnh báo về lịch" className={cn("px-5 py-2", className)}>
      <ul>
        {lines.map(({ key, title, detail, action, request }) => {
          const Icon = ICONS[key];
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--separator) py-3 last:border-b-0">
              <Icon aria-hidden className="size-5 shrink-0 text-(--glass-warning-ink)" />
              <p className="min-w-0 flex-1 basis-52 text-sm wrap-anywhere"><b className="font-semibold">{title}.</b> {detail}</p>
              <Button className="max-sm:ml-8" onClick={() => plan(request)}>{action}</Button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
