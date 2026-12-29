"use client";

import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { brief } from "../form";
import { useGradeList } from "../queries";
import { Score } from "./Score";

/** The score of one subject in a line, for the page of that subject. */
export function SubjectGrades({ subjectId }: { subjectId: string }) {
  const query = useGradeList(), result = query.data?.find((one) => one.subjectId === subjectId)?.result ?? null;
  return (
    <Card aria-labelledby="subject-grades">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="subject-grades" className="text-lg leading-7 font-bold">Điểm</h2>
        <ButtonLink href={`/subjects/${subjectId}?tab=grades`}>Mở bảng điểm</ButtonLink>
      </div>
      {!query.data ? <LoadNote what="điểm" query={query} /> : result?.state === "final" ? <Score score={result.score} band={result.band} />
        : <p className="py-2 text-sm text-(--text-2)">{brief(result)}.</p>}
    </Card>
  );
}
