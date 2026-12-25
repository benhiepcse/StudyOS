import type { Metadata } from "next";
import { GoalsScreen } from "@/modules/goals/ui/GoalsScreen";

export const metadata: Metadata = { title: "Mục tiêu · StudyOS" };

export default function GoalsPage() {
  return <GoalsScreen />;
}
