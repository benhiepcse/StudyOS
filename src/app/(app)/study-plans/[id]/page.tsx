import type { Metadata } from "next";
import { PlanScreen } from "@/modules/study-plan/ui/PlanScreen";

export const metadata: Metadata = { title: "Kế hoạch học · StudyOS" };

export default async function OneStudyPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlanScreen key={id} id={id} />;
}
