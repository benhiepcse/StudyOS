"use client";

import { Ban, Pencil, SearchX, Trash2, UserRoundX, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { showMinutes } from "@/modules/calendar/plan";
import { MyTime } from "@/modules/scheduling/ui/MyTime";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { localParts, showDate } from "@/shared/time/local";
import { Avatar } from "@/shared/ui/Avatar";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { EmptyState } from "@/shared/ui/EmptyState";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { LinkedText } from "@/shared/ui/LinkedText";
import { Select } from "@/shared/ui/Select";
import { SidePanel } from "@/shared/ui/SidePanel";
import { toast } from "@/shared/ui/Toast";
import { HUB_TASK_STATUSES, type HubTaskDTO, type HubTaskStatus } from "../domain";
import { hubTaskInput, hubTaskProblems, readHubTask, type HubTaskValues } from "../form";
import { busyOnDue } from "../busy";
import { activeAssignees, BACKLOG, isLate, mayProgress, outsideSprint, spanText, sprintOrder, STATUS_NAMES } from "../plan";
import { useTaskParts, type HubWork } from "../queries";
import { plannedSpan } from "../timeline";
import { closeTask } from "./address";
import { DeleteHubTask } from "./DeleteHubTask";
import { BusyNote } from "./BusyNote";
import { Files } from "./Files";
import { HubTaskFields } from "./HubTaskFields";
import { Drafts } from "./PartSection";
import { PlannedSheet } from "./PlannedSheet";
import { nameIn, TaskBadges } from "./TaskCard";
import { TaskComments } from "./TaskComments";
import { EarlyNote, TaskDeps } from "./TaskDeps";
import { TaskHistory } from "./TaskHistory";
import { TaskLabels } from "./TaskLabels";
import { Links } from "./Links";
import { TaskSteps } from "./TaskSteps";

const PRIORITY = { low: "Thấp", medium: "Vừa", high: "Cao" };

/** One task beside the page, opened by `?task=` in the address. */
export function TaskPanel({ id, work }: { id: string | null; work: HubWork }) {
  const task = work.data?.tasks.find((one) => one.id === id);
  // Deleted elsewhere while it is open: what somebody is typing stays on the screen, so that it can be copied.
  const [seen, setSeen] = useState(task);
  if (task && task !== seen) setSeen(task);
  const shown = task ?? (seen?.id === id ? seen : undefined);
  // The card has the focus again, unless the person is somewhere else already.
  const back = () => {
    if (document.activeElement && document.activeElement !== document.body) return;
    (document.querySelector<HTMLElement>(`[data-task="${seen?.id}"] button`) ?? document.querySelector<HTMLElement>("main a[aria-current=page]"))?.focus({ preventScroll: true });
  };
  return (
    <SidePanel open={id !== null} onClose={closeTask} label={shown?.title ?? "Task"} about={id} onClosed={back}>
      {shown ? <Loaded key={shown.id} task={shown} gone={!task} work={work} />
        : work.data ? <Gone />
        : <><Top /><div className="px-6"><QueryState what="task" error={work.error} retry={work.refetch} /></div></>}
    </SidePanel>
  );
}

function Top({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 px-6 pt-5 pb-3">
      <div className="min-w-0 flex-1 truncate text-sm font-semibold text-(--glass-accent-ink)">{children}</div>
      {actions}
      <IconButton label="Đóng" onClick={() => closeTask()}><X aria-hidden /></IconButton>
    </div>
  );
}
const Gone = () => <><Top /><EmptyState icon={<SearchX />} title="Không tìm thấy task này" description="Task có thể đã bị xóa. Nếu mới xóa, bạn khôi phục được ở Tùy chọn khác, Thùng rác." /></>;

function Loaded({ task, gone, work }: { task: HubTaskDTO; gone: boolean; work: HubWork }) {
  const { timezone } = useClock();
  const [editing, setEditing] = useState(false), [deleting, setDeleting] = useState(false), [drafts, setDrafts] = useState(0);
  const form = useEditForm<HubTaskDTO, HubTaskValues>({
    latest: task,
    read: (record) => readHubTask(record, timezone),
    check: hubTaskProblems,
    send: (changed, _, opts) => api("PATCH", `/hub-tasks/${task.id}`, hubTaskInput(changed, false), opts),
    reload: () => work.newestTask(task.id),
  });
  useLeaveGuard(form.dirty && !gone);
  if (gone && !form.dirty && !drafts) return <Gone />;

  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    setEditing(false);
    if (result !== "unchanged") work.put(result.saved);
  }
  const sprints = work.data!.sprints, sprint = sprints.find(({ id }) => id === task.sprintId);
  return (
    <>
      <Top actions={!editing && <>
        <Button disabled={work.moving(task.id)} onClick={() => setEditing(true)}><Pencil aria-hidden />Sửa</Button>
        <IconButton label="Bỏ vào thùng rác" onClick={() => setDeleting(true)}><Trash2 aria-hidden /></IconButton>
      </>}>{editing ? "Sửa task" : sprint?.name ?? "Backlog"}</Top>
      <p role="alert" className="mx-6 mb-3 shrink-0 rounded-2xl bg-(--flat-chip) p-3 text-sm empty:hidden">{gone && "Task này đã bị xóa ở nơi khác. Chữ bạn đang gõ vẫn còn đây để chép lại."}</p>
      {editing && (
        <form ref={form.formRef} noValidate aria-label="Sửa task" className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain px-6 py-1">
            <HubTaskFields task={task} members={work.members} sprints={sprints} busy={work.busy} values={form.values} problems={form.problems} set={form.set} />
          </div>
          <div className="grid shrink-0 gap-3 px-6 pt-3 pb-5">
            <FormNotes form={form} />
            <div className="flex justify-end gap-2">
              <Button disabled={form.saving} onClick={() => { form.reset(); setEditing(false); }}>Hủy</Button>
              <Button type="submit" variant="primary" loading={form.saving}>Lưu thay đổi</Button>
            </div>
          </div>
        </form>
      )}
      {/* Only hidden: a comment that is being written has to be there afterwards. */}
      <Drafts value={setDrafts}><Details task={task} work={work} hidden={editing} /></Drafts>
      <DeleteHubTask task={task} work={work} open={deleting} onOpenChange={setDeleting} onDeleted={() => closeTask(false)} />
    </>
  );
}

/** What the task is now, and what is in it. */
function Details({ task, work, hidden }: { task: HubTaskDTO; work: HubWork; hidden: boolean }) {
  const { me, now, timezone } = useClock(), { members, move } = work, sprints = work.data!.sprints;
  const people = new Map(members.map((one) => [one.userId, one]));
  const sprint = sprints.find(({ id }) => id === task.sprintId), active = activeAssignees(task, members);
  const may = mayProgress(task, me, members), late = isLate(task, now), outside = outsideSprint(task, sprint, timezone), busyWho = busyOnDue(task, work.busy, timezone);
  const mine = task.assignees.find(({ userId }) => userId === me);
  const due = task.dueAt && localParts(task.dueAt, timezone);
  const parts = useTaskParts(work, task.id), inside = parts.data;
  const saveKey = useSaveKey(), [busy, setBusy] = useState(false);
  const [planning, setPlanning] = useState(false), planned = plannedSpan(task, timezone);

  async function send(method: "PUT" | "PATCH", path: string, body: unknown) {
    setBusy(true);
    try {
      const version = method === "PATCH" ? task.version : undefined;
      const saved = await api<HubTaskDTO>(method, `/hub-tasks/${task.id}${path}`, body, { version, idempotencyKey: saveKey.keyFor([path, body, task.version]) });
      saveKey.saved();
      work.put(saved);
    } catch (error) {
      toast({ title: "Chưa lưu được", description: work.reason(error, task), tone: "error" });
      void work.refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const fact = (label: string, value: ReactNode) => <div className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-2"><dt className="text-(--text-2)">{label}</dt><dd className="min-w-0 font-medium">{value}</dd></div>;
  return (
    <div role="region" aria-label="Nội dung task" hidden={hidden} tabIndex={0} className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain rounded-[inherit] px-6 pt-1 pb-6 -outline-offset-4">
      <div className="grid gap-2">
        <h2 className="text-[1.375rem] leading-7 font-bold wrap-anywhere">{task.title}</h2>
        <div className="flex flex-wrap gap-1.5 empty:hidden"><TaskBadges {...{ task, late, outside }} /></div>
      </div>
      <BusyNote who={busyWho} members={members} me={me} />
      {task.blockedReason && <p className="flex gap-2 rounded-2xl bg-(--flat-chip) p-3 text-sm"><Ban aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-danger-ink)" /><span className="min-w-0 wrap-anywhere">Bị chặn vì: {task.blockedReason}</span></p>}
      <EarlyNote task={task} tasks={work.data!.tasks} />
      {task.needsReassignment && (
        <div className="grid gap-2.5 rounded-2xl bg-(--flat-chip) p-3 text-sm">
          <p className="flex gap-2"><UserRoundX aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />Người làm đã rời nhóm khi việc chưa xong. Bấm Sửa để giao cho người khác.</p>
          {active.length > 0 && <Button className="w-fit" loading={busy} onClick={() => void send("PATCH", "", { assignees: task.assignees.map(({ userId, isPrimary }) => ({ userId, isPrimary })) })}>Giữ người làm hiện tại</Button>}
        </div>
      )}
      <div className="grid grid-cols-2 items-start gap-3">
        <Select label="Trạng thái" value={task.status} disabled={!may || work.moving(task.id)} hint={may ? undefined : "Chỉ người làm đổi được"}
          onValueChange={(status) => void move(task, { status: status as HubTaskStatus, before: null })} options={HUB_TASK_STATUSES.map((value) => ({ value, label: STATUS_NAMES[value] }))} />
        <Select label="Sprint" value={task.sprintId ?? BACKLOG} disabled={work.moving(task.id)} onValueChange={(to) => void move(task, { sprintId: to === BACKLOG ? null : to, before: null })}
          options={[{ value: BACKLOG, label: "Backlog" }, ...sprintOrder(sprints).open.map(({ id, name }) => ({ value: id, label: name })), ...(sprint?.state === "completed" ? [{ value: sprint.id, label: `${sprint.name} (đã xong)` }] : [])]} />
      </div>
      {mine && task.status !== "done" && (task.assignees.length > 1 || mine.done) && (
        <Checkbox label="Tôi đã xong phần của mình" checked={mine.done} disabled={busy} onCheckedChange={(on) => void send("PUT", "/part", { done: on === true })} />
      )}
      {mine && !mine.done && task.status !== "done" && <MyTime hubTaskId={task.id} />}
      <dl className="grid gap-3 text-sm">
        {fact("Người làm", task.assignees.length ? (
          <ul className="grid gap-2">
            {task.assignees.map(({ userId, isPrimary, done }) => (
              <li key={userId} className="flex items-center gap-2">
                <Avatar name={nameIn(people, userId)} className="size-7 text-xs" />
                <span className="min-w-0 wrap-anywhere">{nameIn(people, userId)}{isPrimary && <span className="font-normal text-(--text-2)">, người chính</span>}{done && task.assignees.length > 1 && <span className="font-normal text-(--text-2)">, đã xong phần mình</span>}</span>
              </li>
            ))}
          </ul>
        ) : "Chưa giao ai")}
        {fact("Hạn", due ? `${showDate(due.date)}, ${due.time}` : "Chưa có")}
        {fact("Dự kiến làm", (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {planned ? spanText({ startOn: planned.from, endOn: planned.to }, localParts(now, timezone).date) : "Chưa xếp ngày"}
            <button type="button" onClick={() => setPlanning(true)} className="flex items-center rounded text-[0.8125rem] font-semibold text-(--glass-accent-ink) underline underline-offset-2 pointer-coarse:min-h-11">{planned ? "Đổi ngày" : "Xếp ngày"}<span className="sr-only"> dự kiến</span></button>
          </span>
        ))}
        {fact("Ưu tiên", PRIORITY[task.priority])}
        {fact("Ước lượng", task.estimatedMin ? showMinutes(task.estimatedMin) : "Chưa có")}
        {fact("Điểm", task.points ?? "Chưa có")}
        {fact("Nhãn", <TaskLabels {...{ task, work, parts }} />)}
      </dl>
      {task.description && <section><h3 className="text-[0.9375rem] font-bold">Mô tả</h3><LinkedText className="mt-1.5 text-sm">{task.description}</LinkedText></section>}
      {inside ? (
        <>
          <TaskDeps {...{ task, work, parts }} />
          <TaskSteps parts={parts} items={inside.checklist} />
          <Links docs={parts} to={`/hub-tasks/${task.id}/links`} links={inside.links} title="Liên kết" example="Ví dụ: Tài liệu MQTT" empty="Gắn tài liệu, bản vẽ hay mã nguồn để cả nhóm mở nhanh." />
          <Files title="File" docs={parts} to={`/hub-tasks/${task.id}/files`} files={inside.files} people={people} empty="PDF, Word, PowerPoint, Excel, ảnh hoặc file zip, mỗi file tối đa 25 MB." />
          <TaskComments parts={parts} comments={inside.comments} people={people} />
          <TaskHistory history={inside.history} />
        </>
      ) : <QueryState what="việc nhỏ và bình luận" error={parts.error} retry={parts.refetch} />}
      <PlannedSheet open={planning} onOpenChange={setPlanning} work={work} task={task} />
    </div>
  );
}
