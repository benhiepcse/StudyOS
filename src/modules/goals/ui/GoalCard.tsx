"use client";

import { ChevronDown, CircleCheck, Ellipsis, Pencil, Trash2 } from "lucide-react";
import type { SubjectDTO } from "@/modules/academic/service";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { showDate } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { cn } from "@/shared/ui/utils";
import type { GoalDTO } from "../domain";
import { dueText, PERIOD_NAMES } from "../form";
import { useGoal } from "../queries";
import { GoalTasks } from "./GoalTasks";

export interface GoalProps {
  goal: GoalDTO;
  subjects?: SubjectDTO[];
  now: number;
  timezone: string;
  today: string;
  onEdit: () => void;
  onDelete: () => void;
}

const Options = ({ goal, onEdit, onDelete }: Pick<GoalProps, "goal" | "onEdit" | "onDelete">) => (
  <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${goal.title}`} className="bg-transparent hover:bg-(--flat-chip)"><Ellipsis aria-hidden /></IconButton>}>
    <MenuItem icon={<Pencil aria-hidden />} onSelect={onEdit}>Sửa</MenuItem>
    <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={onDelete}>Xóa mục tiêu</MenuItem>
  </Menu>
);

/** A goal that is not finished: when it ends, how far it is, and its tasks to tick. Flat, on the glass of the list. */
export function GoalCard({ goal, subjects, now, timezone, today, onEdit, onDelete }: GoalProps) {
  return (
    <article aria-label={goal.title} className="grid gap-3 rounded-2xl bg-(--flat-chip) p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-6 font-bold wrap-anywhere">{goal.title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem] text-(--text-2)">
            {goal.overdue && <Badge tone="overdue">Quá hạn</Badge>}
            <span>{PERIOD_NAMES[goal.period]} · {dueText(goal.dueOn, today)}</span>
          </p>
        </div>
        <Options {...{ goal, onEdit, onDelete }} />
      </div>
      {goal.total > 0 ? (
        <>
          {goal.topicNames.length > 0 && <p className="text-[0.8125rem] wrap-anywhere text-(--text-2)">Gồm {goal.topicNames.join(", ")}</p>}
          <Progress label="Tiến độ" value={goal.done} max={goal.total} valueText={`${goal.done}/${goal.total} ${goal.topicIds.length ? "việc" : "task"}`} />
          {goal.lessonsLeft > 0 && <p className="text-[0.8125rem] text-(--text-2)">Còn {goal.lessonsLeft} bài chưa có task. Đánh dấu bài đó ở trang môn học, hoặc tạo kế hoạch học.</p>}
          <GoalTasks title={goal.title} tasks={goal.tasks} {...{ subjects, now, timezone }} />
        </>
      ) : (
        <div className="grid justify-items-start gap-2.5 text-sm"><p>Mục tiêu này chưa có task nào.</p><Button onClick={onEdit}>Chọn task</Button></div>
      )}
    </article>
  );
}

/** A finished goal in one line. Opened, it has its tasks: taking a tick away brings the goal back. */
export function FinishedGoal({ goal, open, onOpenChange, subjects, now, timezone, onEdit, onDelete }: Omit<GoalProps, "today"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const query = useGoal(goal.id, open), id = `finished-${goal.id}`;
  return (
    <li data-row className="rounded-2xl bg-(--flat-chip) p-2">
      <div className="flex items-center gap-1">
        <button type="button" id={id} aria-expanded={open} aria-controls={`${id}-tasks`} onClick={() => onOpenChange(!open)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 text-left -outline-offset-2 hover:bg-(--flat-chip)">
          <CircleCheck aria-hidden className="size-5 shrink-0 text-(--glass-success-ink)" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-5 font-semibold wrap-anywhere">{goal.title}</span>
            <span className="block text-[0.8125rem] text-(--text-2)">{PERIOD_NAMES[goal.period]} · hạn {showDate(goal.dueOn)} · {goal.done}/{goal.total} task</span>
          </span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0", open && "rotate-180")} />
        </button>
        <Options {...{ goal, onEdit, onDelete }} />
      </div>
      <div id={`${id}-tasks`} className="grid gap-2 px-2 pt-1" hidden={!open}>
        {open && (query.data ? (
          <>
            <p className="text-[0.8125rem] text-(--text-2)">Bỏ dấu một task thì mục tiêu quay lại danh sách.</p>
            <GoalTasks title={goal.title} tasks={query.data.tasks} {...{ subjects, now, timezone }} />
          </>
        ) : <LoadNote what="task" query={query} />)}
      </div>
    </li>
  );
}
