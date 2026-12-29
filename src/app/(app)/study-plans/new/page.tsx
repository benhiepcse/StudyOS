import type { Metadata } from "next";
import { Wizard } from "@/modules/study-plan/ui/Wizard";

export const metadata: Metadata = { title: "Tạo kế hoạch học · StudyOS" };

export default function NewStudyPlanPage() {
  return <Wizard />;
}
