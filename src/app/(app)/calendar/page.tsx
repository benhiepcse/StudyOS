import type { Metadata } from "next";
import { CalendarView } from "@/modules/calendar/ui/CalendarView";

export const metadata: Metadata = { title: "Lịch · StudyOS" };

export default function CalendarPage() {
  return <CalendarView />;
}
