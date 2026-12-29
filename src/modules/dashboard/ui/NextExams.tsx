import { GraduationCap } from "lucide-react";
import type { SubjectDTO } from "@/modules/academic/service";
import type { ExamDTO } from "@/modules/exams/domain";
import { countdown } from "@/modules/exams/form";
import { localParts, showDate } from "@/shared/time/local";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { usePerson } from "@/shared/ui/shell/Shell";

/** The next exams, with how long there is until each. */
export function NextExams({ exams, subjects, now }: { exams: ExamDTO[]; subjects: SubjectDTO[] | undefined; now: number }) {
  const { timezone } = usePerson();
  return (
    <Card aria-labelledby="next-exams">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="next-exams" className="text-lg leading-7 font-bold">Kỳ thi sắp tới</h2>
        <ButtonLink href="/exams">Lịch thi</ButtonLink>
      </div>
      {exams.length ? (
        <ul>
          {exams.map((exam) => {
            const { date, time } = localParts(exam.startAt, timezone), subject = subjects?.find(({ id }) => id === exam.subjectId);
            return (
              <li key={exam.id} className="flex items-center gap-3 border-b border-(--separator) py-2.5 last:border-0">
                <span aria-hidden className="tile grid size-9 shrink-0 place-items-center rounded-[10px] text-(--on-module) [&_svg]:size-[18px]" style={{ backgroundColor: `var(--mod-${subject?.color ?? "exams"})` }}><GraduationCap /></span>
                <div className="min-w-0 flex-1">
                  <span className="block text-[0.9375rem] leading-5 font-medium wrap-anywhere">{exam.title}</span>
                  <span className="block text-[0.8125rem] text-(--text-2)">{[subject?.name, `${time}, ${showDate(date)}`].filter(Boolean).join(" · ")}</span>
                </div>
                <span className="shrink-0 rounded-full bg-(--flat-chip) px-3 py-1 text-[0.8125rem] font-semibold">{countdown(exam, now, timezone).label}</span>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={<GraduationCap />} title="Chưa có kỳ thi nào" description="Thêm ở trang Lịch thi để thấy còn bao nhiêu ngày." />}
    </Card>
  );
}
