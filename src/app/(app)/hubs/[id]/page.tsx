import type { Metadata } from "next";
import { HubPage } from "@/modules/hubs/ui/HubPage";

export const metadata: Metadata = { title: "Nhóm · StudyOS" };

export default async function OneHubPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The key: moving on to another hub starts afresh, with no dialog or half-done command of the one before.
  return <HubPage key={id} id={id} />;
}
