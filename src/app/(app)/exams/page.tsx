import type { Metadata } from "next";
import { ExamsScreen } from "@/modules/exams/ui/ExamsScreen";

export const metadata: Metadata = { title: "Lịch thi · StudyOS" };

export default function ExamsPage() {
  return <ExamsScreen />;
}
