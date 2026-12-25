import type { Metadata } from "next";
import { JoinPage } from "@/modules/hubs/ui/JoinPage";

export const metadata: Metadata = { title: "Vào nhóm · StudyOS", referrer: "strict-origin" }; // the address holds the code

/** The address of an invitation. Without a session, proxy.ts asks to sign in and comes back here. */
export default async function JoinHubPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinPage key={code} code={code} />;
}
