import type { Metadata } from "next";
import { HubList } from "@/modules/hubs/ui/HubList";

export const metadata: Metadata = { title: "Nhóm · StudyOS" };

export default function HubsPage() {
  return <HubList />;
}
