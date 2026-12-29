"use client";

import { Plus, SearchX, SquareKanban } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Strip } from "@/shared/ui/Segmented";
import { useWide } from "@/shared/ui/useWide";
import type { HubTaskDTO, HubTaskStatus } from "../domain";
import { ALL, byStatus, chosenCount, NO_FILTERS, shows, type Filters, type Group, type Slot } from "../plan";
import type { HubWork } from "../queries";
import { openTask, setAddress } from "./address";
import { DeleteHubTask } from "./DeleteHubTask";
import { CardList, DragCard, DragCards, useFollow } from "./DragCards";
import { QuickCard } from "./QuickCard";
import { CardFace, CardMenu, useCardView } from "./TaskCard";
import "./hub-work.css";

export interface BoardProps {
  work: HubWork;
  filters: Filters;
  /** Opens the form with every field. */
  onAdd: () => void;
  onAdded: (task: HubTaskDTO) => void;
}

/** The tasks by status: four columns, one at a time on a phone, or one long list. */
export function Board({ work, filters, onAdd, onAdded }: BoardProps) {
  const params = useSearchParams(), wide = useWide();
  const list = params.get("view") === "list";
  const [adding, setAdding] = useState<string | null>(null), [deleting, setDeleting] = useState<{ task: HubTaskDTO; open: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null), follow = useFollow(box);
  const { data } = work, view = useCardView(work);
  if (!data) return <Card><QueryState what="task của nhóm" error={work.error} retry={work.refetch} /></Card>;

  const all = byStatus(data.tasks.filter(shows(filters)));
  const column = all.find(({ key }) => key === params.get("col")) ?? all[0]!, single = !wide && !list;
  const sprint = data.sprints.find(({ id }) => id === filters.sprint);
  const move = (task: HubTaskDTO, { group, before }: Slot) => void work.move(task, { status: group as HubTaskStatus, before });
  const latest = deleting && (data.tasks.find(({ id }) => id === deleting.task.id) ?? deleting.task);

  const cards = (group: Group) => (
    <CardList group={group} empty="Chưa có task nào">
      {group.tasks.map((task) => (
        <DragCard key={task.id} task={task} menu={
          <CardMenu row={list} task={task} groups={all} kind="cột" onMove={(slot) => { follow(task.id); move(task, slot); }} onDelete={() => setDeleting({ task, open: true })} />
        }>
          <CardFace task={task} view={view} row={list} sprint={list && filters.sprint === ALL ? data.sprints.find(({ id }) => id === task.sprintId)?.name : undefined} />
        </DragCard>
      ))}
    </CardList>
  );
  const head = (group: Group, Heading: "h2" | "h3" = "h2") => (
    <div className="flex items-center justify-between gap-2">
      <Heading id={`group-${group.key}`} className="text-[0.9375rem] leading-6 font-bold">{group.name} <span className="ml-1 text-sm font-semibold text-(--text-2) tabular-nums">{group.tasks.length}<span className="sr-only"> task</span></span></Heading>
      {/* A finished sprint takes no more work. */}
      {sprint?.state !== "completed" && <IconButton label={`Thêm task vào ${group.name}`} aria-expanded={adding === group.key} onClick={() => setAdding(adding === group.key ? null : group.key)}><Plus aria-hidden /></IconButton>}
    </div>
  );
  const quick = (group: Group) => adding === group.key && sprint?.state !== "completed" && (
    <QuickCard work={work} sprintId={sprint?.id ?? null} status={group.key as HubTaskStatus} onAdded={onAdded} onClose={() => setAdding(null)} />
  );
  const columns = (groups: Group[]) => (
    <div className={single ? undefined : "hub-columns"}>
      {groups.map((group) => (
        <Card key={group.key} material="dense" aria-labelledby={`group-${group.key}`} className="hub-fill flex flex-col gap-2.5 p-3">
          <div className="shrink-0 pl-1.5">{head(group)}</div>
          <div className="-mx-1.5 grid min-h-0 content-start gap-2.5 overflow-y-auto px-1.5 pt-1.5 pb-0.5 -mt-1.5">{quick(group)}{cards(group)}</div>
        </Card>
      ))}
    </div>
  );
  const rows = (groups: Group[]) => (
    <Card material="dense" aria-label="Danh sách task" className="hub-fill flex flex-col overflow-clip p-0">
      <div className="mb-0.5 grid min-h-0 content-start gap-6 overflow-y-auto rounded-[inherit] p-5">
        {groups.map((group) => <section key={group.key} aria-labelledby={`group-${group.key}`} className="grid gap-2.5">{head(group)}{quick(group)}{cards(group)}</section>)}
      </div>
    </Card>
  );
  const nothing: ReactNode = !data.tasks.length ? (
    <EmptyState icon={<SquareKanban />} title="Nhóm chưa có task nào" description="Viết ra những việc phải làm, giao mỗi việc cho một người, rồi kéo thẻ sang phải khi việc tiến triển."
      action={<Button variant="primary" onClick={onAdd}><Plus aria-hidden />Thêm task đầu tiên</Button>} />
  ) : chosenCount(filters) ? (
    <EmptyState icon={<SearchX />} title="Không có task nào khớp" action={<Button onClick={() => setAddress(NO_FILTERS)}>Bỏ lọc</Button>} />
  ) : (
    <EmptyState icon={<SquareKanban />} title={sprint ? `“${sprint.name}” chưa có task nào` : "Backlog trống"} description={sprint && sprint.state !== "completed" ? "Mở Kế hoạch để đưa việc vào Sprint này." : undefined}
      action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setAddress({ sprint: ALL })}>Xem mọi task</Button>{sprint?.state !== "completed" && <Button variant="primary" onClick={onAdd}>Thêm task</Button>}</div>} />
  );
  return (
    <div ref={box} tabIndex={-1} className="grid min-w-0 gap-3 outline-none">
      {single && data.tasks.length > 0 && (
        <Strip label="Cột" value={column.key} onValueChange={(col) => { setAdding(null); setAddress({ col }); }} options={all.map(({ key, name, tasks }) => ({ value: key, label: <>{name} <span className="tabular-nums">{tasks.length}</span></> }))} />
      )}
      <DragCards groups={single ? [column] : all} stacked={list} onMove={move} onOpen={({ id }) => openTask(id)}
        overlay={(task) => <CardFace task={task} view={view} row={list} />}>
        {/* Judged by what is shown, which stands still while a card is lifted. */}
        {(groups) => (!adding && (single ? all : groups).every(({ tasks }) => !tasks.length) ? <Card>{nothing}</Card> : list ? rows(groups) : columns(groups))}
      </DragCards>
      {deleting && <DeleteHubTask task={latest!} work={work} open={deleting.open} onOpenChange={(open) => setDeleting({ ...deleting, open })} returnFocus={box} />}
    </div>
  );
}
