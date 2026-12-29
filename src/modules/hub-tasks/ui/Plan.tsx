"use client";

import { ChevronDown, Ellipsis, Flag, Inbox, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { useHubCommand } from "@/modules/hubs/ui/useHubCommand";
import { api } from "@/shared/http/client";
import { localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import type { HubTaskDTO, SprintDTO } from "../domain";
import { BACKLOG, outsideSprint, spanText, sprintCounts, sprintOrder, timeLeft, type Group, type Slot } from "../plan";
import type { HubWork } from "../queries";
import { openTask } from "./address";
import { CompleteSprint } from "./CompleteSprint";
import { DeleteHubTask } from "./DeleteHubTask";
import { CardList, DragCard, DragCards, useFollow } from "./DragCards";
import { QuickCard } from "./QuickCard";
import { SprintSheet } from "./SprintSheet";
import { CardFace, CardMenu, useCardView, type CardView } from "./TaskCard";
import "./hub-work.css";

/** The sprint goes with its group, so that both stand still while a card is lifted. */
type SprintGroup = Group & { sprint?: SprintDTO };

/** The sprints beside the backlog, to move work between them. */
export function Plan({ work, onAdd, onAddSprint }: { work: HubWork; onAdd: () => void; onAddSprint: () => void }) {
  const { timezone } = useClock(), { data } = work, view = useCardView(work);
  const [adding, setAdding] = useState<string | null>(null), [deleting, setDeleting] = useState<{ task: HubTaskDTO; open: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null), follow = useFollow(box);
  if (!data) return <Card><QueryState what="kế hoạch" error={work.error} retry={work.refetch} /></Card>;

  const { open, completed } = sprintOrder(data.sprints);
  const waiting = data.tasks.filter(({ sprintId }) => !sprintId), finished = waiting.filter(({ status }) => status === "done").length;
  const groups: SprintGroup[] = [
    ...open.map((sprint) => ({ key: sprint.id, name: sprint.name, sprint, tasks: data.tasks.filter(({ sprintId }) => sprintId === sprint.id) })),
    { key: BACKLOG, name: "Backlog", tasks: waiting.filter(({ status }) => status !== "done") },
  ];
  const move = (task: HubTaskDTO, { group, before }: Slot) => void work.move(task, { sprintId: group === BACKLOG ? null : group, before });
  const latest = deleting && (data.tasks.find(({ id }) => id === deleting.task.id) ?? deleting.task);

  const cards = (group: SprintGroup, empty: string) => (
    <CardList group={group} empty={empty}>
      {group.tasks.map((task) => (
        <DragCard key={task.id} task={task} menu={
          <CardMenu row task={task} groups={groups} kind="Sprint" onMove={(slot) => { follow(task.id); move(task, slot); }} onDelete={() => setDeleting({ task, open: true })} />
        }>
          <CardFace row status task={task} view={view} outside={outsideSprint(task, group.sprint, timezone)} />
        </DragCard>
      ))}
    </CardList>
  );
  const quick = (key: string) => adding === key && <QuickCard work={work} sprintId={key === BACKLOG ? null : key} onAdded={() => {}} onClose={() => setAdding(null)} />;
  const plus = ({ key, name }: Group) => <IconButton label={`Thêm task vào ${name}`} aria-expanded={adding === key} onClick={() => setAdding(adding === key ? null : key)}><Plus aria-hidden /></IconButton>;
  return (
    <div ref={box} tabIndex={-1} className="min-w-0 outline-none">
      <DragCards groups={groups} stacked onMove={move} onOpen={({ id }) => openTask(id)} overlay={(task) => <CardFace row status task={task} view={view} />}>
        {(shown: SprintGroup[]) => {
          const backlog = shown.find(({ key }) => key === BACKLOG)!, planned = shown.filter(({ sprint }) => sprint);
          return (
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Card material="dense" aria-label="Các Sprint" className="hub-fill flex flex-col overflow-clip p-0">
                <div className="mb-0.5 grid min-h-0 content-start gap-6 overflow-y-auto rounded-[inherit] p-5">
                  {!planned.length && (
                    <EmptyState icon={<Flag />} title={completed.length ? "Không có Sprint nào đang mở" : "Chưa có Sprint nào"} description="Tạo một Sprint dài một, hai tuần, rồi đưa vào đó những việc nhóm sẽ làm."
                      action={<Button variant="primary" onClick={onAddSprint}><Plus aria-hidden />Tạo Sprint</Button>} />
                  )}
                  {planned.map((group) => (
                    <section key={group.key} aria-labelledby={`sprint-${group.key}`} className="grid gap-3 border-b border-(--separator) pb-6 last:border-0 last:pb-0">
                      <SprintHead sprint={group.sprint!} tasks={group.tasks} work={work} box={box} mayStart={open.every(({ state }) => state !== "active")} extra={plus(group)} />
                      {quick(group.key)}
                      {cards(group, "Kéo task từ Backlog vào đây")}
                    </section>
                  ))}
                  {completed.length > 0 && <Completed sprints={completed} work={work} view={view} box={box} mayReopen={open.every(({ state }) => state !== "active")} />}
                </div>
              </Card>
              <Card material="dense" aria-labelledby="backlog" className="hub-fill flex flex-col overflow-clip p-0">
                <div className="mb-0.5 grid min-h-0 content-start gap-3 overflow-y-auto rounded-[inherit] p-5">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h2 id="backlog" className="text-[1.0625rem] leading-6 font-bold">Backlog <span className="ml-1 text-sm font-semibold text-(--text-2) tabular-nums">{backlog.tasks.length}<span className="sr-only"> task</span></span></h2>
                      <p className="text-[0.8125rem] text-(--text-2)">Việc chưa vào Sprint nào, việc cần trước nằm trên.{finished > 0 && ` ${finished} việc đã xong chỉ hiện ở Board.`}</p>
                    </div>
                    {plus(backlog)}
                  </div>
                  {quick(BACKLOG)}
                  {!data.tasks.length && adding !== BACKLOG
                    ? <EmptyState icon={<Inbox />} title="Nhóm chưa có task nào" description="Viết ra mọi việc phải làm, chưa cần xếp ngày." action={<Button onClick={onAdd}>Thêm task đầu tiên</Button>} />
                    : cards(backlog, "Backlog trống")}
                </div>
              </Card>
            </div>
          );
        }}
      </DragCards>
      {deleting && <DeleteHubTask task={latest!} work={work} open={deleting.open} onOpenChange={(next) => setDeleting({ ...deleting, open: next })} returnFocus={box} />}
    </div>
  );
}

interface SprintHeadProps { sprint: SprintDTO; tasks: HubTaskDTO[]; work: HubWork; box: RefObject<HTMLElement | null>; mayStart: boolean; extra?: React.ReactNode }

/** The name, days, goal and progress of a sprint, and what can be done with it now. */
function SprintHead({ sprint, tasks, work, box, mayStart, extra }: SprintHeadProps) {
  const { now, timezone } = useClock(), today = localParts(now, timezone).date, command = useHubCommand();
  const [editing, setEditing] = useState(false), [ending, setEnding] = useState(false), [deleting, setDeleting] = useState(false);
  const Heading = sprint.state === "completed" ? "h3" : "h2"; // the finished ones are under a heading of their own
  const { total, done, points, donePoints } = sprintCounts(sprint, tasks), left = timeLeft(sprint.endOn, today);
  const run = async (what: "start" | "reopen", title: string) => {
    if (await command.run<SprintDTO>("POST", `/sprints/${sprint.id}/${what}`)) toast({ title, tone: "success" });
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-[180px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Heading id={`sprint-${sprint.id}`} className="text-[1.0625rem] leading-6 font-bold wrap-anywhere">{sprint.name}</Heading>
            {sprint.state === "active" && <Badge tone={left.late ? "overdue" : "progress"}>{left.text}</Badge>}
            {sprint.state === "completed" && <Badge tone="completed">Đã xong</Badge>}
          </div>
          <p className="text-[0.8125rem] text-(--text-2)">{sprint.state === "active" ? "Đang chạy" : sprint.state === "upcoming" ? "Sắp tới" : "Đã kết thúc"}, {spanText(sprint, today)}</p>
          {sprint.goal && <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line">{sprint.goal}</p>}
        </div>
        <div className="flex items-center gap-2">
          {sprint.state === "active" && <Button onClick={() => setEnding(true)}>Kết thúc</Button>}
          {sprint.state === "upcoming" && mayStart && <Button variant="primary" loading={command.busy} onClick={() => void run("start", `Đã bắt đầu “${sprint.name}”`)}>Bắt đầu</Button>}
          {extra}
          <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${sprint.name}`}><Ellipsis aria-hidden /></IconButton>}>
            <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setEditing(true)}>Sửa Sprint</MenuItem>
            {sprint.state === "completed" && mayStart && <MenuItem icon={<RotateCcw aria-hidden />} onSelect={() => void run("reopen", `Đã mở lại “${sprint.name}”`)}>Mở lại</MenuItem>}
            {sprint.state === "upcoming" && <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting(true)}>Xóa Sprint</MenuItem>}
          </Menu>
        </div>
      </div>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{command.failure}</p>
      {total > 0 && <Progress label="Đã xong" value={done} max={total} valueText={`${done}/${total} task${points ? `, ${donePoints}/${points} điểm` : ""}`} />}
      <SprintSheet open={editing} onOpenChange={setEditing} work={work} sprint={sprint} />
      {sprint.state === "active" && <CompleteSprint open={ending} onOpenChange={setEnding} sprint={sprint} work={work} />}
      <ConfirmDelete open={deleting} onOpenChange={setDeleting} returnFocus={box} title="Xóa Sprint này?" version={sprint.version}
        description={`“${sprint.name}” bị xóa hẳn.${total ? ` ${total} task trong đó về Backlog.` : ""}`}
        run={async (opts) => {
          await api("DELETE", `/sprints/${sprint.id}`, undefined, opts);
          await work.refresh().catch(() => {});
          toast({ title: `Đã xóa “${sprint.name}”` });
        }}
        reload={() => work.newestSprint(sprint.id)} />
    </div>
  );
}

/** The finished sprints, folded up. Their numbers are what they were on the last day. */
function Completed({ sprints, work, view, box, mayReopen }: { sprints: SprintDTO[]; work: HubWork; view: CardView; box: RefObject<HTMLElement | null>; mayReopen: boolean }) {
  const [open, setOpen] = useState(false), id = useId();
  return (
    <section>
      <h2><button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-9 w-full items-center gap-2 rounded-xl text-left text-[0.9375rem] font-bold pointer-coarse:min-h-11">
        <ChevronDown aria-hidden className={cn("size-4 shrink-0", !open && "-rotate-90")} />Sprint đã xong <span className="text-sm font-semibold text-(--text-2) tabular-nums">{sprints.length}</span>
      </button></h2>
      <div id={id} className="grid gap-6 not-empty:mt-3">
        {open && sprints.map((sprint) => {
          const tasks = work.data!.tasks.filter(({ sprintId }) => sprintId === sprint.id);
          return (
            <section key={sprint.id} aria-labelledby={`sprint-${sprint.id}`} className="grid gap-3">
              <SprintHead sprint={sprint} tasks={tasks} work={work} box={box} mayStart={mayReopen} />
              <ul className="grid gap-2.5 empty:hidden">
                {tasks.map((task) => (
                  <li key={task.id} data-task={task.id}><button type="button" onClick={() => openTask(task.id)} className="flat-button block w-full rounded-2xl bg-(--flat-chip) text-left -outline-offset-2"><CardFace row task={task} view={view} /></button></li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
