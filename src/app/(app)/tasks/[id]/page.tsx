import type { Metadata } from "next";
import { TaskPage } from "@/modules/tasks/ui/TaskPage";

export const metadata: Metadata = { title: "Task · StudyOS" };

export default async function OneTaskPage({ params }: { params: Promise<{ id: string }> }) {
  return <TaskPage id={(await params).id} />;
}
