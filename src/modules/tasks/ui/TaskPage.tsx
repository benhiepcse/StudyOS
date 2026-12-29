"use client";

import { ChevronLeft, CircleAlert, Play, SearchX, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStudyNow } from "@/modules/focus/queries";
import { DoSoon } from "@/modules/scheduling/ui/DoSoon";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Progress } from "@/shared/ui/Progress";
import { Select } from "@/shared/ui/Select";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import type { TaskDTO, TaskStatus } from "../domain";
import { readTask, taskInput, taskProblems, type TaskValues } from "../form";
import { inOrder, STATUS_NAMES, useTask, useTaskWrites } from "../queries";
import { Checklist } from "./Checklist";
import { DeleteTask } from "./DeleteTask";
import { TaskFields } from "./TaskFields";
import { nextStatuses } from "./TaskRow";

const Back = () => <ButtonLink href="/tasks"><ChevronLeft aria-hidden />Tất cả task</ButtonLink>;

/** /tasks/:id */
export function TaskPage({ id }: { id: string }) {
  const { data: task, error, refetch } = useTask(id);
  const gone = isCode(error, "NOT_FOUND");
  if (task) return <Loaded key={task.id} task={task} gone={gone} />;
  if (gone) return <Gone />;
  return (
    <>
      <PageHeader title="Task" actions={<Back />} />
      <Card>
        {error ? <EmptyState icon={<CircleAlert />} title="Chưa tải được task" description={messageOf(error)} action={<Button onClick={() => void refetch()}>Thử lại</Button>} />
          : <div role="status" aria-busy="true" aria-label="Đang tải task" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>}
      </Card>
    </>
  );
}

const Gone = () => (
  <>
    <PageHeader title="Task" actions={<Back />} />
    <Card><EmptyState icon={<SearchX />} title="Không tìm thấy task này" description="Task có thể đã bị xóa ở nơi khác." /></Card>
  </>
);

function Loaded({ task, gone }: { task: TaskDTO; gone: boolean }) {
  const router = useRouter(), { timezone } = usePerson(), { study, starting } = useStudyNow();
  const [deleting, setDeleting] = useState(false);
  const [moving, setMoving] = useState<TaskStatus | null>(null);
  const [note, setNote] = useState("");
  // Ticks and status changes of this page raise the version too, and the form has to go along with them.
  const writes = useTaskWrites((next) => form.follow(next));
  const form = useEditForm<TaskDTO, TaskValues>({
    latest: task,
    read: (record) => readTask(record, timezone),
    check: taskProblems,
    before: () => inOrder(task.id, async () => {}),
    send: (changed, values, opts) => inOrder(task.id, () => api("PATCH", `/tasks/${task.id}`, taskInput(changed, values, false), opts)),
    reload: () => writes.reload(task.id),
  });

  useLeaveGuard(form.dirty && !gone);

  async function save() {
    setNote("");
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return setNote("Không có gì thay đổi.");
    writes.put(result.saved);
    void writes.refreshLists();
    setNote("Đã lưu.");
  }
  async function move(to: TaskStatus) {
    setMoving(to);
    await writes.move(task, to);
    setMoving(null);
  }
  // Deleted elsewhere. What is typed stays on the screen, so that it can be copied; saving then says what happened.
  if (gone && !form.dirty) return <Gone />;
  const status = moving ?? task.status;
  return (
    <>
      <PageHeader title={task.title} actions={<><Back />{status !== "completed" && <><Button loading={starting} onClick={() => void study(`task:${task.id}`)}><Play aria-hidden />Học ngay</Button><DoSoon task={{ taskId: task.id }} /></>}<Button variant="danger" onClick={() => setDeleting(true)}><Trash2 aria-hidden />Xóa</Button></>} />
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] lg:gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)]">
        <Card aria-label="Chi tiết task" className="lg:order-1">
          <form ref={form.formRef} noValidate aria-label="Chi tiết task" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <TaskFields task={task} values={form.values} problems={form.problems} set={(changes) => { setNote(""); form.set(changes); }} />
            <FormNotes form={form} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" variant="primary" loading={form.saving}>Lưu thay đổi</Button>
              <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
            </div>
          </form>
        </Card>
        <div className="grid gap-4 max-lg:-order-1 lg:order-2 lg:gap-6">
          <Card aria-label="Trạng thái" className="grid gap-4">
            <Select label="Trạng thái" value={status} disabled={moving !== null} onValueChange={(to) => void move(to as TaskStatus)}
              options={[task.status, ...nextStatuses(task)].map((value) => ({ value, label: STATUS_NAMES[value] }))} />
            <Progress label="Tiến độ" value={status === "completed" ? 100 : task.progressPct} />
          </Card>
          <Checklist task={task} write={writes.checklist} reload={() => writes.reload(task.id)} />
        </div>
      </div>
      <DeleteTask task={task} open={deleting} onOpenChange={setDeleting} onDeleted={() => router.push("/tasks")} />
    </>
  );
}
