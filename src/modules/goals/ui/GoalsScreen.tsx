"use client";

import { Plus, Target } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { GoalDTO } from "../domain";
import { useGoals, useGoalWrites } from "../queries";
import { FinishedGoal, GoalCard } from "./GoalCard";
import { GoalForm } from "./GoalForm";

/** /goals: by deadline, and the finished ones on their own. `?goal=<id>` opens a finished one. */
export function GoalsScreen() {
  const query = useGoals(), goals = query.data, subjects = useSubjects().data, { refresh, reload } = useGoalWrites();
  const { timezone } = usePerson(), now = useNow(), today = localParts(now, timezone).date;
  const router = useRouter(), asked = useSearchParams(), linked = asked.get("goal"), wantsNew = asked.get("new") !== null;
  const panel = useRef<HTMLDivElement>(null);
  useRowFocus(panel);
  // The form that was opened last stays, with what was typed in it.
  const [goalId, setGoalId] = useState<string>(), [open, setOpen] = useState(false);
  const show = (id?: string) => { setGoalId(id); setOpen(true); };
  useEffect(() => {
    if (!wantsNew) return;
    show();
    window.history.replaceState(null, "", "/goals");
  }, [wantsNew]);
  const [deleting, setDeleting] = useState<{ goal: GoalDTO; open: boolean } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);

  // A goal finishes by the tick of its last task, here or on another device, and then leaves the list.
  const running = useRef<Set<string>>(undefined);
  useEffect(() => {
    if (!goals) return;
    for (const { id, title, finished } of goals) {
      if (finished && running.current?.has(id)) toast({ title: `Đã hoàn thành mục tiêu “${title}”`, tone: "success", action: { label: "Xem lại", onClick: () => router.push(`/goals?goal=${id}`) } });
    }
    running.current = new Set(goals.filter(({ finished }) => !finished).map(({ id }) => id));
  }, [goals, router]);
  useEffect(() => {
    if (!linked || !goals) return;
    setOpened(linked);
    document.getElementById(`finished-${linked}`)?.focus();
    window.history.replaceState(null, "", "/goals"); // so that the same link works again
  }, [linked, goals]);

  const current = goals?.filter(({ finished }) => !finished) ?? [], finished = goals?.filter((goal) => goal.finished) ?? [];
  const props = (goal: GoalDTO) => ({ goal, subjects, now, timezone, onEdit: () => show(goal.id), onDelete: () => setDeleting({ goal, open: true }) });
  // The newest version, after a conflict.
  const target = deleting && (goals?.find(({ id }) => id === deleting.goal.id) ?? deleting.goal);
  return (
    <>
      <PageHeader title="Mục tiêu" actions={<Button data-guide-id="goal-add" variant="primary" onClick={() => show()}><Plus aria-hidden />Thêm mục tiêu</Button>} />
      <ScrollPanel ref={panel} below="actions" label="Danh sách mục tiêu">
        {!goals ? <LoadNote what="mục tiêu" query={query} /> : (
          <div className="grid gap-7">
            {query.error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Danh sách có thể đã cũ. {messageOf(query.error)}</p>}
            {current.length ? <div className="grid items-start gap-3 lg:grid-cols-2">{current.map((goal) => <GoalCard key={goal.id} {...props(goal)} today={today} />)}</div> : (
              <EmptyState icon={<Target />} title={finished.length ? "Không còn mục tiêu nào đang làm" : "Chưa có mục tiêu nào"} description="Đặt mục tiêu cho tuần, tháng hoặc năm, rồi chọn các task phải xong."
                action={<Button onClick={() => show()}>Thêm mục tiêu</Button>} />
            )}
            {finished.length > 0 && (
              <section aria-labelledby="finished-goals">
                <h2 id="finished-goals" className="mb-2 text-base font-bold">Đã hoàn thành</h2>
                <ul className="grid gap-3">
                  {finished.map((goal) => <FinishedGoal key={goal.id} {...props(goal)} open={opened === goal.id} onOpenChange={(next) => setOpened(next ? goal.id : null)} />)}
                </ul>
              </section>
            )}
          </div>
        )}
      </ScrollPanel>
      <GoalForm open={open} onOpenChange={setOpen} goalId={goalId} />
      {target && (
        <ConfirmDelete key={target.id} open={deleting.open} onOpenChange={(next) => setDeleting({ goal: target, open: next })} returnFocus={panel} title="Xóa mục tiêu này?" version={target.version}
          description={`“${target.title}” sẽ bị xóa, không khôi phục được. Các task của mục tiêu vẫn còn.`}
          run={async (opts) => {
            await api("DELETE", `/goals/${target.id}`, undefined, opts);
            void refresh();
            toast({ title: `Đã xóa mục tiêu “${target.title}”` });
          }}
          reload={async () => { await reload(target.id); await refresh(); }} />
      )}
    </>
  );
}
