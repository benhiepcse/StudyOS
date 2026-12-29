"use client";

import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { HubTaskDTO } from "../domain";
import { hubTaskInput, hubTaskProblems, readHubTask, type HubTaskValues } from "../form";
import type { HubWork } from "../queries";
import { HubTaskFields } from "./HubTaskFields";

/** Adds a task with everything it can have. `sprint` is the one that is chosen at first. What was typed stays when the sheet is
    closed by accident; Hủy throws it away. */
export function HubTaskForm({ open, onOpenChange, work, sprint, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; work: HubWork; sprint: string; onAdded: (task: HubTaskDTO) => void }) {
  const id = useId(), { timezone } = usePerson();
  const form = useEditForm<HubTaskDTO, HubTaskValues>({
    latest: null,
    read: () => readHubTask(null, timezone, sprint),
    check: hubTaskProblems,
    send: (_, values, opts) => api("POST", `/hubs/${work.hubId}/tasks`, hubTaskInput(values, true), opts),
  });
  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    onOpenChange(false);
    work.put(result.saved);
    onAdded(result.saved);
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Thêm task cho nhóm" description="Chỉ cần tên. Phần còn lại điền sau cũng được."
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu task</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <HubTaskFields task={null} members={work.members} sprints={work.data?.sprints ?? []} busy={work.busy} values={form.values} problems={form.problems} set={form.set} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
