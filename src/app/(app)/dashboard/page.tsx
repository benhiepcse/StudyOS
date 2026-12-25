import type { Metadata } from "next";
import { DashboardScreen } from "@/modules/dashboard/ui/DashboardScreen";

export const metadata: Metadata = { title: "Tổng quan · StudyOS" };

export default function DashboardPage() {
  return <DashboardScreen />;
}
