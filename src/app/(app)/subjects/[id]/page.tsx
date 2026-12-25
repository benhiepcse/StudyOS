import type { Metadata } from "next";
import { SubjectPage } from "@/modules/academic/ui/SubjectPage";
import { SubjectTimetable } from "@/modules/calendar/ui/SubjectTimetable";
import { SubjectExams } from "@/modules/exams/ui/SubjectExams";
import { SubjectGrades } from "@/modules/grades/ui/SubjectGrades";
import { SubjectTasks } from "@/modules/tasks/ui/SubjectTasks";

export const metadata: Metadata = { title: "Môn học · StudyOS" };

export default async function OneSubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SubjectPage id={id}>
      <div className="grid gap-4 lg:gap-6">
        <SubjectTimetable subjectId={id} />
        <SubjectTasks subjectId={id} />
        <SubjectExams subjectId={id} />
        <SubjectGrades subjectId={id} />
      </div>
    </SubjectPage>
  );
}
