import type { Metadata } from "next";
import { SubjectPage } from "@/modules/academic/ui/SubjectPage";
import { SubjectTimetable } from "@/modules/calendar/ui/SubjectTimetable";
import { SubjectExams } from "@/modules/exams/ui/SubjectExams";
import { GradeTab } from "@/modules/grades/ui/GradeTab";
import { SubjectGrades } from "@/modules/grades/ui/SubjectGrades";
import { SubjectPlans } from "@/modules/study-plan/ui/SubjectPlans";
import { SubjectTasks } from "@/modules/tasks/ui/SubjectTasks";

export const metadata: Metadata = { title: "Môn học · StudyOS" };

export default async function OneSubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SubjectPage id={id} tasks={<SubjectTasks subjectId={id} />} grades={<GradeTab key={id} id={id} />}>
      <div className="grid gap-4 lg:gap-6">
        <SubjectPlans subjectId={id} />
        <SubjectTimetable subjectId={id} />
        <SubjectExams subjectId={id} />
        <SubjectGrades subjectId={id} />
      </div>
    </SubjectPage>
  );
}
