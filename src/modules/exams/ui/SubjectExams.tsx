"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { usePerson } from "@/shared/ui/shell/Shell";
import { splitExams } from "../form";
import { useExams } from "../queries";
import { ExamCard } from "./ExamCard";
import { ExamForm } from "./ExamForm";

/** The exams of one subject that are still to come, for the page of that subject. */
export function SubjectExams({ subjectId }: { subjectId: string }) {
  const query = useExams(), { timezone } = usePerson(), now = useNow();
  const [examId, setExamId] = useState<string>(), [open, setOpen] = useState(false);
  const show = (id?: string) => { setExamId(id); setOpen(true); };
  const { coming } = splitExams(query.data?.filter((exam) => exam.subjectId === subjectId) ?? [], now);
  return (
    <Card aria-labelledby="subject-exams">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="subject-exams" className="text-lg leading-7 font-bold">Lịch thi</h2>
        <Button onClick={() => show()}><Plus aria-hidden />Thêm lịch thi</Button>
      </div>
      {!query.data ? <LoadNote what="lịch thi" query={query} />
        : coming.length ? <ul className="grid gap-3">{coming.map((exam) => <li key={exam.id}><ExamCard {...{ exam, now, timezone }} onOpen={() => show(exam.id)} /></li>)}</ul>
        : <p className="py-2 text-sm text-(--text-2)">Môn này chưa có kỳ thi nào sắp tới.</p>}
      <ExamForm {...{ open, examId, subjectId }} onOpenChange={setOpen} />
    </Card>
  );
}
