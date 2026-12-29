import { isLink } from "@/modules/focus/clock";
import { FocusScreen } from "@/modules/focus/ui/FocusScreen";

export const metadata = { title: "Timer · StudyOS" };

export default async function FocusPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const wanted = (await searchParams).for;
  return <FocusScreen wanted={isLink(wanted) ? wanted : undefined} />;
}
