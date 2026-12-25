"use client";

import type { RefObject } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { toast } from "@/shared/ui/Toast";
import type { HubTaskDTO } from "../domain";
import { clip, type HubWork } from "../queries";

/** Puts a task in the trash of the hub. */
export function DeleteHubTask({ task, work, open, onOpenChange, returnFocus, onDeleted }: {
  task: HubTaskDTO; work: HubWork; open: boolean; onOpenChange: (open: boolean) => void; returnFocus?: RefObject<HTMLElement | null>; onDeleted?: () => void;
}) {
  async function undo() {
    try {
      work.put(await api<HubTaskDTO>("POST", `/hub-tasks/${task.id}/restore`));
      toast({ title: `Đã khôi phục “${clip(task.title)}”`, tone: "success" });
    } catch (error) {
      toast({ title: "Chưa khôi phục được", description: messageOf(error), tone: "error" });
    }
  }
  return (
    // The key: another task must not get the save key or the failure of the one before.
    <ConfirmDelete key={task.id} {...{ open, onOpenChange, returnFocus }} title="Bỏ task này vào thùng rác?" version={task.version}
      description={`“${clip(task.title, 120)}” biến mất với cả nhóm. Trong 30 ngày, ai cũng khôi phục được ở Tùy chọn khác, Thùng rác.`}
      run={async (opts) => {
        await api("DELETE", `/hub-tasks/${task.id}`, undefined, opts);
        onDeleted?.();
        await work.refresh().catch(() => {});
        toast({ title: `Đã bỏ “${clip(task.title)}” vào thùng rác`, action: { label: "Hoàn tác", onClick: () => void undo() } });
      }}
      reload={() => work.newestTask(task.id)} />
  );
}
