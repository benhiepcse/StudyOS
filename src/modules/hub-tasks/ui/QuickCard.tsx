"use client";

import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import type { HubTaskDTO, HubTaskStatus } from "../domain";
import type { HubWork } from "../queries";

/** A name and Enter put a task in this column or sprint; the field stays for the next one. */
export function QuickCard({ work, sprintId, status = "todo", onAdded, onClose }: {
  work: HubWork; sprintId: string | null; status?: HubTaskStatus; onAdded: (task: HubTaskDTO) => void; onClose: () => void;
}) {
  const form = useEditForm<HubTaskDTO, { title: string }>({
    latest: null,
    read: () => ({ title: "" }),
    check: ({ title }) => ({ title: title.trim() ? undefined : "Nhập tên task." }),
    send: (_, values, opts) => api("POST", `/hubs/${work.hubId}/tasks`, { ...values, sprintId }, opts),
  });
  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    work.put(result.saved);
    // A new task always starts in the first column, so for another one it takes a second command.
    if (status !== "todo" && !await work.move(result.saved, { status, before: null })) return;
    onAdded({ ...result.saved, status });
  }
  return (
    <form ref={form.formRef} noValidate className="grid gap-2 rounded-2xl bg-(--flat-chip) p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}
      onKeyDown={(e) => { if (e.key === "Escape" && !form.saving) onClose(); }}>
      <Field autoFocus label="Tên task mới" autoComplete="off" enterKeyHint="done" maxLength={200} value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
      <FormNotes form={form} />
      <div className="flex justify-end gap-2">
        <Button disabled={form.saving} onClick={onClose}>Đóng</Button>
        <Button type="submit" variant="primary" loading={form.saving}>Thêm</Button>
      </div>
    </form>
  );
}
