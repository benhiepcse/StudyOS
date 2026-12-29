"use client";

import { ChevronLeft, ChevronRight, Pencil, Timer, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { showMinutes } from "@/modules/calendar/plan";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { messageOf } from "@/shared/http/problems";
import { addDays, dayLabel, localParts } from "@/shared/time/local";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { nameOf } from "../clock";
import type { FocusDTO } from "../domain";
import { useFocusDay, useFocusWrites } from "../queries";
import { minutesOf } from "./SessionForm";

/** What was studied on one day, which can be corrected here. Starts with today and goes back. */
export function DaySessions({ today, timezone, onCorrect }: { today: string; timezone: string; onCorrect: (session: FocusDTO) => void }) {
  const [back, setBack] = useState(0), date = addDays(today, -back);
  const list = useFocusDay(date, timezone), subjects = useSubjects().data, writes = useFocusWrites();
  const [deleting, setDeleting] = useState<{ session: FocusDTO; open: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useRowFocus(box);
  const { sessions, days } = list.data ?? {}, total = Math.floor((days?.[0]?.focusSec ?? 0) / 60);
  const time = ({ startedAt, endedAt }: FocusDTO) => [startedAt, endedAt!].map((at) => localParts(at, timezone));
  const target = deleting && (sessions?.find(({ id }) => id === deleting.session.id) ?? deleting.session);
  return (
    <Card aria-labelledby="day-sessions">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="min-w-0" aria-live="polite">
          <h2 id="day-sessions" className="text-lg leading-7 font-bold">{dayLabel(date, today)}</h2>
          <p className="text-[0.8125rem] text-(--text-2)">{list.data ? (total ? `Đã học ${showMinutes(total)}` : "Chưa ghi giờ nào") : " "}</p>
        </div>
        <div className="flex gap-1.5">
          <IconButton label="Ngày trước" onClick={() => setBack(back + 1)}><ChevronLeft aria-hidden /></IconButton>
          <IconButton label="Ngày sau" disabled={!back} onClick={() => setBack(back - 1)}><ChevronRight aria-hidden /></IconButton>
        </div>
      </div>
      <div ref={box} tabIndex={-1} className="rounded-xl outline-none">
        {!sessions ? <LoadNote what="phiên học" query={list} />
          : !sessions.length ? <EmptyState icon={<Timer />} title={back ? "Ngày này chưa ghi giờ học" : "Hôm nay chưa ghi giờ học"} description="Phiên học xong sẽ hiện ở đây. Quên bấm đồng hồ thì chọn Ghi giờ đã học." />
          : (
            <ul>
              {sessions.map((session) => {
                const [from, to] = time(session), name = nameOf(session, subjects), subject = session.title && subjects?.find(({ id }) => id === session.subjectId)?.name;
                return (
                  <li key={session.id} data-row className="flex items-center gap-2 border-b border-(--separator) py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.9375rem] leading-5 font-medium wrap-anywhere">{name}</p>
                      <p className="mt-0.5 text-[0.8125rem] text-(--text-2) tabular-nums">
                        <span className="font-semibold text-foreground">{showMinutes(minutesOf(session))}</span> · {from!.time}–{to!.time}{from!.date !== to!.date && " qua nửa đêm"}{subject && ` · ${subject}`}{session.hub && ` · ${session.hub.name}`}{session.source === "manual" && " · tự ghi"}
                      </p>
                    </div>
                    <IconButton label={`Sửa phiên ${from!.time}, ${name}`} onClick={() => onCorrect(session)}><Pencil aria-hidden /></IconButton>
                    <IconButton label={`Xóa phiên ${from!.time}, ${name}`} onClick={() => setDeleting({ session, open: true })}><Trash2 aria-hidden /></IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        {sessions && list.error && <p role="alert" className="pt-2 text-sm font-medium text-(--glass-danger-ink)">Dữ liệu có thể đã cũ. {messageOf(list.error)}</p>}
      </div>
      {target && (
        <ConfirmDelete open={deleting.open} onOpenChange={(open) => setDeleting({ session: target, open })} title="Xóa phiên học này?" version={target.version} returnFocus={box}
          description={`${showMinutes(minutesOf(target))} học sẽ bị bỏ khỏi thống kê.${target.appliedMin ? " Thời gian còn lại của task được cộng trả." : ""}`}
          run={async (opts) => { await writes.remove(target, opts); toast({ title: "Đã xóa phiên học" }); }} reload={() => writes.reload(target, timezone)} />
      )}
    </Card>
  );
}
