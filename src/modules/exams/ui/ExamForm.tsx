"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import type { Clash } from "@/modules/calendar/domain";
import { useCalendarWrites } from "@/modules/calendar/eventQueries";
import { FormSheet, useSaved, type FormSheetProps } from "@/modules/calendar/ui/FormSheet";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Textarea } from "@/shared/ui/Textarea";
import { TimeField } from "@/shared/ui/TimeField";
import { toast } from "@/shared/ui/Toast";
import type { ExamDTO } from "../domain";
import { examInput, examProblems, readExam, type ExamValues } from "../form";
import { useExam, useNewestExam } from "../queries";

export interface ExamFormProps extends FormSheetProps {
  /** The exam to edit; the form loads it. Leave it out for a new one. */
  examId?: string;
  /** The subject that a new one has at first. */
  subjectId?: string;
}

/** Adds, edits or deletes an exam, on the page of the exams and in the calendar: the one place where its time can change. */
export const ExamForm = (props: ExamFormProps) => <OneExam key={props.examId ?? "new"} {...props} />;

function OneExam({ open, onOpenChange, examId, subjectId }: ExamFormProps) {
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const query = useExam(examId, open), exam = query.data ?? null, newest = useNewestExam();
  const subjects = useSubjects().data;
  const { changed: refresh } = useCalendarWrites(), { saved, finish } = useSaved({ open, onOpenChange });
  const [deleting, setDeleting] = useState(false);
  const form = useEditForm<ExamDTO & { warnings?: Clash[] }, ExamValues>({
    latest: exam,
    read: (record) => readExam(record, timezone, subjectId),
    check: (values) => examProblems(values, exam),
    send: (changed, values, opts) => examId ? api("PATCH", `/exams/${examId}`, examInput(changed), opts) : api("POST", "/exams", examInput(values), opts),
    reload: () => newest(examId!),
  });
  const { values, problems, set } = form;
  const choices = subjects?.filter(({ id, archivedAt }) => !archivedAt || id === values.subjectId) ?? [];

  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return onOpenChange(false);
    finish({ title: examId ? `Đã lưu “${result.saved.title}”` : `Đã thêm “${result.saved.title}”`, warnings: result.saved.warnings ?? [] });
  }
  return (
    <>
      <FormSheet {...{ open, onOpenChange, form, saved }} title={examId ? "Sửa lịch thi" : "Thêm lịch thi"} submit={examId ? "Lưu thay đổi" : "Lưu lịch thi"} onSubmit={() => void save()}
        description={examId ? "Trên lịch giờ thi luôn khóa. Đổi ngày giờ ở đây." : "Kỳ thi cũng hiện trên lịch."}
        loading={examId && !exam ? <LoadNote what="lịch thi" query={query} /> : undefined}>
        <Select label="Môn học" placeholder={exam ? "Chưa thuộc môn nào" : "Chọn môn"} value={values.subjectId} error={problems.subjectId} onValueChange={(id) => { if (id) set({ subjectId: id }); }}
          hint={subjects && !choices.length ? "Bạn chưa có môn nào. Hãy thêm môn ở trang Môn học trước." : undefined} disabled={subjects && !choices.length}
          options={choices.map(({ id, name }) => ({ value: id, label: name }))} />
        <Field label="Tên kỳ thi" autoComplete="off" maxLength={200} placeholder="Ví dụ: Thi cuối kỳ" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
        <DateField label="Ngày thi" {...{ today, weekStart }} value={values.start.date} error={problems["start.date"] ?? problems.start} onValueChange={(date) => set({ start: { ...values.start, date } })} />
        <div className="grid grid-cols-2 items-start gap-3">
          <TimeField label="Giờ thi" value={values.start.time} error={problems["start.time"]} onValueChange={(time) => set({ start: { ...values.start, time } })} />
          <Field label="Thời gian (phút)" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" value={values.durationMin} error={problems.durationMin} onChange={(e) => set({ durationMin: e.target.value })} />
        </div>
        <Field label="Địa điểm" autoComplete="off" maxLength={200} placeholder="Ví dụ: Phòng A101" value={values.location} error={problems.location} onChange={(e) => set({ location: e.target.value })} />
        <Textarea label="Ghi chú" maxLength={5000} placeholder="Ví dụ: được mang tài liệu" value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
        {examId && <div><Button variant="danger" onClick={() => setDeleting(true)}><Trash2 aria-hidden />Xóa kỳ thi</Button></div>}
      </FormSheet>
      {exam && (
        <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa kỳ thi này?" version={exam.version} description={`“${exam.title}” sẽ bị xóa khỏi Lịch thi và khỏi lịch, không khôi phục được.`}
          run={async (opts) => {
            await api("DELETE", `/exams/${exam.id}`, undefined, opts);
            form.reset();
            onOpenChange(false);
            refresh();
            toast({ title: `Đã xóa “${exam.title}”` });
          }}
          reload={() => newest(exam.id)} />
      )}
    </>
  );
}
