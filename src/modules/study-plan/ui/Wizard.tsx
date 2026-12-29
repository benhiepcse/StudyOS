"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { reasonOf, useTopics } from "@/modules/academic/topic-queries";
import { inOrder } from "@/modules/academic/tree";
import { splitExams } from "@/modules/exams/form";
import { useExams } from "@/modules/exams/queries";
import { isCode } from "@/shared/http/problems";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { addDays, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { usePlans, usePreview, useStudyWrites, useTemplates } from "../queries";
import { START_SETTINGS, TEMPLATES, withMethod } from "../templates";
import { type Draft, requestOf, selectable, whenProblems, withOption } from "../view";
import { Preview } from "./Preview";
import { StepWhat } from "./StepWhat";
import { StepWhen } from "./StepWhen";

const STEPS = ["Học gì", "Khi nào", "Xem trước"];

/** /study-plans/new: what to learn, when, and what comes of it. Nothing is saved before the last button.
    `?subject=`, `?exam=` and `?template=` fill in what is known where the link is. */
export function Wizard() {
  const asked = useSearchParams(), { timezone } = usePerson(), now = useNow(), today = localParts(now, timezone).date;
  const subjects = useSubjects().data, exams = useExams().data, router = useRouter();
  const [step, setStep] = useState(0), [tried, setTried] = useState(false), [touched, setTouched] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => {
    const template = TEMPLATES.find(({ id }) => id === asked.get("template")) ?? TEMPLATES[asked.get("exam") ? 6 : 0]!;
    const startDate = addDays(today, 1);
    return { subjectId: asked.get("subject") ?? "", lessonIds: [], template: template.id, examId: null, startDate, endDate: addDays(startDate, 27), title: "", minutes: {}, settings: withMethod(START_SETTINGS, template.method) };
  });
  const set = (changes: Partial<Draft>) => { setTouched(true); setDraft((old) => ({ ...old, ...changes })); };
  useLeaveGuard(touched);

  // The lessons, the name and the exam follow from the subject until the person has changed them.
  const plans = usePlans().data, taken = useMemo(() => new Set(plans?.filter(({ ended }) => !ended).flatMap(({ taskIds }) => taskIds)), [plans]);
  const topics = useTopics(draft.subjectId || undefined), subject = subjects?.find(({ id }) => id === draft.subjectId), filled = useRef(""), known = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!topics.data || !plans || !subject) return;
    const rows = inOrder(topics.data), free = selectable(rows, taken), seen = known.current;
    known.current = new Set(rows.map(({ id }) => id));
    // Lessons that were just pasted in are meant for this plan too.
    if (filled.current === subject.id) return setDraft((old) => {
      const chosen = new Set([...old.lessonIds, ...free.filter((id) => !seen.has(id))]), lessonIds = rows.filter(({ id, hasChildren }) => !hasChildren && chosen.has(id)).map(({ id }) => id);
      return lessonIds.join() === old.lessonIds.join() ? old : { ...old, lessonIds };
    });
    filled.current = subject.id;
    setDraft((old) => ({ ...old, lessonIds: free, minutes: {}, title: `Học ${subject.name}`.slice(0, 200) }));
  }, [topics.data, subject, plans, taken]);
  const examAsked = useRef(asked.get("exam"));
  useEffect(() => {
    const exam = exams?.find(({ id }) => id === examAsked.current);
    if (!exam || !subject || filled.current !== subject.id) return;
    examAsked.current = null;
    pickExam(exam.id, `Ôn thi ${subject.name}`);
  });
  const coming = splitExams(exams ?? [], now).coming.filter(({ subjectId, startAt }) => subjectId === draft.subjectId && Date.parse(startAt) > now);
  function pickExam(id: string | null, title?: string) {
    const exam = exams?.find((one) => one.id === id), date = exam && localParts(exam.startAt, timezone).date;
    setDraft((old) => {
      // A day of its own before the exam, where there is one.
      const last = date && (addDays(date, -1) > today ? addDays(date, -1) : date), start = last && last < old.startDate ? (last < today ? today : last) : old.startDate;
      return { ...old, examId: exam ? exam.id : null, ...(last && { endDate: last, startDate: start }), ...(title && { title: title.slice(0, 200) }) };
    });
  }

  const exam = exams?.find(({ id }) => id === draft.examId), problems = whenProblems(draft, today, exam ? localParts(exam.startAt, timezone).date : null);
  const wrong = [!draft.lessonIds.length, Object.values(problems).some(Boolean), false];
  const top = useRef<HTMLDivElement>(null);
  function go(next: number) {
    if (next > step && wrong[step]) {
      setTried(true);
      requestAnimationFrame(() => top.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setTried(false);
    setStep(next);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => top.current?.focus());
  }
  const templates = useTemplates().data;
  return (
    <>
      <PageHeader title="Tạo kế hoạch học" />
      <div ref={top} tabIndex={-1} role="group" aria-label={`Bước ${step + 1} trên 3: ${STEPS[step]}`} className="grid gap-4 outline-none lg:gap-6">
        <Steps step={step} go={go} reach={wrong[0] ? 0 : wrong[1] ? 1 : 2} />
        {step === 0 && <StepWhat {...{ draft, set, subjects, topics, templates, taken }} error={tried ? "Chọn ít nhất một bài." : undefined} />}
        {step === 1 && <StepWhen {...{ draft, set, today, coming, pickExam }} problems={tried ? problems : {}} />}
        {step === 2 ? <Last draft={draft} set={set} back={() => go(1)} done={(id) => { setTouched(false); router.push(`/study-plans/${id}`); }} /> : (
          <div className="flex justify-between gap-3">
            {step ? <Button onClick={() => go(step - 1)}><ChevronLeft aria-hidden />Quay lại</Button> : <span />}
            <Button variant="primary" onClick={() => go(step + 1)}>{step ? "Xem trước" : "Tiếp tục"}<ChevronRight aria-hidden /></Button>
          </div>
        )}
      </div>
    </>
  );
}

function Steps({ step, reach, go }: { step: number; reach: number; go: (step: number) => void }) {
  return (
    <Card aria-label="Các bước" className="p-2">
      <ol className="grid grid-cols-3 gap-1">
        {STEPS.map((name, i) => (
          <li key={name}>
            <button type="button" aria-current={i === step ? "step" : undefined} disabled={i > reach && i > step} onClick={() => go(i)}
              className={cn("flex min-h-11 w-full items-center justify-center gap-2 rounded-[18px] px-2 text-sm max-sm:gap-1.5 max-sm:px-1 max-sm:text-[0.8125rem] font-medium -outline-offset-2 disabled:cursor-not-allowed", i === step ? "bg-(--flat-chip) font-semibold" : "hover:enabled:bg-(--flat-chip)")}>
              <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs max-sm:size-5 font-bold tabular-nums", i === step ? "bg-primary text-primary-foreground" : "bg-(--flat-trough)")}>{i + 1}</span>
              <span className="truncate"><span className="sr-only">Bước {i + 1}: </span>{name}</span>
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** The last step: asks for the plan as it would be, and saves exactly that. */
function Last({ draft, set, back, done }: { draft: Draft; set: (changes: Partial<Draft>) => void; back: () => void; done: (id: string) => void }) {
  const request = requestOf(draft), query = usePreview(request), saveKey = useSaveKey(), writes = useStudyWrites();
  const [saving, setSaving] = useState(false), [failure, setFailure] = useState("");
  const { data } = query, waiting = query.isFetching;
  async function save() {
    setSaving(true);
    setFailure("");
    const body = { ...request, now: data!.now, hash: data!.hash };
    try {
      const { id } = await writes.confirm(body, saveKey.keyFor(body));
      saveKey.saved();
      toast({ title: `Đã tạo “${request.title}”`, description: `${data!.result.sessions.length} phiên đã nằm trên lịch.`, tone: "success" });
      done(id);
    } catch (error) {
      setFailure(reasonOf(error));
      setSaving(false);
      if (isCode(error, "STUDY_PLAN_CHANGED")) void query.refetch();
    }
  }
  return (
    <>
      <Preview draft={draft} set={set} query={query} onOption={(option) => set(withOption(draft, option))} />
      <p role="alert" className="on-backdrop w-fit text-sm font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
      <div className="flex justify-between gap-3">
        <Button disabled={saving} onClick={back}><ChevronLeft aria-hidden />Quay lại</Button>
        <Button variant="primary" loading={saving} disabled={!data || waiting || query.isError || !data.result.sessions.length} onClick={() => void save()}>Lưu kế hoạch</Button>
      </div>
    </>
  );
}
