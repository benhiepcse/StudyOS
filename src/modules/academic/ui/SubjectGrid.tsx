"use client";

import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, CircleAlert, Ellipsis, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { useNow } from "@/shared/time/useNow";
import { useGradeList } from "@/modules/grades/queries";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { Switch } from "@/shared/ui/Switch";
import { SEMESTERS, useSemesters, useSubjects, useSubjectsOverview } from "../queries";
import type { SemesterDTO, SubjectDTO } from "../service";
import { SemesterDialog } from "./SemesterDialog";
import { SubjectCard } from "./SubjectCard";
import { SubjectSheet } from "./SubjectSheet";

/** /subjects: every subject, by semester, the newest semester first. One glass panel, however many subjects there are. */
export function SubjectGrid() {
  const subjects = useSubjects(), semesters = useSemesters();
  const panel = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  const [addingSemester, setAddingSemester] = useState(false);
  const [archived, setArchived] = useState(false);

  const all = subjects.data, terms = semesters.data;
  const problem = (!all && subjects.error) || (!terms && semesters.error);
  const shown = all?.filter((subject) => archived || !subject.archivedAt) ?? [];
  const hasArchived = all?.some((subject) => subject.archivedAt) ?? false;
  return (
    <>
      <PageHeader title="Môn học" actions={<>
        <Button onClick={() => setAddingSemester(true)}>Thêm học kỳ</Button>
        <Button data-guide-id="subject-add" variant="primary" disabled={!all || !terms} onClick={() => setAdding(true)}><Plus aria-hidden />Thêm môn</Button>
      </>} />
      <ScrollPanel ref={panel} below="actions" label="Danh sách môn học"
        top={hasArchived && <Switch label="Hiện môn đã lưu trữ" checked={archived} onCheckedChange={setArchived} className="max-w-72" />}>
        {problem ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được môn học" description={messageOf(problem)}
            action={<Button onClick={() => { void subjects.refetch(); void semesters.refetch(); }}>Thử lại</Button>} />
        ) : !all || !terms ? <Loading /> : terms.length === 0 ? (
          <EmptyState icon={<BookOpen />} title="Chưa có môn học nào" description="Thêm môn đầu tiên. Task và lịch học sẽ lấy màu của môn."
            action={<Button variant="primary" onClick={() => setAdding(true)}>Thêm môn đầu tiên</Button>} />
        ) : (
          <div className="grid gap-7">
            {terms.map((semester) => (
              <Semester key={semester.id} semester={semester} subjects={shown.filter((s) => s.semesterId === semester.id)}
                hidden={all.filter((s) => s.semesterId === semester.id && s.archivedAt).length} archived={archived} panel={panel} />
            ))}
          </div>
        )}
      </ScrollPanel>
      {all && terms && <SubjectSheet open={adding} onOpenChange={setAdding} subject={null} subjects={all} semesters={terms} />}
      <SemesterDialog open={addingSemester} onOpenChange={setAddingSemester} semester={null} />
    </>
  );
}

function Semester({ semester, subjects, hidden, archived, panel }:
  { semester: SemesterDTO; subjects: SubjectDTO[]; hidden: number; archived: boolean; panel: React.RefObject<HTMLDivElement | null> }) {
  const cache = useQueryClient(), overview = useSubjectsOverview().data, grades = useGradeList().data;
  const { timezone } = usePerson(), now = useNow();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <section aria-labelledby={`semester-${semester.id}`}>
      <div className="mb-2 flex items-center gap-2">
        <h2 id={`semester-${semester.id}`} className="min-w-0 flex-1 text-base font-bold wrap-anywhere">{semester.name}</h2>
        <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${semester.name}`}><Ellipsis aria-hidden /></IconButton>}>
          <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setRenaming(true)}>Đổi tên</MenuItem>
          <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting(true)}>Xóa học kỳ</MenuItem>
        </Menu>
      </div>
      {subjects.length === 0 ? (
        <p className="text-sm text-(--text-2)">{hidden && !archived ? `${hidden} môn đã lưu trữ.` : "Chưa có môn nào trong học kỳ này."}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {subjects.map((subject) => (
            <li key={subject.id}>
              <SubjectCard subject={subject} overview={overview && (overview.find(({ subjectId }) => subjectId === subject.id) ?? null)} grades={grades?.find(({ subjectId }) => subjectId === subject.id)} now={now} timezone={timezone} />
            </li>
          ))}
        </ul>
      )}
      <SemesterDialog open={renaming} onOpenChange={setRenaming} semester={semester} />
      <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa học kỳ này?" returnFocus={panel} version={semester.version}
        description={`“${semester.name}” sẽ bị xóa và không khôi phục được. Chỉ xóa được học kỳ không còn môn nào.`}
        run={async (opts) => {
          await api("DELETE", `/semesters/${semester.id}`, undefined, opts);
          cache.setQueryData<SemesterDTO[]>(SEMESTERS, (list) => list?.filter(({ id }) => id !== semester.id));
        }}
        reload={() => cache.invalidateQueries({ queryKey: SEMESTERS })} />
    </section>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải môn học">
      <Skeleton className="mb-3 h-5 w-40" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}</div>
    </div>
  );
}
