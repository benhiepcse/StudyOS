"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { bodyOf, type NoteDTO } from "@/modules/notes/domain";
import { useNoteWrites } from "@/modules/notes/queries";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Segmented } from "@/shared/ui/Segmented";
import { Sheet } from "@/shared/ui/Sheet";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import { useTaskWrites } from "../queries";
import { useTaskSteps } from "./useTaskSteps";

const KINDS = [{ value: "task" as const, label: "Task" }, { value: "note" as const, label: "Ghi chú" }];

/** The button that is on every screen: a name and Enter make a task, or some lines a note. */
export function QuickAdd() {
  const [open, setOpen] = useState(false), [kind, setKind] = useState<"task" | "note">("task");
  const id = useId(), { refreshLists } = useTaskWrites(), { put } = useNoteWrites();
  const task = useTaskSteps({
    open,
    onClose: () => setOpen(false),
    onSaved: ({ title }, moved) => {
      setOpen(false);
      void refreshLists();
      toast({ title: `Đã thêm “${title}”`, description: moved ?? "Xem ở trang Task.", tone: "success" });
    },
  });
  const note = useEditForm<NoteDTO, { text: string }>({
    latest: null,
    read: () => ({ text: "" }),
    check: ({ text }) => ({ text: text.trim() ? undefined : "Viết gì đó trước đã." }),
    send: (_, { text }, opts) => api("POST", "/notes", { body: bodyOf(text) }, opts),
  });
  const saving = task.saving || note.saving, writing = kind === "note";
  async function saveNote() {
    const result = await note.save();
    if (typeof result === "string") return;
    setOpen(false);
    put(result.saved);
    toast({ title: `Đã ghi “${result.saved.title}”`, description: "Xem ở trang Ghi chú.", tone: "success" });
  }
  return (
    <>
      <IconButton label="Thêm nhanh" size="touch" onClick={() => setOpen(true)}><Plus aria-hidden /></IconButton>
      <Sheet open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }} title="Thêm nhanh" description={writing ? "Dòng đầu là tên của ghi chú." : task.description}
        footer={writing ? <Button variant="primary" type="submit" form={id} loading={note.saving}>Lưu ghi chú</Button> : task.footer}>
        {(writing || task.atStart) && <Segmented label="Thêm gì" options={KINDS} value={kind} onValueChange={setKind} />}
        {writing ? (
          <form ref={note.formRef} id={id} noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void saveNote(); }}>
            <Textarea data-first-focus label="Nội dung" rows={5} maxLength={20_000} value={note.values.text} error={note.problems.text} onChange={(e) => note.set({ text: e.target.value })} />
            <FormNotes form={note} />
          </form>
        ) : task.body}
      </Sheet>
    </>
  );
}
