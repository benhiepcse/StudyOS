"use client";

import { ChevronLeft, CircleAlert, SearchX } from "lucide-react";
import { useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import type { SubjectDTO } from "@/modules/academic/service";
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
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import type { Band, SubjectGradesDTO } from "../domain";
import { gradeInput, gradeProblems, liveResult, lostBy, readGrades, scoreProblem, showNumber, type GradeValues } from "../form";
import { useBands, useGrades, useGradeWrites, useNewest } from "../queries";
import { PartRows } from "./PartRows";
import { Prediction } from "./Prediction";

const MODES = [{ value: "parts" as const, label: "Chia phần" }, { value: "final" as const, label: "Nhập điểm cuối" }];
const Back = () => <ButtonLink href="/grades"><ChevronLeft aria-hidden />Tất cả điểm</ButtonLink>;

/** /grades/:id, where :id is the subject. */
export function GradePage({ id }: { id: string }) {
  const subjects = useSubjects(), grades = useGrades(id), bands = useBands();
  const all = [subjects, grades, bands], problem = all.find(({ data, error }) => !data && error)?.error;
  const subject = subjects.data?.find((one) => one.id === id), gone = isCode(grades.error, "NOT_FOUND");
  if (subject && grades.data && bands.data) return <Loaded {...{ subject, gone }} grades={grades.data} bands={bands.data.bands} />;
  return (
    <>
      <PageHeader title="Điểm" actions={<Back />} />
      <Card>
        {gone ? <EmptyState icon={<SearchX />} title="Không tìm thấy môn này" description="Môn có thể đã bị xóa ở nơi khác." />
          : problem ? <EmptyState icon={<CircleAlert />} title="Chưa tải được điểm" description={messageOf(problem)} action={<Button onClick={() => all.forEach((query) => void query.refetch())}>Thử lại</Button>} />
          : <div role="status" aria-busy="true" aria-label="Đang tải điểm" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>}
      </Card>
    </>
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
  return (
    <>
      <PageHeader title={subject.name} actions={<Back />} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
        <div className="grid gap-4 lg:gap-6">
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
                <p role="status" className="text-[13px] font-medium text-(--glass-success-ink)">{note}</p>
              </div>
            </form>
          </Card>
          <Card aria-labelledby="prediction">
            <h2 id="prediction" className="mb-2 text-lg leading-7 font-bold">{values.mode === "parts" ? "Dự đoán" : "Kết quả"}</h2>
            <Prediction result={liveResult(values, bands)} bands={bands} open={open} />
          </Card>
        </div>
        <Card aria-labelledby="bands">
          <h2 id="bands" className="text-lg leading-7 font-bold">Mức điểm</h2>
          <ul className="my-2">
            {bands.map(({ label, min }) => <li key={label} className="flex min-h-9 items-center justify-between gap-3 text-sm"><span className="min-w-0 font-semibold wrap-anywhere">{label}</span><span className="shrink-0 text-(--text-2) tabular-nums">từ {showNumber(min)}</span></li>)}
          </ul>
          <ButtonLink href="/settings#muc-diem">Sửa trong Cài đặt</ButtonLink>
        </Card>
      </div>
      <Dialog open={asking} onOpenChange={setAsking} title={lost === "parts" ? "Bỏ các phần điểm?" : "Bỏ điểm cuối đã nhập?"}
        description={lost === "parts" ? `${grades.parts.length} phần đang có và điểm của chúng sẽ bị xóa. Môn chỉ còn điểm tổng kết.` : `Điểm cuối ${showNumber(grades.finalScore ?? 0)} sẽ bị xóa. Điểm tổng kết được tính từ các phần.`}
        footer={<><Button onClick={() => setAsking(false)}>Hủy</Button><Button variant="danger" onClick={() => { setAsking(false); void save(lost); }}>Bỏ và lưu</Button></>} />
    </>
  );
}
