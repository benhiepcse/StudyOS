"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/Toast";
import type { TaskDTO } from "../domain";
import { useTaskWrites } from "../queries";

/** The button that is on every screen: a name and Enter put a task in the Inbox. */
export function QuickAdd() {
  const [open, setOpen] = useState(false);
  const id = useId(), { refreshLists } = useTaskWrites();
  const form = useEditForm<TaskDTO, { title: string }>({
    latest: null,
    read: () => ({ title: "" }),
    check: ({ title }) => ({ title: title.trim() ? undefined : "Nhập tên task." }),
    send: (_, values, opts) => api("POST", "/tasks", values, opts),
  });
  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    setOpen(false);
    void refreshLists();
    toast({ title: `Đã thêm “${result.saved.title}”`, description: "Task nằm trong Inbox.", tone: "success" });
  }
  return (
    <>
      <IconButton label="Thêm nhanh" size="touch" onClick={() => setOpen(true)}><Plus aria-hidden /></IconButton>
      <Sheet open={open} onOpenChange={(next) => { if (!form.saving) setOpen(next); }} title="Thêm nhanh"
        footer={<Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu vào Inbox</Button>}>
        <form ref={form.formRef} id={id} noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Tên task" autoComplete="off" enterKeyHint="done" maxLength={200} placeholder="Ví dụ: Hỏi thầy về đề tài" value={form.values.title} error={form.problems.title}
            onChange={(e) => form.set({ title: e.target.value })} />
          <FormNotes form={form} />
        </form>
      </Sheet>
    </>
  );
}
