"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Select } from "@/shared/ui/Select";
import { Sheet } from "@/shared/ui/Sheet";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import { SEMESTERS, SUBJECTS } from "../queries";
import type { SubjectColor } from "../schema";
import type { SemesterDTO, SubjectDTO } from "../service";
import { ColorPicker, freeColor } from "./ColorPicker";

const NEW = "new";
type Values = { name: string; semesterId: string; newSemester: string; color: SubjectColor; notes: string };
const plain = (name: string) => name.normalize().trim();

export interface SubjectSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The one to edit, or null for a new one. */
  subject: SubjectDTO | null;
  subjects: SubjectDTO[];
  semesters: SemesterDTO[];
}

/** Adds or edits a subject. Without any semester yet, the form makes the first one along with the subject. What was typed
    stays when the sheet is closed by accident; Hủy throws it away. */
export function SubjectSheet({ open, onOpenChange, subject, subjects, semesters }: SubjectSheetProps) {
  const cache = useQueryClient(), id = useId();
  const form = useEditForm<SubjectDTO, Values>({
    latest: subject,
    read: (s) => ({
      name: s?.name ?? "", semesterId: s?.semesterId ?? semesters[0]?.id ?? NEW, newSemester: "",
      color: s?.color ?? freeColor(subjects.map(({ color }) => color)), notes: s?.notes ?? "",
    }),
    check: ({ name, semesterId, newSemester }) => ({
      name: name.trim() ? undefined : "Nhập tên môn học.",
      "newSemester.name": semesterId === NEW && !newSemester.trim() ? "Nhập tên học kỳ." : undefined,
    }),
    send: (changed, { name, semesterId, newSemester, color, notes }, opts) => subject
      ? api("PATCH", `/subjects/${subject.id}`, changed, opts)
      : api("POST", "/subjects", { name, color, notes, ...(semesterId === NEW ? { newSemester: { name: newSemester } } : { semesterId }) }, opts),
    reload: async () => {
      const newest = await api<SubjectDTO>("GET", `/subjects/${subject!.id}`);
      cache.setQueryData<SubjectDTO[]>(SUBJECTS, (list) => list?.map((s) => (s.id === newest.id ? newest : s)));
      return newest;
    },
  });
  const { values, problems, set } = form;
  const typedNew = values.semesterId === NEW;
  const reused = typedNew ? semesters.find(({ name }) => name === plain(values.newSemester)) : undefined;

  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    const { saved } = result;
    cache.setQueryData<SubjectDTO[]>(SUBJECTS, (list) => list && (subject ? list.map((s) => (s.id === saved.id ? saved : s)) : [...list, saved]));
    void cache.invalidateQueries({ queryKey: SUBJECTS });
    if (typedNew) void cache.invalidateQueries({ queryKey: SEMESTERS });
    toast({ title: subject ? "Đã lưu môn học" : `Đã thêm môn “${saved.name}”`, description: reused && `Môn nằm trong học kỳ có sẵn “${reused.name}”.`, tone: "success" });
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={subject ? "Sửa môn học" : "Thêm môn học"}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{subject ? "Lưu thay đổi" : "Thêm môn"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên môn" autoComplete="off" maxLength={120} placeholder="Ví dụ: Toán cao cấp" value={values.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
        {semesters.length > 0 && (
          <Select label="Học kỳ" value={values.semesterId} error={problems.semesterId} onValueChange={(semesterId) => set({ semesterId })}
            options={[...semesters.map(({ id, name }) => ({ value: id, label: name })), ...(subject ? [] : [{ value: NEW, label: "Học kỳ mới…" }])]} />
        )}
        {typedNew && (
          <Field label={semesters.length ? "Tên học kỳ mới" : "Học kỳ"} autoComplete="off" maxLength={80} placeholder="Ví dụ: Học kỳ 1, 2026–2027" value={values.newSemester}
            error={problems["newSemester.name"]} hint={reused && "Bạn đã có học kỳ này. Môn sẽ được thêm vào đó."} onChange={(e) => set({ newSemester: e.target.value })} />
        )}
        <ColorPicker value={values.color} onValueChange={(color) => set({ color })} />
        <Textarea label="Ghi chú" maxLength={5000} placeholder="Ví dụ: giữa kỳ 40%, cuối kỳ 60%" value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
