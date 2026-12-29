import type { Metadata } from "next";
import { PlansScreen } from "@/modules/study-plan/ui/PlansScreen";

export const metadata: Metadata = { title: "Kế hoạch học · StudyOS" };

export default function StudyPlansPage() {
  return <PlansScreen />;
}
