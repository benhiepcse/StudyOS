import type { Metadata } from "next";
import { DayPlan } from "@/modules/calendar/ui/DayPlan";

export const metadata: Metadata = { title: "Hôm nay · StudyOS" };

export default function TodayPage() {
  return <DayPlan />;
}
