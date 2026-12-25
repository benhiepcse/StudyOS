"use client";

import { BookOpen, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useSemesters, useSubjects } from "@/modules/academic/queries";
import type { SubjectDTO } from "@/modules/academic/service";
import { SubjectIcon } from "@/modules/academic/ui/SubjectIcon";
import { messageOf } from "@/shared/http/problems";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import type { GradeSummaryDTO } from "../domain";
import { brief } from "../form";
import { useGradeList } from "../queries";
import { Score } from "./Score";

/** /grades: every subject with its final score, by semester. Finished ones are often archived, so those are here as well. */
export function GradesScreen() {
  const subjects = useSubjects(), semesters = useSemesters(), grades = useGradeList();
  const all = [subjects, semesters, grades], problem = all.find(({ data, error }) => !data && error)?.error, old = all.find(({ error }) => error)?.error;
  const ready = subjects.data && semesters.data && grades.data;
  return (
    <>
      <PageHeader title="Điểm" />
      <ScrollPanel material="dense" label="Bảng điểm">
        {problem ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được điểm" description={messageOf(problem)} action={<Button onClick={() => all.forEach((query) => void query.refetch())}>Thử lại</Button>} />
        ) : !ready ? (
          <div role="status" aria-busy="true" aria-label="Đang tải điểm" className="grid gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 rounded-2xl" />)}</div>
        ) : subjects.data!.length === 0 ? (
          <EmptyState icon={<BookOpen />} title="Chưa có môn học nào" description="Thêm môn học trước, rồi nhập điểm của môn ở đây." action={<ButtonLink href="/subjects">Mở trang Môn học</ButtonLink>} />
        ) : (
          <div className="grid gap-7">
            {old && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Điểm có thể đã cũ. {messageOf(old)}</p>}
            {semesters.data!.map(({ id, name }) => ({ id, name, own: subjects.data!.filter((subject) => subject.semesterId === id) })).filter(({ own }) => own.length).map(({ id, name, own }) => (
              <section key={id} aria-labelledby={`grades-${id}`}>
                <h2 id={`grades-${id}`} className="mb-1 text-base font-bold wrap-anywhere">{name}</h2>
                <ul>{own.map((subject) => <Row key={subject.id} subject={subject} grades={grades.data!.find(({ subjectId }) => subjectId === subject.id)} />)}</ul>
              </section>
            ))}
          </div>
        )}
      </ScrollPanel>
    </>
  );
}

function Row({ subject, grades }: { subject: SubjectDTO; grades?: GradeSummaryDTO }) {
  const result = grades?.result ?? null;
  return (
    <li className="border-b border-(--grid-line) last:border-0">
      <Link href={`/grades/${subject.id}`} className="-mx-2 flex min-h-16 items-center gap-3 rounded-xl px-2 py-2 -outline-offset-2 hover:bg-(--flat-chip)">
        <SubjectIcon color={subject.color} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
          <span className="min-w-0 flex-[1_1_180px]">
            <span className="block text-[15px] leading-5 font-semibold wrap-anywhere">{subject.name}</span>
            {subject.archivedAt && <span className="block text-[13px] text-(--text-2)">Đã lưu trữ</span>}
          </span>
          <span className="min-w-0 sm:text-right">
            {result?.state === "final" ? <Score score={result.score} band={result.band} /> : <span className="block text-[13px] text-(--text-2)">{brief(result)}</span>}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-(--text-2)" />
      </Link>
    </li>
  );
}
