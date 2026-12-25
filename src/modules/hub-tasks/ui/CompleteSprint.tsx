"use client";

import { useState } from "react";
import { ConfirmCommand } from "@/modules/hubs/ui/ConfirmCommand";
import { RadioList } from "@/shared/ui/RadioList";
import { toast } from "@/shared/ui/Toast";
import type { SprintDTO } from "../domain";
import { BACKLOG, sprintCounts, sprintOrder } from "../plan";
import type { HubWork } from "../queries";

/** Ends the running sprint, and asks where the unfinished work goes. */
export function CompleteSprint({ open, onOpenChange, sprint, work }: { open: boolean; onOpenChange: (open: boolean) => void; sprint: SprintDTO; work: HubWork }) {
  const { tasks, sprints } = work.data!, { total, done } = sprintCounts(sprint, tasks), left = total - done;
  const targets = sprintOrder(sprints).open.filter(({ id }) => id !== sprint.id);
  const [chosen, setChosen] = useState(BACKLOG);
  const to = targets.some(({ id }) => id === chosen) ? chosen : BACKLOG; // the sprint can be gone by now
  return (
    <ConfirmCommand<SprintDTO> open={open} onOpenChange={onOpenChange} title={`Kết thúc “${sprint.name}”?`} action="Kết thúc Sprint"
      description={left ? `${done} việc đã xong, ${left} việc chưa xong. Việc chưa xong đi đâu?` : total ? "Mọi việc trong Sprint đã xong." : "Sprint này chưa có việc nào."}
      request={{ method: "POST", path: `/sprints/${sprint.id}/complete`, body: { moveTo: to === BACKLOG ? null : to } }}
      onDone={() => {
        void work.refresh().catch(() => {});
        toast({ title: `Đã kết thúc “${sprint.name}”`, tone: "success" });
      }}>
      {left > 0 && <RadioList label="Việc chưa xong đi đâu" value={to} onValueChange={setChosen} options={[{ value: BACKLOG, label: "Backlog", hint: "Chọn lại sau" }, ...targets.map(({ id, name }) => ({ value: id, label: name }))]} />}
    </ConfirmCommand>
  );
}
