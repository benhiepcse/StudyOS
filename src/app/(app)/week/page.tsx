import type { Metadata } from "next";
import { WeekPlan } from "@/modules/calendar/ui/WeekPlan";

export const metadata: Metadata = { title: "Tuần · StudyOS" };

export default function WeekPage() {
  return <WeekPlan />;
}
