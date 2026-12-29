"use client";

import { ChartColumn, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Timer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { showMinutes } from "@/modules/calendar/plan";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { isCode, messageOf } from "@/shared/http/problems";
import { addDays, localParts, parseDate, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Progress } from "@/shared/ui/Progress";
import { Segmented } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { useInsights } from "../queries";
import type { InsightsDTO } from "../service";
import { comparison, periodName } from "../text";
import { HoursChart } from "./HoursChart";

const H2 = "text-lg leading-7 font-bold";
const PERIODS = [{ value: "week", label: "Tuần" }, { value: "day", label: "Ngày" }] as const;

/** /insights. The period is in the address, `?period=day&date=2026-12-24`, and is this week without it. */
export function InsightsScreen() {
  const person = usePerson(), asked = useSearchParams(), today = localParts(useNow(), person.timezone).date;
  const period = asked.get("period") === "day" ? "day" : "week", typed = asked.get("date") ?? "";
  const real = /^\d{4}-\d{2}-\d{2}$/.test(typed) && parseDate(showDate(typed)) && typed <= today;
  const query = useInsights(period, real ? typed : "", person), { data, error } = query;
  const go = (period: InsightsDTO["period"], date: string | null) => {
    const next = new URLSearchParams({ ...(period === "day" && { period }), ...(date && date < today && { date }) }).toString();
    window.history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
  };
  return (
    <>
      <PageHeader title="Thống kê" actions={<Segmented label="Xem theo" className="w-44" options={[...PERIODS]} value={period} onValueChange={(next) => go(next, null)} />} />
      {!data ? <Card><LoadNote what="thống kê" query={query} /></Card> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 md:mb-4">
            <IconButton label={data.period === "day" ? "Ngày trước" : "Tuần trước"} onClick={() => go(period, addDays(data.from, data.period === "day" ? -1 : -7))}><ChevronLeft aria-hidden /></IconButton>
            <p aria-live="polite" className="on-backdrop text-[0.9375rem] font-semibold tabular-nums">{periodName(data)}</p>
            <IconButton label={data.period === "day" ? "Ngày sau" : "Tuần sau"} disabled={data.running} onClick={() => go(period, addDays(data.from, data.period === "day" ? 1 : 7))}><ChevronRight aria-hidden /></IconButton>
            {!data.running && <Button onClick={() => go(period, null)}>{data.period === "day" ? "Hôm nay" : "Tuần này"}</Button>}
          </div>
          {error && !isCode(error, "VALIDATION") && <p role="alert" className="mb-3 text-sm font-medium text-(--glass-danger-ink)">Số liệu có thể đã cũ. {messageOf(error)}</p>}
          <div aria-busy={query.isPlaceholderData || undefined} className={cn("grid items-start gap-3 transition-opacity md:gap-4 lg:grid-cols-[7fr_5fr] lg:gap-6 [&>div]:grid [&>div]:min-w-0 [&>div]:gap-3 md:[&>div]:gap-4 lg:[&>div]:gap-6", query.isPlaceholderData && "opacity-60")}>
            <div><Hours data={data} /><Subjects data={data} /></div>
            <div><Due data={data} /><Backlog data={data} /></div>
          </div>
        </>
      )}
    </>
  );
}

const Part = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <Card aria-labelledby={id}>
    <div className="mb-3 flex min-h-9 items-center justify-between gap-3"><h2 id={id} className={H2}>{title}</h2>{action}</div>
    {children}
  </Card>
);

function Hours({ data }: { data: InsightsDTO }) {
  const { days, studiedMin, today } = data, planned = days.reduce((sum, { classMin, blockMin }) => sum + classMin + blockMin, 0);
  return (
    <Part id="studied" title="Giờ học thật" action={<ButtonLink href="/focus"><Timer aria-hidden />Timer</ButtonLink>}>
      <p className="font-heading text-3xl leading-9 font-bold tracking-[-.02em] tabular-nums">{showMinutes(studiedMin)}</p>
      <p className="mb-4 text-sm text-(--text-2)">{comparison(data)}</p>
      {!studiedMin && !planned ? <EmptyState icon={<ChartColumn />} title="Chưa có giờ nào" description="Bật đồng hồ ở Timer hoặc xếp giờ trên lịch, số giờ sẽ hiện ở đây." />
        : data.period === "week" ? <HoursChart days={days} today={today} />
        : <p className="border-t border-(--separator) pt-3 text-sm">Đã xếp trên lịch: <span className="font-semibold">{showMinutes(planned)}</span></p>}
    </Part>
  );
}

function Subjects({ data: { subjects, studiedMin } }: { data: InsightsDTO }) {
  if (!subjects.length) return null;
  return (
    <Part id="by-subject" title="Theo môn">
      <ul className="grid gap-4">
        {subjects.map(({ id, name, color, studiedMin: minutes }) => (
          <li key={id ?? "none"}><Progress label={name ?? "Không thuộc môn nào"} value={minutes} max={studiedMin} valueText={`${showMinutes(minutes)} · ${Math.round((minutes / studiedMin) * 100)}%`} color={color ? `var(--mod-${color})` : "var(--mod-documents)"} /></li>
        ))}
      </ul>
    </Part>
  );
}

function Due({ data: { due, period } }: { data: InsightsDTO }) {
  return (
    <Part id="due" title="Task đến hạn">
      {!due.total ? <p className="text-sm text-(--text-2)">Chưa có task đến hạn{period === "day" ? " trong ngày này" : " trong tuần này"}.</p> : (
        <div className="grid gap-4">
          <Progress label="Đã xong" value={due.done} max={due.total} valueText={`${due.done}/${due.total} · ${Math.round(due.doneRate! * 100)}%`} />
          <Progress label="Xong đúng hạn" value={due.onTime} max={due.total} valueText={`${due.onTime}/${due.total} · ${Math.round(due.onTimeRate! * 100)}%`} />
        </div>
      )}
    </Part>
  );
}

function Backlog({ data: { backlog: { under3, upTo7, over7 }, running, period } }: { data: InsightsDTO }) {
  const rows = [["Trễ dưới 3 ngày", under3], ["Trễ 3 đến 7 ngày", upTo7], ["Trễ trên 7 ngày", over7]] as const, total = under3 + upTo7 + over7;
  return (
    <Part id="backlog" title={running ? "Đang tồn đọng" : period === "day" ? "Tồn đọng lúc hết ngày" : "Tồn đọng lúc hết tuần"} action={running && total > 0 && <ButtonLink href="/tasks">Mở Task</ButtonLink>}>
      {!total ? <p className="flex items-center gap-2 text-sm"><CircleCheck aria-hidden className="size-4 shrink-0 text-(--glass-success-ink)" />Không có việc nào quá hạn.</p> : (
        <dl className="grid text-sm">
          {rows.map(([name, count]) => (
            <div key={name} className="flex items-center justify-between gap-3 border-b border-(--separator) py-2 last:border-0">
              <dt className="flex items-center gap-2">{name === rows[2][0] && count > 0 && <CircleAlert aria-hidden className="size-4 shrink-0 text-(--glass-danger-ink)" />}{name}</dt>
              <dd className="font-semibold tabular-nums">{count} việc</dd>
            </div>
          ))}
        </dl>
      )}
    </Part>
  );
}
