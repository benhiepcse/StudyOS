"use client";

import { useId } from "react";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";

export interface RenameItemProps {
  /** What the item is called: "mục" or "việc nhỏ". */
  kind?: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  save: (title: string) => Promise<unknown>;
}

/** A new name for one item of a checklist. */
export function RenameItem({ kind = "mục", title, open, onOpenChange, save }: RenameItemProps) {
  const id = useId();
  // Checklist items have no version of their own: the last name wins, spec section 5.
  const form = useEditForm<{ version: number }, { title: string }>({
    latest: { version: 1 },
    read: () => ({ title }),
    check: (values) => ({ title: values.title.trim() ? undefined : `Nhập tên ${kind}.` }),
    send: async (_, values) => { await save(values.title); return { version: 1 }; },
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={`Đổi tên ${kind}`}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu tên</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if ((await form.save()) !== "failed") onOpenChange(false); }}>
        <Field label={`Tên ${kind}`} autoComplete="off" maxLength={200} value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Dialog>
  );
}
