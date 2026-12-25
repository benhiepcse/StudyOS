import type { Metadata } from "next";
import { GradePage } from "@/modules/grades/ui/GradePage";

export const metadata: Metadata = { title: "Điểm · StudyOS" };

export default async function OneGradePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GradePage key={id} id={id} />;
}
