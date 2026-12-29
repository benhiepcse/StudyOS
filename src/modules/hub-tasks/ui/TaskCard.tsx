"use client";

import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Ban, CalendarOff, CalendarX2, Clock, Ellipsis, Eye, Link2, ListChecks, MessageSquare, Paperclip, Trash2, UserRoundX, type LucideIcon } from "lucide-react";
import { memo, useMemo } from "react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { useClock } from "@/modules/hubs/ui/useClock";
import { Avatar } from "@/shared/ui/Avatar";
import { Badge } from "@/shared/ui/Badge";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/shared/ui/Menu";
import { cn } from "@/shared/ui/utils";
import { type BusyDayDTO, busyOnDue } from "../busy";
import type { HubTaskDTO, LabelDTO } from "../domain";
import { isLate, placeIn, shortDue, STATUS_NAMES, type Group, type Slot } from "../plan";
import type { HubWork } from "../queries";

/** Who is in the hub, its labels, and what time it is for the one who looks. */
export interface CardView { people: Map<string, MemberDTO>; labels: LabelDTO[]; busy: BusyDayDTO[]; now: number; timezone: string }
const NO_LABELS: LabelDTO[] = [];
export function useCardView({ members, data, busy }: HubWork): CardView {
  const { now, timezone } = useClock(), labels = data?.labels ?? NO_LABELS;
  return useMemo(() => ({ people: new Map(members.map((one) => [one.userId, one])), labels, busy, now, timezone }), [members, labels, busy, now, timezone]);
}
export const nameIn = (people: Map<string, MemberDTO>, id: string) => people.get(id)?.name ?? "Người đã rời nhóm";

const FACES = 4;
export function Faces({ ids, people }: { ids: string[]; people: Map<string, MemberDTO> }) {
  const names = ids.map((id) => nameIn(people, id)), more = ids.length > FACES ? ids.length - FACES + 1 : 0;
  if (!ids.length) return <span>Chưa giao ai</span>;
  return (
    <span className="flex -space-x-2" title={names.join(", ")}>
      <span className="sr-only">Người làm: {names.join(", ")}</span>
      {names.slice(0, ids.length - more).map((name, i) => <Avatar key={i} name={name} className="size-7 text-xs ring-2 ring-(--surface)" />)}
      {more > 0 && <span aria-hidden className="grid size-7 place-items-center rounded-full bg-(--surface) text-xs font-bold text-foreground ring-2 ring-(--surface)">+{more}</span>}
    </span>
  );
}

/** The colour is only a dot: the name says what it is, in the colour of the text. */
export function LabelName({ label: { name, color }, short }: { label: LabelDTO; short?: boolean }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
      <span aria-hidden className="size-2 shrink-0 rounded-full forced-color-adjust-none" style={{ background: `var(--mod-${color})` }} />
      <span className={cn("min-w-0", short ? "truncate" : "wrap-anywhere")}>{name}</span>
    </span>
  );
}

const TAGS = 2;
/** The labels of a card, and how many more there are. */
function Tags({ labels }: { labels: LabelDTO[] }) {
  const more = labels.length - TAGS;
  return (
    <>
      {labels.slice(0, TAGS).map((label, i) => <span key={label.id} className="inline-flex max-w-32 min-w-0 text-xs font-semibold">{i === 0 && <span className="sr-only">Nhãn: </span>}<LabelName short label={label} /></span>)}
      {more > 0 && <span className="text-xs font-semibold text-(--text-2)">+{more}<span className="sr-only"> nhãn khác</span></span>}
    </>
  );
}

/** A number with an icon for what is counted. Nothing at zero. */
const Count = ({ icon: Icon, n, what }: { icon: LucideIcon; n: number; what: string }) =>
  n > 0 && <span className="flex items-center gap-1 tabular-nums"><Icon aria-hidden />{n}<span className="sr-only"> {what}</span></span>;

/** What needs attention, each as an icon and words. */
export function TaskBadges({ task, late, busy, outside, status }: { task: HubTaskDTO; late: boolean; /** Somebody who does it blocked the day of the deadline. */ busy?: boolean; outside?: boolean; status?: boolean }) {
  return (
    <>
      {status && task.status === "in_progress" && <Badge tone="progress">{STATUS_NAMES.in_progress}</Badge>}
      {status && task.status === "review" && <Badge tone="progress" icon={Eye}>{STATUS_NAMES.review}</Badge>}
      {status && task.status === "done" && <Badge tone="completed">{STATUS_NAMES.done}</Badge>}
      {late && <Badge tone="overdue">Quá hạn</Badge>}
      {task.blockedReason && <Badge tone="overdue" icon={Ban}>Bị chặn</Badge>}
      {task.needsReassignment && <Badge tone="warning" icon={UserRoundX}>Cần giao lại</Badge>}
      {busy && <Badge tone="warning" icon={CalendarOff}>Hạn vào ngày bận</Badge>}
      {outside && <Badge tone="warning" icon={CalendarX2}>Hạn ngoài Sprint</Badge>}
      {task.priority === "high" && <Badge tone="warning">Ưu tiên cao</Badge>}
      {task.priority === "low" && <Badge tone="low">Ưu tiên thấp</Badge>}
    </>
  );
}

export interface CardFaceProps {
  task: HubTaskDTO;
  view: CardView;
  /** One line across a wide panel, instead of a card in a column. */
  row?: boolean;
  /** The due date is outside the days of the sprint that the card is in. */
  outside?: boolean;
  /** Shows the status too, where the group does not say it. */
  status?: boolean;
  /** The sprint, where the group does not say it. */
  sprint?: string;
}

/** What a card shows. Kept as it is while others are dragged past it. */
export const CardFace = memo(function CardFace({ task, view, row = false, outside, status, sprint }: CardFaceProps) {
  const late = isLate(task, view.now), busy = busyOnDue(task, view.busy, view.timezone).length > 0;
  const badges = <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 empty:hidden"><Tags labels={view.labels.filter(({ id }) => task.labelIds.includes(id))} /><TaskBadges {...{ task, late, busy, outside, status }} /></span>;
  const title = <span className={cn("line-clamp-3 text-[0.9375rem] leading-5 font-semibold wrap-anywhere", !row && "min-h-5")}>{task.title}</span>;
  const parts = task.partsTotal > 0 && <><span className="sr-only">Việc nhỏ đã xong: </span>{task.partsDone}/{task.partsTotal}</>;
  return (
    <span className={cn("grid gap-2 p-3.5", row ? "[&>:first-child]:pr-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-4 md:py-2.5 md:pr-12 md:[&>:first-child]:pr-0" : "[&>:first-child]:pr-8 [&>:first-child:empty+*]:pr-8")}>
      {row ? <span className="grid gap-1.5">{title}{badges}</span> : <>{badges}{title}</>}
      {!row && task.blockedReason && <span className="line-clamp-2 text-[0.8125rem] wrap-anywhere text-(--text-2)">Vì: {task.blockedReason}</span>}
      {!row && parts && (
        <span className="flex items-center gap-2.5 text-[0.8125rem] text-(--text-2) tabular-nums">
          <span aria-hidden className="recess h-1.5 flex-1 overflow-hidden rounded-full bg-(--flat-trough)"><span className="bar block h-full rounded-full bg-primary" style={{ width: `${(task.partsDone / task.partsTotal) * 100}%` }} /></span>
          <span>{parts}</span>
        </span>
      )}
      <span className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-(--text-2) [&_svg]:size-3.5 [&_svg]:shrink-0">
        <Faces ids={task.assignees.map(({ userId }) => userId)} people={view.people} />
        <span className="ml-auto flex min-w-0 items-center gap-3 empty:hidden">
          {sprint && <span className="max-w-32 truncate">{sprint}</span>}
          {row && parts && <span className="flex items-center gap-1 tabular-nums"><ListChecks aria-hidden />{parts}</span>}
          <Count icon={Link2} n={task.linkCount} what="link" />
          <Count icon={Paperclip} n={task.fileCount} what="file" />
          <Count icon={MessageSquare} n={task.commentCount} what="bình luận" />
          {task.points !== null && <span className="tabular-nums">{task.points} điểm</span>}
          {task.dueAt && <span className="flex items-center gap-1 tabular-nums"><Clock aria-hidden /><span className="sr-only">Hạn </span>{shortDue(task.dueAt, view.now, view.timezone)}</span>}
        </span>
      </span>
    </span>
  );
});

export interface CardMenuProps {
  task: HubTaskDTO;
  groups: Group[];
  /** What the groups are: "cột" or "Sprint". */
  kind: string;
  onMove: (to: Slot) => void;
  onDelete: () => void;
  /** The card is a row: the button is in its middle, not in its corner. */
  row?: boolean;
}

/** Everything that dragging can do, without dragging. */
export function CardMenu(props: CardMenuProps) {
  return (
    <Menu align="end" trigger={
      <IconButton label={`Tùy chọn cho ${props.task.title}`} className={cn("absolute! top-1.5 right-1.5 bg-transparent hover:bg-(--flat-trough) pointer-coarse:top-0.5 pointer-coarse:right-0.5", props.row && "md:inset-y-0! md:my-auto")}><Ellipsis aria-hidden /></IconButton>
    }>
      <Commands {...props} />
    </Menu>
  );
}

/** On its own, so that it is worked out only for the menu that is open. */
function Commands({ task, groups, kind, onMove, onDelete }: CardMenuProps) {
  const own = groups.find((group) => group.tasks.some(({ id }) => id === task.id));
  const { others, index } = own ? placeIn(groups, task.id, { group: own.key, before: own.tasks[own.tasks.findIndex(({ id }) => id === task.id) + 1]?.id ?? null }) : { others: [], index: 0 };
  const place = (at: number) => onMove({ group: own!.key, before: others[at]?.id ?? null });
  const targets = groups.filter((group) => group !== own);
  return (
    <>
      {targets.length > 0 && <MenuLabel>Chuyển tới {kind}</MenuLabel>}
      {targets.map(({ key, name }) => <MenuItem key={key} onSelect={() => onMove({ group: key, before: null })}><span className="block max-w-64 truncate">{name}</span></MenuItem>)}
      {others.length > 0 && (
        <>
          <MenuLabel>Đổi thứ tự</MenuLabel>
          <MenuItem icon={<ArrowUpToLine aria-hidden />} disabled={index === 0} onSelect={() => place(0)}>Lên trên cùng</MenuItem>
          <MenuItem icon={<ArrowUp aria-hidden />} disabled={index === 0} onSelect={() => place(index - 1)}>Lên một bậc</MenuItem>
          <MenuItem icon={<ArrowDown aria-hidden />} disabled={index === others.length} onSelect={() => place(index + 1)}>Xuống một bậc</MenuItem>
          <MenuItem icon={<ArrowDownToLine aria-hidden />} disabled={index === others.length} onSelect={() => place(others.length)}>Xuống dưới cùng</MenuItem>
        </>
      )}
      <MenuSeparator />
      <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={onDelete}>Bỏ vào thùng rác</MenuItem>
    </>
  );
}
