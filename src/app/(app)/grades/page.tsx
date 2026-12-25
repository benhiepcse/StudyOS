import type { Metadata } from "next";
import { GradesScreen } from "@/modules/grades/ui/GradesScreen";

export const metadata: Metadata = { title: "Điểm · StudyOS" };

export default function GradesPage() {
  return <GradesScreen />;
}
