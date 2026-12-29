"use client";

import { GraduationCap, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { messageOf } from "@/shared/http/problems";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { ExamDTO } from "../domain";
import { splitExams } from "../form";
import { useExams } from "../queries";
import { ExamCard } from "./ExamCard";
import { ExamForm } from "./ExamForm";

/** /exams: the closest exam first, and those that are over on their own. `?exam=<id>` opens the form of that one. */
export function ExamsScreen() {
  const linked = useSearchParams().get("exam") ?? undefined;
  const query = useExams(), subjects = useSubjects().data, { timezone } = usePerson(), now = useNow();
  // The form that was opened last stays, with what was typed in it.
  const [examId, setExamId] = useState(linked), [open, setOpen] = useState(linked !== undefined);
  const show = (id?: string) => { setExamId(id); setOpen(true); };
  function change(next: boolean) {
    setOpen(next);
    if (!next && linked) window.history.replaceState(null, "", "/exams");
  }

  const { coming, past } = splitExams(query.data ?? [], now);
  const cards = (exams: ExamDTO[]) => (
    <ul className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
      {exams.map((exam) => <li key={exam.id}><ExamCard {...{ exam, now, timezone }} subject={subjects?.find(({ id }) => id === exam.subjectId)} onOpen={() => show(exam.id)} /></li>)}
    </ul>
  );
  return (
    <>
      <PageHeader title="Lịch thi" actions={<Button data-guide-id="exam-add" variant="primary" onClick={() => show()}><Plus aria-hidden />Thêm lịch thi</Button>} />
      <ScrollPanel below="actions" label="Danh sách lịch thi">
        {!query.data ? <LoadNote what="lịch thi" query={query} /> : (
          <div className="grid gap-7">
            {query.error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Danh sách có thể đã cũ. {messageOf(query.error)}</p>}
            {coming.length ? <section aria-label="Sắp thi">{cards(coming)}</section> : (
              <EmptyState icon={<GraduationCap />} title={past.length ? "Không còn kỳ thi nào sắp tới" : "Chưa có lịch thi nào"} description="Thêm ngày thi để thấy còn bao nhiêu ngày. Kỳ thi cũng hiện trên lịch."
                action={<Button onClick={() => show()}>Thêm lịch thi</Button>} />
            )}
            {past.length > 0 && (
              <section aria-labelledby="past-exams">
                <h2 id="past-exams" className="mb-2 text-base font-bold">Đã thi</h2>
                {cards(past)}
              </section>
            )}
          </div>
        )}
      </ScrollPanel>
      <ExamForm open={open} onOpenChange={change} examId={examId} />
    </>
  );
}
