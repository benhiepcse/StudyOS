"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { toast } from "@/shared/ui/Toast";
import { SEMESTERS } from "../queries";
import type { SemesterDTO } from "../service";

/** Adds or renames a semester, which has only a name. */
export function SemesterDialog({ open, onOpenChange, semester }: { open: boolean; onOpenChange: (open: boolean) => void; semester: SemesterDTO | null }) {
  const cache = useQueryClient(), id = useId();
  const form = useEditForm<SemesterDTO, { name: string }>({
    latest: semester,
    read: (s) => ({ name: s?.name ?? "" }),
    check: ({ name }) => ({ name: name.trim() ? undefined : "Nhập tên học kỳ." }),
    send: (_, values, opts) => (semester ? api("PATCH", `/semesters/${semester.id}`, values, opts) : api("POST", "/semesters", values, opts)),
    reload: async () => {
      const newest = await api<SemesterDTO>("GET", `/semesters/${semester!.id}`);
      cache.setQueryData<SemesterDTO[]>(SEMESTERS, (list) => list?.map((s) => (s.id === newest.id ? newest : s)));
      return newest;
    },
  });
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    cache.setQueryData<SemesterDTO[]>(SEMESTERS, (list) => list && (semester ? list.map((s) => (s.id === result.saved.id ? result.saved : s)) : [result.saved, ...list]));
    void cache.invalidateQueries({ queryKey: SEMESTERS });
    toast({ title: semester ? "Đã đổi tên học kỳ" : "Đã thêm học kỳ", tone: "success" });
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={semester ? "Đổi tên học kỳ" : "Thêm học kỳ"}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{semester ? "Lưu tên" : "Thêm học kỳ"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên học kỳ" autoComplete="off" maxLength={80} placeholder="Ví dụ: Học kỳ 1, 2026–2027" value={form.values.name} error={form.problems.name}
          onChange={(e) => form.set({ name: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Dialog>
  );
}
