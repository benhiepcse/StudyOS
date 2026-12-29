"use client";

import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Textarea } from "@/shared/ui/Textarea";
import { TimeField } from "@/shared/ui/TimeField";
import type { MemberDTO } from "@/modules/hubs/domain";
import { type BusyDayDTO, busyAt } from "../busy";
import type { HubTaskDTO, SprintDTO } from "../domain";
import type { HubTaskValues } from "../form";
import { BACKLOG, mayProgress, sprintOrder } from "../plan";
import { AssigneePicker } from "./AssigneePicker";
import { BusyNote } from "./BusyNote";

const PRIORITIES = [{ value: "low" as const, label: "Thấp" }, { value: "medium" as const, label: "Vừa" }, { value: "high" as const, label: "Cao" }];

export interface HubTaskFieldsProps {
  /** Null for a new task: it can go into a sprint at once, and nothing can block it yet. */
  task: HubTaskDTO | null;
  members: MemberDTO[];
  sprints: SprintDTO[];
  /** The days that members blocked. */
  busy: BusyDayDTO[];
  values: HubTaskValues;
  problems: Record<string, string | undefined>;
  set: (changes: Partial<HubTaskValues>) => void;
}

/** The fields of a hub task, for the sheet that adds one and the panel that edits one. */
export function HubTaskFields({ task, members, sprints, busy, values, problems, set }: HubTaskFieldsProps) {
  const { id: me, timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  return (
    <>
      <Field label="Tên task" autoComplete="off" maxLength={200} placeholder="Ví dụ: Vẽ sơ đồ dữ liệu" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
      <AssigneePicker {...{ members, me }} value={values.assignees} error={problems.assignees} onValueChange={(assignees) => set({ assignees })} />
      {!task && (
        <Select label="Sprint" value={values.sprint} error={problems.sprintId} onValueChange={(sprint) => set({ sprint })}
          options={[{ value: BACKLOG, label: "Backlog (chưa vào Sprint nào)" }, ...sprintOrder(sprints).open.map(({ id, name }) => ({ value: id, label: name }))]} />
      )}
      <div>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <DateField label="Hạn" today={today} weekStart={weekStart} value={values.due.date} error={problems["due.date"] ?? problems.due} onValueChange={(date) => set({ due: { ...values.due, date } })} />
          <TimeField label="Giờ" value={values.due.time} error={problems["due.time"]} onValueChange={(time) => set({ due: { ...values.due, time } })} />
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Không chọn giờ thì hạn là 23:59.</p>
        <div aria-live="polite" className="mt-2 empty:hidden">
          <BusyNote who={busyAt(busy, values.assignees.map(({ userId }) => userId).filter((id) => !task?.assignees.find((one) => one.userId === id)?.done), values.due, timezone)} members={members} me={me} choosing />
        </div>
      </div>
      <div>
        <div className="grid items-start gap-3 min-[400px]:grid-cols-2">
          <DateField label="Dự kiến làm từ" today={today} weekStart={weekStart} value={values.planned.start.date} error={problems["planned.start"] ?? problems.planned} onValueChange={(date) => set({ planned: { ...values.planned, start: { ...values.planned.start, date } } })} />
          <DateField label="Đến ngày" today={today} weekStart={weekStart} value={values.planned.end.date} error={problems["planned.end"]} onValueChange={(date) => set({ planned: { ...values.planned, end: { ...values.planned.end, date } } })} />
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Hiện trên lịch của nhóm. Không đổi hạn.</p>
      </div>
      <div>
        <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Mức ưu tiên</p>
        <Segmented label="Mức ưu tiên" options={PRIORITIES} value={values.priority} onValueChange={(priority) => set({ priority })} />
      </div>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label="Ước lượng (phút)" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" value={values.estimatedMin} error={problems.estimatedMin} onChange={(e) => set({ estimatedMin: e.target.value })} />
        <Field label="Điểm (0–100)" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 3" value={values.points} error={problems.points} onChange={(e) => set({ points: e.target.value })} />
      </div>
      {task && task.status !== "done" && mayProgress(task, me, members) && (
        <Field label="Đang bị chặn vì" autoComplete="off" maxLength={200} placeholder="Để trống nếu không bị chặn" value={values.blockedReason} error={problems.blockedReason} onChange={(e) => set({ blockedReason: e.target.value })} />
      )}
      <Textarea label="Mô tả" maxLength={5000} value={values.description} error={problems.description} onChange={(e) => set({ description: e.target.value })} />
    </>
  );
}
