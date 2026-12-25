import type { Metadata } from "next";
import { InboxScreen } from "@/modules/tasks/ui/InboxScreen";

export const metadata: Metadata = { title: "Inbox · StudyOS" };

export default function InboxPage() {
  return <InboxScreen />;
}
