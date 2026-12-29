"use client";

import { Plus } from "lucide-react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { usePerson } from "@/shared/ui/shell/Shell";
import { usePlans } from "../queries";
import { PlanCard } from "./PlanCard";

/** The study plans of one subject, for the page of that subject. */
export function SubjectPlans({ subjectId }: { subjectId: string }) {
  const query = usePlans(subjectId), { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  return (
    <Card aria-labelledby="subject-plans">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="subject-plans" className="text-lg leading-7 font-bold">Kế hoạch học</h2>
        <ButtonLink href={`/study-plans/new?subject=${subjectId}`}><Plus aria-hidden />Tạo</ButtonLink>
      </div>
      {!query.data ? <LoadNote what="kế hoạch học" query={query} />
        : query.data.length ? <ul className="grid gap-3">{query.data.map((plan) => <li key={plan.id}><PlanCard {...{ plan, timezone, today }} /></li>)}</ul>
        : <p className="py-2 text-sm text-(--text-2)">Chọn bài và số giờ mỗi ngày, app xếp vào lịch cho bạn xem trước.</p>}
    </Card>
  );
}
