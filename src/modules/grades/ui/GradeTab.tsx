"use client";

import { CircleAlert } from "lucide-react";
import { useRef, useState } from "react";
import type { SubjectDTO } from "@/modules/academic/service";
import { useSubjects } from "@/modules/academic/queries";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Segmented } from "@/shared/ui/Segmented";
import { Skeleton } from "@/shared/ui/Skeleton";
import { soFar, type Band, type Prediction as Result, type SubjectGradesDTO } from "../domain";
import { brief, gradeInput, gradeProblems, liveResult, lostBy, readGrades, scoreProblem, showNumber, typedParts, type GradeValues } from "../form";
import { useBands, useGrades, useGradeWrites, useNewest } from "../queries";
import { PartRows } from "./PartRows";
import { Prediction } from "./Prediction";
import { Score } from "./Score";

const MODES = [{ value: "parts" as const, label: "Chia phần" }, { value: "final" as const, label: "Nhập điểm cuối" }];

/** The tab Điểm of a subject: where it stands, the parts, and what is still needed. The page around it says when the subject is gone. */
export function GradeTab({ id }: { id: string }) {
  const subjects = useSubjects(), grades = useGrades(id), bands = useBands();
  const all = [subjects, grades, bands], problem = all.find(({ data, error }) => !data && error)?.error;
  const subject = subjects.data?.find((one) => one.id === id), gone = isCode(grades.error, "NOT_FOUND");
  if (subject && grades.data && bands.data) return <Loaded {...{ subject, gone }} grades={grades.data} bands={bands.data.bands} />;
  return (
    <Card>
      {problem && !gone ? <EmptyState icon={<CircleAlert />} title="Chưa tải được điểm" description={messageOf(problem)} action={<Button onClick={() => all.forEach((query) => void query.refetch())}>Thử lại</Button>} />
        : <div role="status" aria-busy="true" aria-label="Đang tải điểm" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>}
    </Card>
  );
}

const content = ({ parts, finalScore }: GradeValues) => JSON.stringify([parts, finalScore]);

function Loaded({ subject, grades: cached, bands, gone }: { subject: SubjectDTO; grades: SubjectGradesDTO; bands: Band[]; gone: boolean }) {
  const [grades, keep] = useNewest(cached), { put, reload } = useGradeWrites(), finished = subject.archivedAt !== null;
  const [note, setNote] = useState(""), [asking, setAsking] = useState(false);
  const agreed = useRef<"final" | "parts">(undefined); // what the person agreed to lose
  const form = useEditForm<SubjectGradesDTO, GradeValues>({
    latest: grades,
    read: (record) => readGrades(record, finished),
    check: gradeProblems,
    send: async (_, values, opts) => keep(await api("PUT", `/subjects/${subject.id}/grades`, { ...gradeInput(values, grades.parts), drop: agreed.current }, opts)),
    reload: () => reload(subject.id),
  });
  const { values, problems } = form, lost = lostBy(values, grades);
  // To look at the other way of entering loses nothing, so that alone is no reason to ask before leaving.
  useLeaveGuard(!gone && content(values) !== content(readGrades(grades, finished)));
  const set = (change: Partial<GradeValues>) => { setNote(""); form.set(change); };

  async function save(agreedTo?: typeof lost) {
    setNote("");
    if (lost && lost !== agreedTo && !Object.values(gradeProblems(values)).some(Boolean)) return setAsking(true);
    agreed.current = agreedTo;
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return setNote("Không có gì thay đổi.");
    put(result.saved);
    setNote("Đã lưu.");
  }
  const open = values.parts.flatMap(({ name, score }, i) => (score.trim() ? [] : [name.trim() || `Phần ${i + 1}`]));
  const result = liveResult(values, bands);
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
        <Standing values={values} result={result} />
        <Card aria-labelledby="grade-parts">
          <form ref={form.formRef} noValidate aria-label="Bảng điểm" className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="grade-parts" className="text-lg leading-7 font-bold">Bảng điểm</h2>
              <Segmented label="Cách nhập điểm" options={MODES} value={values.mode} onValueChange={(mode) => set({ mode })} className="sm:w-72" />
            </div>
            {values.mode === "parts" ? <PartRows parts={values.parts} problems={problems} onChange={(parts) => set({ parts })} /> : (
              <Field label="Điểm tổng kết" hint="Dùng khi môn đã học xong." inputMode="decimal" autoComplete="off" placeholder="Ví dụ: 8,5" className="max-w-xs" value={values.finalScore}
                error={problems.finalScore ?? scoreProblem(values.finalScore)} onChange={(e) => set({ finalScore: e.target.value })} />
            )}
            <FormNotes form={form} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" variant="primary" loading={form.saving}>Lưu điểm</Button>
              <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
            </div>
          </form>
        </Card>
        <Card aria-labelledby="prediction">
          <h2 id="prediction" className="mb-2 text-lg leading-7 font-bold">{result && result !== "wrong" && result.state === "final" ? "Mức điểm" : "Cần bao nhiêu điểm"}</h2>
          <Prediction result={result} bands={bands} open={open} />
          <ButtonLink href="/settings#muc-diem" className="mt-3">Sửa mức điểm</ButtonLink>
        </Card>
      </div>
      <Dialog open={asking} onOpenChange={setAsking} title={lost === "parts" ? "Bỏ các phần điểm?" : "Bỏ điểm cuối đã nhập?"}
        description={lost === "parts" ? `${grades.parts.length} phần đang có và điểm của chúng sẽ bị xóa. Môn chỉ còn điểm tổng kết.` : `Điểm cuối ${showNumber(grades.finalScore ?? 0)} sẽ bị xóa. Điểm tổng kết được tính từ các phần.`}
        footer={<><Button onClick={() => setAsking(false)}>Hủy</Button><Button variant="danger" onClick={() => { setAsking(false); void save(lost); }}>Bỏ và lưu</Button></>} />
    </>
  );
}

/** Where the subject stands, from the fields as they are now: the final score, or the average of what has been graded. */
function Standing({ values, result }: { values: GradeValues; result: Result | null | "wrong" }) {
  const parts = values.mode === "parts" ? typedParts(values.parts) : null, now = parts && soFar(parts);
  const final = result && result !== "wrong" && result.state === "final" ? result : null;
  return (
    <Card aria-label="Điểm của môn" className="lg:col-span-2">
      {final ? <><p className="text-sm text-(--text-2)">Điểm tổng kết</p><Score score={final.score} band={final.band} large /></> : now ? (
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div>
            <p className="text-sm text-(--text-2)">Điểm hiện tại</p>
            <p className="font-heading text-[2.5rem] leading-[48px] font-bold tracking-[-.025em] tabular-nums">{showNumber(now.score)}</p>
          </div>
          <div className="grid min-w-0 flex-[1_1_260px] gap-1.5 pb-1.5 text-sm">
            <p className="flex flex-wrap justify-between gap-x-4"><span className="font-semibold">Tính trên {showNumber(now.graded)}% đã chấm</span>{result && result !== "wrong" && <span className="text-(--text-2)">{brief(result)}</span>}</p>
            <span aria-hidden className="recess h-2 overflow-hidden rounded-full bg-(--flat-trough)"><span className="bar block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, now.graded)}%` }} /></span>
          </div>
        </div>
      ) : (
        <>
          <p className="text-lg leading-7 font-bold">Chưa có điểm nào</p>
          <p className="text-sm text-(--text-2)">{values.mode === "final" ? "Nhập điểm tổng kết ở bên dưới." : "Có điểm phần nào thì nhập phần đó. Điểm hiện tại và số điểm cần đạt sẽ tự tính."}</p>
        </>
      )}
    </Card>
  );
}
