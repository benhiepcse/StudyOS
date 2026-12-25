"use client";

import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { TaskDTO } from "../domain";
import { readTask, taskInput, taskProblems, type TaskValues } from "../form";
import { useTaskWrites } from "../queries";
import { TaskFields } from "./TaskFields";

/** Adds a task with everything it can have. `subjectId` is the subject that is chosen at first. */
export function TaskForm({ open, onOpenChange, subjectId }: { open: boolean; onOpenChange: (open: boolean) => void; subjectId?: string }) {
  const id = useId(), { timezone } = usePerson(), { refreshLists } = useTaskWrites();
  const form = useEditForm<TaskDTO, TaskValues>({
    latest: null,
    read: () => readTask(null, timezone, subjectId),
    check: (values) => taskProblems(values, true),
    send: (_, values, opts) => api("POST", "/tasks", taskInput(values, values, true), opts),
  });
  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    onOpenChange(false);
    void refreshLists();
    toast({ title: `Đã thêm “${result.saved.title}”`, tone: "success" });
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Thêm task" description="Chỉ cần tên. Phần còn lại điền sau cũng được."
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu task</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TaskFields task={null} values={form.values} problems={form.problems} set={form.set} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
