"use client";

import { CircleAlert, CircleCheck, Clock, Flag, ImagePlus, Plus, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ActivityDTO, HubDTO } from "@/modules/hubs/domain";
import { useMembers } from "@/modules/hubs/queries";
import { activityText, agoText } from "@/modules/hubs/text";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { Avatar } from "@/shared/ui/Avatar";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Progress } from "@/shared/ui/Progress";
import type { OverviewDTO } from "../domain";
import { useOverview, useWork } from "../overview-queries";
import { loadText, sprintLeft } from "../overview-text";
import { HubDocs } from "./HubDocs";
import { Milestones } from "./Milestones";
import { LongList, Part } from "./Part";

export interface OverviewProps {
  hub: HubDTO;
  onInvite: () => void;
  onIcon: () => void;
  /** Edits what the hub says about itself. */
  onEdit: () => void;
  onAddTask: () => void;
}

/** What is going on in the hub: the first thing that it shows. */
export function Overview({ hub, onInvite, onIcon, onEdit, onAddTask }: OverviewProps) {
  const overview = useOverview(hub.id), { data, error } = overview;
  if (!data) return <Card><QueryState what="tổng quan" error={error} retry={overview.refetch} /></Card>;
  const { sprint, counts, load, upcoming, activity } = data, empty = counts.total === 0;
  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm font-medium text-(--glass-danger-ink)">Số liệu có thể đã cũ. {messageOf(error)}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          {empty && <FirstSteps hub={hub} onInvite={onInvite} onIcon={onIcon} onAddTask={onAddTask} />}
          {(sprint || !empty) && <Now hubId={hub.id} sprint={sprint} counts={counts} />}
          <HubDocs hub={hub} onEdit={onEdit} />
          {!empty && <Load hubId={hub.id} load={load} />}
          <Milestones hubId={hub.id} />
        </div>
        <div className="grid min-w-0 gap-4">
          {(!empty || upcoming.length > 0) && <Upcoming hubId={hub.id} items={upcoming} />}
          <Recent hubId={hub.id} items={activity} />
        </div>
      </div>
    </>
  );
}

/** Instead of a row of zeros. */
function FirstSteps({ hub, onInvite, onIcon, onAddTask }: Omit<OverviewProps, "onEdit">) {
  return (
    <Part title="Bắt đầu từ đâu?">
      <ol className="grid gap-2">
        <Step icon={UserPlus} title="Mời mọi người vào nhóm" note="Gửi mã hoặc link cho bạn cùng nhóm." done={hub.memberCount > 1 && `Đã có ${hub.memberCount} người`} action={<Button onClick={onInvite}>Gửi lời mời</Button>} />
        <Step icon={Plus} title="Thêm task đầu tiên" note="Chia đồ án thành những việc nhỏ, rồi giao cho từng người." action={<Button variant="primary" onClick={onAddTask}>Thêm task</Button>} />
        <Step icon={ImagePlus} title="Chọn biểu tượng cho nhóm" note="Ảnh của nhóm hoặc một biểu tượng có sẵn, để dễ nhận ra." done={!!(hub.icon || hub.avatarTag) && "Đã chọn"} action={<Button onClick={onIcon}>Chọn</Button>} />
      </ol>
    </Part>
  );
}
function Step({ icon, title, note, done = false, action }: { icon: LucideIcon; title: string; note: string; done?: string | false; action: ReactNode }) {
  const Icon = done ? CircleCheck : icon;
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-(--flat-chip) p-3">
      <Icon aria-hidden className={done ? "size-5 shrink-0 text-(--glass-success-ink)" : "size-5 shrink-0 text-(--glass-accent-ink)"} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[0.8125rem] text-(--text-2)">{done || note}</p>
      </div>
      {!done && action}
    </li>
  );
}

/** The sprint that is running, and then the numbers of the whole hub: the two are said apart. */
function Now({ hubId, sprint, counts }: { hubId: string } & Pick<OverviewDTO, "sprint" | "counts">) {
  const { now, timezone } = useClock(), work = useWork(hubId).data;
  const left = sprint && sprintLeft(sprint.endOn, localParts(now, timezone).date);
  const tasks = sprint && work?.tasks.filter(({ sprintId }) => sprintId === sprint.id);
  return (
    <Part guide="hub-now" title={sprint?.name ?? "Việc của nhóm"} side={left && <Badge tone={left.late ? "warning" : "progress"}>{left.text}</Badge>}>
      {sprint?.goal && <p className="-mt-1.5 mb-3 text-sm wrap-anywhere text-(--text-2)">{sprint.goal}</p>}
      {tasks && (tasks.length
        ? <Progress label="Tiến độ Sprint" value={tasks.filter(({ status }) => status === "done").length} max={tasks.length} valueText={`${tasks.filter(({ status }) => status === "done").length}/${tasks.length} task`} />
        : <p className="text-sm text-(--text-2)">Sprint này chưa có task nào.</p>)}
      {counts.total > 0 && (
        <>
          {sprint ? <p className="mt-4 mb-2 flex justify-between gap-3 text-[0.8125rem]"><span className="font-medium">Cả nhóm</span><span className="text-(--text-2) tabular-nums">{counts.done}/{counts.total} task đã xong</span></p>
            : <Progress className="mb-4" label="Đã xong" value={counts.done} max={counts.total} valueText={`${counts.done}/${counts.total} task`} />}
          <dl className="grid grid-cols-3 gap-2.5">
            <Tile label="Đang làm" value={counts.inProgress} />
            <Tile label="Chờ xem lại" value={counts.review} />
            <Tile label="Quá hạn" value={counts.overdue} late={counts.overdue > 0} />
          </dl>
        </>
      )}
    </Part>
  );
}
function Tile({ label, value, late }: { label: string; value: number; late?: boolean }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl bg-(--flat-chip) px-4 py-3 max-sm:px-3">
      <dt className="text-[0.8125rem] text-(--text-2)">{label}</dt>
      <dd className="flex items-center gap-1.5 font-heading text-2xl leading-8 font-bold tabular-nums">{value}{late && <CircleAlert aria-hidden className="size-[18px] text-(--glass-danger-ink)" />}</dd>
    </div>
  );
}

function Load({ hubId, load }: { hubId: string; load: OverviewDTO["load"] }) {
  const members = useMembers(hubId), { me } = useClock();
  const name = (id: string) => members.data?.find(({ userId }) => userId === id)?.name;
  return (
    <Part guide="hub-load" title="Phần việc của từng người">
      {!members.data ? <QueryState what="thành viên" error={members.error} retry={members.refetch} /> : (
        <LongList label="Phần việc của từng người" long={load.length > 8}>
          <ul className="grid gap-3.5">
            {load.map(({ userId, assigned, done }) => (
              <li key={userId} className="flex items-center gap-3">
                <Avatar name={name(userId) ?? "?"} />
                <Progress className="min-w-0 flex-1" label={`${name(userId) ?? "Thành viên mới"}${userId === me ? " (bạn)" : ""}`} value={done} max={Math.max(assigned, 1)} valueText={loadText(done, assigned)} />
              </li>
            ))}
          </ul>
        </LongList>
      )}
    </Part>
  );
}

function Upcoming({ hubId, items }: { hubId: string; items: OverviewDTO["upcoming"] }) {
  const { now, timezone } = useClock(), today = localParts(now, timezone).date;
  const ROW = "flex min-h-[60px] items-center gap-3 rounded-2xl bg-(--flat-chip) px-3.5 py-2.5";
  return (
    <Part guide="hub-next" title="Sắp tới">
      {!items.length && <p className="text-sm text-(--text-2)">Không có hạn hay mốc nào trong 14 ngày tới.</p>}
      <ul className="grid gap-2.5">
        {items.map(({ kind, id, title, at }) => {
          const Icon = kind === "task" ? Clock : Flag, due = kind === "task" ? localParts(at, timezone) : { date: at, time: null };
          const content = (
            <>
              <Icon aria-hidden className="size-5 shrink-0 text-(--glass-accent-ink)" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-semibold wrap-anywhere">{title}</span>
                <span className="block text-[0.8125rem] text-(--text-2)">{kind === "task" ? "Hạn task" : "Mốc"}: {dayLabel(due.date, today)}{due.time && `, ${due.time}`}</span>
              </span>
            </>
          );
          return <li key={id}>{kind === "task" ? <Link href={`/hubs/${hubId}?tab=board&task=${id}`} className={`flat-button relative ${ROW}`}>{content}</Link> : <div className={ROW}>{content}</div>}</li>;
        })}
      </ul>
    </Part>
  );
}

function Recent({ hubId, items }: { hubId: string; items: ActivityDTO[] }) {
  const { me, now, timezone } = useClock();
  return (
    <Part title="Vừa diễn ra" side={<Link href={`/hubs/${hubId}?tab=activity`} className="flex shrink-0 items-center rounded text-[0.8125rem] font-semibold text-(--glass-accent-ink) underline underline-offset-2 pointer-coarse:min-h-11">Xem nhật ký</Link>}>
      <ol className="grid gap-3.5">
        {items.map((item) => {
          const { text, changes: [change] } = activityText(item, me, timezone), who = !item.actor ? "" : item.actor.id === me ? "Bạn" : item.actor.name;
          const named = who !== "" && text.startsWith(`${who} `);
          return (
            <li key={item.id} className="flex gap-3">
              <Avatar name={item.actor?.name ?? "?"} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="line-clamp-3 wrap-anywhere">{named ? <><b className="font-semibold">{who}</b>{text.slice(who.length)}</> : text}</p>
                {change && <p className="line-clamp-2 text-[0.8125rem] wrap-anywhere text-(--text-2)">{change.label}: {change.from} <span aria-hidden>→</span><span className="sr-only">thành</span> {change.to}</p>}
                <time dateTime={item.createdAt} className="block text-[0.8125rem] text-(--text-2)">{agoText(item.createdAt, timezone, now)}</time>
              </div>
            </li>
          );
        })}
      </ol>
    </Part>
  );
}
