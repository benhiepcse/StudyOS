import { redirect } from "next/navigation";

/** Scores are in each subject. The old address still leads somewhere. */
export default function GradesPage() {
  redirect("/subjects");
}
