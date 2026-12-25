import type { SubjectDTO } from "@/modules/academic/service";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Progress } from "@/shared/ui/Progress";
import type { DashboardDTO } from "../service";

const LIMIT = 6;

/** The share of the tasks of each subject that is done. Absent while no subject has a task. */
export function SubjectProgress({ counts, subjects }: { counts: DashboardDTO["subjects"]; subjects: SubjectDTO[] | undefined }) {
  const rows = (subjects ?? []).filter(({ archivedAt }) => !archivedAt).flatMap((subject) => {
    const count = counts.find(({ subjectId }) => subjectId === subject.id);
    return count ? [{ ...subject, ...count }] : [];
  });
  if (!rows.length) return null;
  return (
    <Card aria-labelledby="subject-progress">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="subject-progress" className="text-lg leading-7 font-bold">Task theo môn</h2>
        <ButtonLink href="/subjects">Môn học</ButtonLink>
      </div>
      <ul className="grid gap-4">
        {rows.slice(0, LIMIT).map(({ id, name, color, done, total }) => (
          <li key={id}><Progress label={name} value={done} max={total} valueText={`${done}/${total} xong`} color={`var(--mod-${color})`} /></li>
        ))}
      </ul>
    </Card>
  );
}
