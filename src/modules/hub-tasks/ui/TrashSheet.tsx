"use client";

import { Trash2 } from "lucide-react";
import { useRef } from "react";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { useHubCommand } from "@/modules/hubs/ui/useHubCommand";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { HubTaskDTO, TrashedTaskDTO } from "../domain";
import { clip, useTrash } from "../queries";

/** The deleted tasks of a hub that can still come back. */
export function TrashSheet({ open, onOpenChange, hubId }: { open: boolean; onOpenChange: (open: boolean) => void; hubId: string }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Thùng rác của nhóm" description="Task bị xóa được giữ 30 ngày. Khôi phục thì nó về đúng chỗ cũ.">
      <Trashed hubId={hubId} />
    </Sheet>
  );
}

function Trashed({ hubId }: { hubId: string }) {
  const trash = useTrash(hubId, true), command = useHubCommand(), { when } = useClock(), box = useRef<HTMLDivElement>(null);
  useRowFocus(box);
  async function restore(task: TrashedTaskDTO) {
    if (await command.run<HubTaskDTO>("POST", `/hub-tasks/${task.id}/restore`)) toast({ title: `Đã khôi phục “${clip(task.title)}”`, tone: "success" });
  }
  return (
    <div ref={box} tabIndex={-1} className="grid gap-2 pb-2 outline-none">
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{command.failure}</p>
      {!trash.data ? <QueryState what="thùng rác" error={trash.error} retry={trash.refetch} />
        : !trash.data.length ? <EmptyState icon={<Trash2 />} title="Thùng rác trống" />
        : (
          <ul>
            {trash.data.map((task) => (
              <li key={task.id} data-row className="flex items-center gap-3 border-b border-(--separator) py-2 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-3 text-sm font-medium wrap-anywhere">{task.title}</p>
                  <p className="text-[0.8125rem] text-(--text-2)">Xóa hẳn lúc {when(task.purgeAfter)}</p>
                </div>
                <Button aria-label={`Khôi phục ${task.title}`} disabled={command.busy} onClick={() => void restore(task)}>Khôi phục</Button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
