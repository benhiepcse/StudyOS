"use client";

import { History } from "lucide-react";
import { useRef } from "react";
import { messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { keepFocus } from "@/shared/ui/keepFocus";
import type { ActivityDTO } from "../domain";
import { useActivity } from "../queries";
import { activityText } from "../text";
import { QueryState } from "./QueryState";
import { useClock } from "./useClock";

/** Who did what, the newest first, by day. */
export function Activity({ hubId }: { hubId: string }) {
  const log = useActivity(hubId), { now, timezone, me } = useClock();
  const box = useRef<HTMLDivElement>(null);
  if (!log.data) return <QueryState what="nhật ký" error={log.error} retry={log.refetch} />;
  const days = new Map<string, (ActivityDTO & { time: string })[]>();
  for (const item of log.data.pages.flatMap(({ items }) => items)) {
    const { date, time } = localParts(item.createdAt, timezone);
    days.set(date, [...(days.get(date) ?? []), { ...item, time }]);
  }
  const today = localParts(now, timezone).date;
  if (!days.size) return <EmptyState icon={<History />} title="Nhật ký còn trống" />;
  return (
    <div ref={box} tabIndex={-1} className="grid max-w-4xl gap-5 outline-none">
      <p className="text-[0.8125rem] text-(--text-2)">Ai làm gì trong nhóm đều được ghi lại. Không ai sửa hay xóa được nhật ký.</p>
      {[...days].map(([date, items]) => (
        <section key={date} aria-labelledby={`log-${date}`}>
          <h2 id={`log-${date}`} className="text-sm font-bold">{dayLabel(date, today)}</h2>
          <ol className="mt-1">
            {items.map((item) => {
              const { text, changes } = activityText(item, me, timezone);
              return (
                <li key={item.id} className="flex gap-3 border-b border-(--separator) py-2 text-sm last:border-0">
                  <time dateTime={item.createdAt} className="w-11 shrink-0 text-[0.8125rem] leading-5 text-(--text-2) tabular-nums">{item.time}</time>
                  <div className="min-w-0 flex-1">
                    <p className="wrap-anywhere">{text}</p>
                    {changes.map(({ label, from, to }) => (
                      <p key={label} className="text-[0.8125rem] wrap-anywhere text-(--text-2)">{label}: {from} <span aria-hidden>→</span><span className="sr-only">thành</span> {to}</p>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {log.error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Nhật ký có thể chưa đủ. {messageOf(log.error)}</p>}
      {log.hasNextPage && <div className="flex justify-center"><Button loading={log.isFetching} onClick={() => void log.fetchNextPage().then(() => keepFocus(box.current))}>Tải thêm</Button></div>}
    </div>
  );
}
