import { Check } from "lucide-react";
import type { ReactNode } from "react";
import type { SubjectDTO } from "@/modules/academic/service";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { cn } from "@/shared/ui/utils";

export interface FirstStepsProps {
  subjects: SubjectDTO[];
  timetable: boolean;
  task: boolean;
  onAddTask: () => void;
}

/** What a new account needs before the numbers mean anything. Gone once all three are done. */
export function FirstSteps({ subjects, timetable, task, onAddTask }: FirstStepsProps) {
  if (subjects.length && timetable && task) return null;
  const current = subjects.filter(({ archivedAt }) => !archivedAt);
  // The timetable is entered on the page of a subject; with several of them the person picks one.
  const subjectPage = current.length === 1 ? `/subjects/${current[0]!.id}` : "/subjects";
  const next = !subjects.length ? 0 : !timetable ? 1 : 2; // the one solid button
  const look = (i: number) => (i === next ? "primary" : "glass");
  return (
    <Card aria-labelledby="first-steps">
      <h2 id="first-steps" className="mb-3 text-lg leading-7 font-bold">Ba bước để bắt đầu</h2>
      <ol className="grid gap-5 lg:grid-cols-3 lg:gap-6">
        <Step n={1} done={subjects.length > 0} title="Thêm môn học" note="Task và lịch học lấy màu của môn."
          action={<ButtonLink variant={look(0)} href="/subjects">Thêm môn</ButtonLink>} />
        <Step n={2} done={timetable} title="Nhập thời khóa biểu" note={subjects.length ? "Nhập một lần cho cả kỳ, ở trang của môn." : "Cần có môn học trước."}
          action={subjects.length > 0 && <ButtonLink variant={look(1)} href={subjectPage}>Nhập lịch</ButtonLink>} />
        <Step n={3} done={task} title="Thêm việc đầu tiên" note="Có hạn thì việc sẽ hiện ở trang này."
          action={<Button variant={look(2)} onClick={onAddTask}>Thêm task</Button>} />
      </ol>
    </Card>
  );
}

function Step({ n, done, title, note, action }: { n: number; done: boolean; title: string; note: string; action: ReactNode }) {
  return (
    // A finished step is a new row, so that useRowFocus notices that its button is gone.
    <li key={String(done)} data-row className="flex items-start gap-3">
      <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold [&_svg]:size-4",
        done ? "bg-(--success) text-(--on-primary)" : "bg-(--flat-chip) text-(--glass-accent-ink)")}>{done ? <Check /> : n}</span>
      <div className="min-w-0">
        <p className="leading-6 font-semibold">{title}</p>
        {done ? <p className="text-sm font-medium text-(--glass-success-ink)">Đã xong</p> : (
          <>
            <p className="text-sm text-(--text-2)">{note}</p>
            {action && <div className="mt-2.5">{action}</div>}
          </>
        )}
      </div>
    </li>
  );
}
