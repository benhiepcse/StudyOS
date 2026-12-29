"use client";

import { CalendarOff, ChevronLeft, ChevronRight, CircleAlert, Plus, Scale } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useInsights } from "@/modules/insights/queries";
import { busySpans, datesOf } from "@/modules/scheduling/form";
import { useAvailability } from "@/modules/scheduling/queries";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { canBalance } from "@/modules/scheduling/view";
import { messageOf } from "@/shared/http/problems";
import { addDays, localParts, parseDate, showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { cn } from "@/shared/ui/utils";
import type { BlockDTO } from "../domain";
import { planDays, showMinutes, weekDates } from "../plan";
import { useBlocks } from "../queries";
import { BlockItem } from "./BlockItem";
import { useBlockForm } from "./useBlockForm";

/** /week: seven columns, on a phone one list. The week is in the address, `?day=2026-12-28`, and is this one without it. */
export function WeekPlan() {
  const { timezone, weekStart } = usePerson();
  const today = localParts(useNow(), timezone).date, asked = useSearchParams().get("day") ?? "";
  const dates = weekDates(/^\d{4}-\d{2}-\d{2}$/.test(asked) && parseDate(showDate(asked)) ? asked : today, weekStart);
  const first = dates[0]!, last = dates[6]!, current = dates.includes(today);
  const go = (day: string | null) => window.history.replaceState(null, "", day ? `?day=${day}` : window.location.pathname);

  const { blocks, error, refetch, move, isMoving } = useBlocks(first, last, timezone);
  const days = planDays(blocks ?? [], dates, timezone);
  const panel = useRef<HTMLDivElement>(null), { edit, add, form } = useBlockForm(panel);
  const [dragged, setDragged] = useState<{ block: BlockDTO; from: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const year = first.slice(0, 4) === last.slice(0, 4) ? showDate(first).slice(0, 5) : showDate(first);

  const plan = usePlanner(), blocked = datesOf(busySpans(useAvailability().data?.exceptions ?? [], timezone, first, last));
  return (
    <>
      <PageHeader title="Tuần" actions={<>
        {canBalance(last, today) && <Button data-guide-id="week-balance" onClick={() => plan({ trigger: "optimize_range", from: first, to: last })}><Scale aria-hidden />Cân bằng tuần</Button>}
        <Button data-guide-id="week-place" variant="primary" onClick={() => add({ date: current ? today : first })}><Plus aria-hidden />Xếp phiên</Button>
      </>} />
      <ScrollPanel ref={panel} material="dense" below="actions" label="Phiên làm việc trong tuần" top={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <IconButton label="Tuần trước" onClick={() => go(addDays(first, -7))}><ChevronLeft aria-hidden /></IconButton>
          <p aria-live="polite" className="text-[0.9375rem] font-semibold tabular-nums">{year} – {showDate(last)}</p>
          <IconButton label="Tuần sau" onClick={() => go(addDays(first, 7))}><ChevronRight aria-hidden /></IconButton>
          {!current && <Button onClick={() => go(null)}>Tuần này</Button>}
          {blocks && <p className="ml-auto text-sm text-(--text-2)">Tổng <b className="font-semibold text-foreground">{showMinutes(days.reduce((sum, day) => sum + day.minutes, 0))}</b></p>}
          {first <= today && <Studied date={first} />}
        </div>
      }>
        {!blocks && error ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được phiên" description={messageOf(error)} action={<Button onClick={() => void refetch()}>Thử lại</Button>} />
        ) : (
          <>
            {error && <p role="alert" className="pb-3 text-sm font-medium text-(--glass-danger-ink)">Dữ liệu có thể đã cũ. {messageOf(error)}</p>}
            {blocks?.length === 0 && <p className="pb-3 text-sm text-(--text-2)">Tuần này chưa có phiên nào. Bấm dấu cộng ở một ngày để xếp giờ cho một task.</p>}
            <div role={blocks ? undefined : "status"} aria-busy={!blocks || undefined} aria-label={blocks ? undefined : "Đang tải phiên"} className="grid gap-4 md:min-h-full md:grid-cols-7 md:gap-1.5">
              {days.map(({ date, pieces, minutes }, i) => (
                <section key={date} aria-labelledby={`day-${date}`} data-day={date}
                  onDragOver={(e) => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(i); } }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragged && dragged.from !== i) void move(dragged.block, i - dragged.from);
                    setDragged(null);
                    setOver(null);
                  }}
                  className={cn("min-w-0 rounded-2xl lg:p-1.5", date === today && "today", blocked.has(date) && "blocked-day", dragged && over === i && dragged.from !== i && "outline-2 outline-(--ring)")}>
                  <div className="flex items-center justify-between">
                    <h2 id={`day-${date}`} className={cn("min-w-0 text-[0.9375rem] leading-5 font-bold", date === today && "text-(--glass-accent-ink)")}>
                      <span className="md:sr-only">{WEEKDAY_NAMES[weekdayOf(date)]}</span><span aria-hidden className="max-md:hidden">{WEEKDAYS[weekdayOf(date)]}</span>
                      <span className="text-[0.8125rem] font-medium tabular-nums md:block"> {showDate(date).slice(0, 5)}</span>
                      {date === today && <span className="text-[0.8125rem] font-medium md:sr-only"> · Hôm nay</span>}
                    </h2>
                    <IconButton label={`Xếp phiên vào ${WEEKDAY_NAMES[weekdayOf(date)]}, ${showDate(date).slice(0, 5)}`} className="size-8 bg-transparent hover:bg-(--flat-chip)" onClick={() => add({ date })}><Plus aria-hidden /></IconButton>
                  </div>
                  <p className="mb-2 text-xs leading-4 text-(--text-2) md:min-h-4">{minutes > 0 && showMinutes(minutes)}{blocked.has(date) && <span className="flex items-center gap-1 font-semibold text-foreground"><CalendarOff aria-hidden className="size-3.5" />Đã chặn</span>}</p>
                  {!blocks ? <Skeleton className="h-14 rounded-[10px]" /> : pieces.length > 0 ? (
                    <ul className="grid gap-1.5">
                      {pieces.map((piece) => {
                        const { block } = piece, draggable = !block.locked && !isMoving(block.id);
                        return (
                          <li key={block.id}>
                            <BlockItem piece={piece} date={date} timezone={timezone} onOpen={() => edit(block)} draggable={draggable}
                              onDragStart={(e) => { e.dataTransfer.setData("text/plain", block.taskTitle); e.dataTransfer.effectAllowed = "move"; setDragged({ block, from: i }); }}
                              onDragEnd={() => { setDragged(null); setOver(null); }}
                              className={cn(draggable && "md:cursor-grab", isMoving(block.id) && "opacity-70")} />
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="text-[0.8125rem] text-(--text-2) md:hidden">Không có phiên.</p>}
                </section>
              ))}
            </div>
          </>
        )}
      </ScrollPanel>
      {form}
    </>
  );
}

/** What was really studied in the week that is open. The plan is the point of this page, so it stays away until it is known. */
function Studied({ date }: { date: string }) {
  const { data } = useInsights("week", date, usePerson());
  return data?.from === date && (
    <p className="text-sm text-(--text-2)">Đã học <b className="font-semibold text-foreground">{showMinutes(data.studiedMin)}</b> · <Link href={`/insights?date=${date}`} className="font-semibold text-(--glass-accent-ink) underline underline-offset-4">Thống kê</Link></p>
  );
}
