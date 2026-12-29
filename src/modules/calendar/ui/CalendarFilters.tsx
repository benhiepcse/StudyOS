"use client";

import { ListFilter } from "lucide-react";
import { useSubjects } from "@/modules/academic/queries";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Popover } from "@/shared/ui/Popover";
import type { ViewState } from "../calendarView";
import { CALENDAR_KINDS } from "../domain";
import { KINDS } from "./CalendarItemView";

type Filters = Pick<ViewState, "kinds" | "subjects">;
const toggled = <T,>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((old) => old !== value));

/** Which kinds and subjects the calendar shows. It is also the key to the icons. */
export function CalendarFilters({ kinds, subjects, onChange }: Filters & { onChange: (next: Partial<Filters>) => void }) {
  const all = (useSubjects().data ?? []).filter(({ id, archivedAt }) => !archivedAt || subjects.includes(id));
  const count = kinds.length + subjects.length;
  return (
    <Popover title="Lọc lịch" description="Không chọn gì thì hiện tất cả." doneLabel="Xong" align="end"
      trigger={<Button aria-label={count ? `Lọc, đang chọn ${count}` : undefined}><ListFilter aria-hidden />Lọc{count > 0 && <span className="tabular-nums">({count})</span>}</Button>}>
      <fieldset>
        <legend className="mb-1 text-[0.8125rem] font-semibold">Loại</legend>
        {CALENDAR_KINDS.filter((kind) => kind !== "deadline").map((kind) => {
          const { label, Icon } = KINDS[kind];
          return <Checkbox key={kind} checked={kinds.includes(kind)} onCheckedChange={(on) => onChange({ kinds: toggled(kinds, kind, on === true) })}
            label={<span className="flex items-center gap-2"><Icon aria-hidden className="size-4 shrink-0" />{label}</span>} />;
        })}
      </fieldset>
      {all.length > 0 && (
        <fieldset>
          <legend className="mb-1 text-[0.8125rem] font-semibold">Môn học</legend>
          {all.map(({ id, name, color }) => (
            <Checkbox key={id} checked={subjects.includes(id)} onCheckedChange={(on) => onChange({ subjects: toggled(subjects, id, on === true) })}
              label={<span className="flex min-w-0 items-center gap-2"><span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--mod-${color})` }} /><span className="min-w-0 wrap-anywhere">{name}</span></span>} />
          ))}
        </fieldset>
      )}
      {count > 0 && <div><Button onClick={() => onChange({ kinds: [], subjects: [] })}>Bỏ lọc</Button></div>}
    </Popover>
  );
}
