"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { HUBS } from "@/modules/hubs/queries";
import { useTaskWrites } from "@/modules/tasks/queries";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import type { ModalProps } from "@/shared/ui/ModalPanel";
import { toast } from "@/shared/ui/Toast";
import type { FocusDTO } from "../domain";
import { FOCUS } from "../queries";
import { question } from "./Running";

/** Ticks what a finished session was for: the task, or the person's own part of a task of a hub. */
export function useDoneAnswer() {
  const { reload, move } = useTaskWrites(), cache = useQueryClient();
  const answer = async ({ taskId, hubTaskId, title }: FocusDTO) => {
    try {
      if (taskId) {
        const task = await reload(taskId); // ending the session has given it a new version
        if (task.status !== "completed") await move(task, "completed");
      } else if (hubTaskId) {
        await api("PUT", `/hub-tasks/${hubTaskId}/part`, { done: true });
        for (const queryKey of [HUBS, FOCUS, ["calendar"], ["time-blocks"]]) void cache.invalidateQueries({ queryKey });
        toast({ title: `Đã xong phần của bạn trong “${title}”`, tone: "success" });
      }
    } catch (error) {
      toast({ title: "Giờ học đã ghi, nhưng chưa đánh dấu xong được", description: messageOf(error), tone: "error" });
    }
  };
  /** Whether there is anything left to ask: a task can be ticked, or deleted, while the clock runs. */
  const stillOpen = async ({ taskId, hubTaskId }: FocusDTO) => (taskId ? reload(taskId).then(({ status }) => status !== "completed", () => false) : !!hubTaskId);
  return { answer, stillOpen };
}

/** After a session that ended before its time. Ending never ticks the task by itself. */
export function DoneQuestion({ session, open, onOpenChange, returnFocus }: { session: FocusDTO } & Pick<ModalProps, "open" | "onOpenChange" | "returnFocus">) {
  const { answer } = useDoneAnswer(), [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }} title={question(session)} description={session.title ?? undefined} returnFocus={returnFocus}
      footer={<>
        <Button disabled={busy} onClick={() => onOpenChange(false)}>Chưa xong</Button>
        <Button variant="primary" loading={busy} onClick={async () => { setBusy(true); await answer(session); setBusy(false); onOpenChange(false); }}>Xong rồi</Button>
      </>} />
  );
}
