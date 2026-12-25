import type { Metadata } from "next";
import { TasksScreen } from "@/modules/tasks/ui/TasksScreen";

export const metadata: Metadata = { title: "Task · StudyOS" };

export default function TasksPage() {
  return <TasksScreen />;
}
