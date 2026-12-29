"use client";

import { ChevronsUpDown, Flag } from "lucide-react";
import { useState } from "react";
import { showMinutes } from "@/modules/calendar/plan";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { messageOf } from "@/shared/http/problems";
import { mayLeave } from "@/shared/http/useLeaveGuard";
import { localParts } from "@/shared/time/local";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Menu, MenuCheckboxItem } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { Segmented } from "@/shared/ui/Segmented";
import { chosenSprint, measuredSprints } from "../chart";
import type { InsightDTO, LoadDTO, OnTimeDTO, SprintDTO } from "../domain";
import { useInsight } from "../overview-queries";
import { spanText } from "../plan";
import type { HubWork } from "../queries";
import { setAddress } from "./address";
import { Burndown } from "./Burndown";
import { LongList, Part } from "./Part";
import { Retro } from "./Retro";
import { SplitBars } from "./SplitBars";
import { nameIn } from "./TaskCard";

/** Which sprint the numbers are of. It is in the address, apart from the filter of the board. */
export function SprintPicker({ sprints, asked }: { sprints: SprintDTO[]; asked: string | null }) {
  const list = measuredSprints(sprints), shown = chosenSprint(sprints, asked);
  if (!shown) return null;
  return (
    <Menu align="end" trigger={<Button className="min-w-0 shrink"><span className="sr-only">Đang xem: </span><span className="max-w-[min(16rem,70vw)] truncate">{shown.name}</span><ChevronsUpDown aria-hidden /></Button>}>
      {list.map(({ id, name, state }) => (
        <MenuCheckboxItem key={id} checked={id === shown.id} onCheckedChange={() => { if (id !== shown.id && mayLeave()) setAddress({ tab: "insight", of: id }); }}>
          <span className="block max-w-64 truncate">{state === "active" ? `${name} (đang chạy)` : name}</span>
        </MenuCheckboxItem>
      ))}
    </Menu>
  );
}

/** How the hub is doing. The numbers are to plan with: people are never put in an order. */
export function Insight({ work, asked }: { work: HubWork; asked: string | null }) {
  if (!work.data) return <Card><QueryState what="thống kê" error={work.error} retry={work.refetch} /></Card>;
  return <Numbers work={work} sprintId={chosenSprint(work.data.sprints, asked)?.id} />;
}

function Numbers({ work, sprintId }: { work: HubWork; sprintId: string | undefined }) {
  const insight = useInsight(work.hubId, sprintId), { data, error } = insight;
  if (!data) return <Card><QueryState what="thống kê" error={error} retry={insight.refetch} /></Card>;
  const { sprint } = data;
  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm font-medium text-(--glass-danger-ink)">Số liệu có thể đã cũ. {messageOf(error)}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          {sprint ? <Burndown key={sprint.info.id} sprint={sprint.info} days={sprint.burndown} /> : (
            <Part guide="hub-pace" title="Việc còn lại theo ngày">
              <EmptyState icon={<Flag />} title="Chưa có Sprint nào bắt đầu" description="Tạo một Sprint, đưa việc vào rồi bấm Bắt đầu. Từ lúc đó mỗi ngày được ghi thành một điểm trên biểu đồ."
                action={<ButtonLink href={`/hubs/${work.hubId}?tab=plan`}>Mở Kế hoạch</ButtonLink>} />
            </Part>
          )}
          <Compare completed={data.completed} />
        </div>
        <div className="grid min-w-0 gap-4">
          <OnTime data={data} />
          <Load data={data} work={work} />
        </div>
      </div>
      {sprint && <div className="mt-4"><Retro key={sprint.info.id} sprint={sprint.info} work={work} /></div>}
    </>
  );
}

function OnTime({ data: { sprint, onTime } }: { data: InsightDTO }) {
  const ended = sprint?.info.state === "completed";
  return (
    <Part guide="hub-ontime" title="Xong đúng hạn">
      <div className="grid gap-4">
        {sprint && <Share label="Sprint này" value={sprint.onTime} />}
        <Share label="Cả nhóm" value={onTime} />
      </div>
      <p className="mt-3 text-[0.8125rem] text-(--text-2)">Tính trong số việc đã xong và có hạn.{ended && " Việc chuyển sang chỗ khác lúc Sprint kết thúc không còn nằm trong số của Sprint này."}</p>
    </Part>
  );
}
function Share({ label, value: { done, onTime, rate, overdue } }: { label: string; value: OnTimeDTO }) {
  return (
    <div className="grid gap-1.5">
      {rate === null ? <p className="text-[0.8125rem]"><span className="font-medium">{label}: </span><span className="text-(--text-2)">chưa có việc nào có hạn được làm xong.</span></p>
        : <Progress label={label} value={onTime} max={done} valueText={`${onTime}/${done} việc, ${Math.round(rate * 100)}%`} />}
      {overdue > 0 && <p className="text-[0.8125rem] text-(--text-2)">Thêm {overdue} việc chưa xong mà đã quá hạn.</p>}
    </div>
  );
}

const SCOPES = [{ value: "sprint" as const, label: "Sprint này" }, { value: "hub" as const, label: "Cả nhóm" }];
function estimate({ assigned, done, estimatedMin, unestimated }: LoadDTO): string {
  if (!assigned) return "Chưa được giao việc nào.";
  if (assigned === done) return "Không còn việc mở.";
  if (estimatedMin === null) return "Việc còn lại chưa được ước lượng.";
  return `Còn khoảng ${showMinutes(estimatedMin)}${unestimated ? `, chưa kể ${unestimated} việc chưa ước lượng` : ""}.`;
}
function Load({ data: { sprint, load }, work }: { data: InsightDTO; work: HubWork }) {
  const { me } = useClock(), [scope, setScope] = useState<"sprint" | "hub">("sprint");
  const list = sprint && scope === "sprint" ? sprint.load : load, people = new Map(work.members.map((one) => [one.userId, one]));
  return (
    <Part guide="hub-share" title="Khối lượng từng người">
      {sprint && <Segmented label="Tính việc của" options={SCOPES} value={scope} onValueChange={setScope} className="mb-3" />}
      {list.every(({ assigned }) => !assigned) ? <p className="text-sm text-(--text-2)">{sprint && scope === "sprint" ? "Chưa giao việc nào trong Sprint này cho ai." : "Chưa giao việc nào cho ai."}</p> : (
        <>
          <LongList label="Khối lượng từng người" long={list.length > 8}>
            <SplitBars caption="Số task của từng người, theo thứ tự vào nhóm" rowName="Người" openName="Chưa xong"
              rows={list.map((one) => ({ key: one.userId, name: `${nameIn(people, one.userId)}${one.userId === me ? " (bạn)" : ""}`, done: one.done, open: one.assigned - one.done, note: estimate(one) }))} />
          </LongList>
          <p className="mt-2 text-xs text-(--text-2)">Xếp theo thứ tự vào nhóm. Giờ ước lượng là của cả task, nên việc nhiều người làm được tính đủ cho mỗi người.</p>
        </>
      )}
    </Part>
  );
}

function Compare({ completed }: { completed: InsightDTO["completed"] }) {
  const { now, timezone } = useClock(), today = localParts(now, timezone).date;
  return (
    <Part title="Các Sprint đã xong">
      {completed.length < 2 ? (
        <p className="text-sm text-(--text-2)">{completed.length ? "Mới có một Sprint đã xong. Cần ít nhất hai để so sánh." : "Chưa có Sprint nào đã xong. Cần ít nhất hai để so sánh."}</p>
      ) : (
        <LongList label="Các Sprint đã xong" long={completed.length > 6}>
          <SplitBars caption="Số task của các Sprint đã xong, cũ trước" rowName="Sprint" openName="Chưa xong"
            rows={completed.map(({ id, name, startOn, endOn, total, done, points }) => ({ key: id, name, done, open: total - done, note: `${spanText({ startOn, endOn }, today)}${points ? `, ${points.done}/${points.total} điểm` : ""}` }))} />
        </LongList>
      )}
    </Part>
  );
}
