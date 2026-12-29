import type { Metadata } from "next";
import { NotesScreen } from "@/modules/notes/ui/NotesScreen";

export const metadata: Metadata = { title: "Ghi chú · StudyOS" };

export default function NotesPage() {
  return <NotesScreen />;
}
