"use client";

import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/Toast";
import { useTaskWrites } from "../queries";
import { useTaskSteps } from "./useTaskSteps";

/** Adds a task, step by step. `subjectId` is what is chosen at first. */
export function TaskForm({ open, onOpenChange, subjectId }: { open: boolean; onOpenChange: (open: boolean) => void; subjectId?: string }) {
  const { refreshLists } = useTaskWrites();
  const { saving, description, body, footer } = useTaskSteps({
    open, subjectId,
    onClose: () => onOpenChange(false),
    onSaved: ({ title }, moved) => {
      onOpenChange(false);
      void refreshLists();
      toast({ title: `Đã thêm “${title}”`, description: moved, tone: "success" });
    },
  });
  return <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }} title="Thêm task" description={description} footer={footer}>{body}</Sheet>;
}
