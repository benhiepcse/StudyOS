"use client";

import { Ellipsis, ListOrdered, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { localParts, showDate, WEEKDAY_NAMES } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { INTERVALS } from "../eventForm";
import { useCalendarWrites, useSeriesList } from "../eventQueries";
import type { Series } from "../series";
import { LoadNote } from "./LoadNote";
import { RuleForm } from "./SeriesForm";
import { SessionsSheet } from "./SessionsSheet";
import { TimetableForm } from "./TimetableForm";

type Panel = "sessions" | "edit" | "delete";

/** The weekly sessions of one subject, for the page of that subject. */
export function SubjectTimetable({ subjectId }: { subjectId: string }) {
  const list = useSeriesList(), card = useRef<HTMLElement>(null);
  const { timezone } = usePerson(), now = useNow();
  const { changed } = useCalendarWrites();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<{ series: Series; panel: Panel; open: boolean } | null>(null);
  useRowFocus(card);

  const ended = (series: Series) => series.endDate < localParts(now, series.timezone).date;
  const mine = list.data?.filter((series) => series.subjectId === subjectId);
  const rows = mine && [...mine.filter((series) => !ended(series)), ...mine.filter(ended)];
  const target = picked && (list.data?.find(({ id }) => id === picked.series.id) ?? picked.series); // the newest version
  const panel = (name: Panel) => ({ open: picked!.open && picked!.panel === name, onOpenChange: (open: boolean) => setPicked({ ...picked!, open }) });
  return (
    <Card ref={card} aria-labelledby="subject-timetable" tabIndex={-1} className="outline-none">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="subject-timetable" className="text-lg leading-7 font-bold">Thời khóa biểu</h2>
        <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm buổi học</Button>
      </div>
      {!rows ? <LoadNote what="thời khóa biểu" query={list} />
        : rows.length === 0 ? <p className="py-2 text-sm text-(--text-2)">Chưa có buổi học nào. Nhập một lần các buổi trong tuần, lịch cả kỳ sẽ có đủ.</p>
        : (
          <ul>
            {rows.map((series) => {
              const name = `${WEEKDAY_NAMES[series.weekday]}, ${series.localStart}–${series.localEnd}`, open = (next: Panel) => setPicked({ series, panel: next, open: true });
              return (
                <li key={series.id} data-row className="flex min-h-11 items-center gap-2 border-b border-(--separator) py-2 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.9375rem] leading-5 font-medium">{name}{series.timezone !== timezone && <span className="text-[0.8125rem] font-normal text-(--text-2)"> (giờ {series.timezone})</span>}</p>
                    <p className="mt-0.5 text-[0.8125rem] wrap-anywhere text-(--text-2)">{[series.location, INTERVALS[series.intervalWeeks - 1]].filter(Boolean).join(" · ")}</p>
                    <p className="text-[0.8125rem] text-(--text-2)">{ended(series) ? "Đã kết thúc, " : ""}{showDate(series.startDate)} – {showDate(series.endDate)}</p>
                  </div>
                  <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${name}`}><Ellipsis aria-hidden /></IconButton>}>
                    <MenuItem icon={<ListOrdered aria-hidden />} onSelect={() => open("sessions")}>Xem các buổi</MenuItem>
                    <MenuItem icon={<Pencil aria-hidden />} onSelect={() => open("edit")}>Sửa tất cả các buổi</MenuItem>
                    <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => open("delete")}>Xóa tất cả các buổi</MenuItem>
                  </Menu>
                </li>
              );
            })}
          </ul>
        )}
      {rows && list.error && <p role="alert" className="py-2 text-sm font-medium text-(--glass-danger-ink)">Thời khóa biểu có thể đã cũ. {messageOf(list.error)}</p>}
      <TimetableForm open={adding} onOpenChange={setAdding} subjectId={subjectId} />
      {target && (
        <>
          <SessionsSheet key={`sessions ${target.id}`} {...panel("sessions")} seriesId={target.id} />
          <RuleForm key={`rule ${target.id}`} {...panel("edit")} series={target} />
          <ConfirmDelete {...panel("delete")} title="Xóa tất cả các buổi?" version={target.version} returnFocus={card}
            description={`Mọi buổi “${target.title}” vào ${WEEKDAY_NAMES[target.weekday]}, ${target.localStart}, sẽ bị xóa, cả những buổi đã qua. Không khôi phục được.`}
            run={async (opts) => {
              await api("DELETE", `/event-series/${target.id}`, { scope: "all" }, opts);
              changed();
              toast({ title: `Đã xóa lịch “${target.title}”` });
            }}
            reload={() => list.refetch()} />
        </>
      )}
    </Card>
  );
}
