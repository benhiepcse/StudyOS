import { redirect } from "next/navigation";

export default async function OneGradePage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/subjects/${encodeURIComponent((await params).id)}?tab=grades`);
}
