import type { Metadata } from "next";
import { SubjectGrid } from "@/modules/academic/ui/SubjectGrid";

export const metadata: Metadata = { title: "Môn học · StudyOS" };

export default function SubjectsPage() {
  return <SubjectGrid />;
}
