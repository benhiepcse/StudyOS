"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ChevronLeft, CircleAlert, Ellipsis, Pencil, SearchX, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Tabs } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { SUBJECTS, useSemesters, useSubjects, useSubjectsOverview } from "../queries";
import type { SemesterDTO, SubjectDTO } from "../service";
import { SubjectIcon } from "./SubjectIcon";
import { SubjectSheet } from "./SubjectSheet";
import { TopicTree } from "./TopicTree";

const Back = () => <ButtonLink href="/subjects"><ChevronLeft aria-hidden />Tất cả môn</ButtonLink>;

/** What other modules have to show about the subject: its tasks in the wide column, `children` in the narrow one, and its scores. */
interface Parts { tasks: ReactNode; grades: ReactNode; children: ReactNode }

/** /subjects/:id, and its scores at ?tab=grades. */
export function SubjectPage({ id, ...parts }: Parts & { id: string }) {
  const subjects = useSubjects(), semesters = useSemesters();
  const subject = subjects.data?.find((s) => s.id === id);
  const problem = (!subjects.data && subjects.error) || (!semesters.data && semesters.error);
  if (subject && semesters.data) return <Loaded subject={subject} subjects={subjects.data!} semesters={semesters.data} {...parts} />;
  return (
    <>
      <PageHeader title="Môn học" actions={<Back />} />
      <Card>
        {problem ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được môn học" description={messageOf(problem)}
            action={<Button onClick={() => { void subjects.refetch(); void semesters.refetch(); }}>Thử lại</Button>} />
        ) : subjects.data && !subjects.isFetching ? (
          <EmptyState icon={<SearchX />} title="Không tìm thấy môn này" description="Môn có thể đã bị xóa ở nơi khác." />
        ) : <div role="status" aria-busy="true" aria-label="Đang tải môn học" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>}
      </Card>
    </>
  );
}

function Loaded({ subject, subjects, semesters, tasks, grades, children }: Parts & { subject: SubjectDTO; subjects: SubjectDTO[]; semesters: SemesterDTO[] }) {
  const home = `/subjects/${subject.id}`, scores = `${home}?tab=grades`, onScores = useSearchParams().get("tab") === "grades";
  const cache = useQueryClient(), router = useRouter(), saveKey = useSaveKey();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // A deleted subject leaves the cache together with this page, or the page would say "not found" on its way out.
  const deleted = useRef(false);
  useLayoutEffect(() => () => {
    if (deleted.current) cache.setQueryData<SubjectDTO[]>(SUBJECTS, (list) => list?.filter((s) => s.id !== subject.id));
  }, [cache, subject.id]);
  const archive = useMutation({
    scope: { id: subject.id },
    mutationFn: async (archived: boolean) => {
      const { version } = cache.getQueryData<SubjectDTO[]>(SUBJECTS)!.find((s) => s.id === subject.id)!;
      return api<SubjectDTO>("PATCH", `/subjects/${subject.id}`, { archived }, { version, idempotencyKey: saveKey.keyFor([version, archived]) });
    },
    onSuccess: (saved, archived) => {
      cache.setQueryData<SubjectDTO[]>(SUBJECTS, (list) => list?.map((s) => (s.id === saved.id ? saved : s)));
      toast(archived
        ? { title: "Đã lưu trữ môn học", description: "Môn ẩn khỏi danh sách. Task và tài liệu vẫn còn.", tone: "success", action: { label: "Hoàn tác", onClick: () => archive.mutate(false) } }
        : { title: "Môn đã trở lại danh sách", tone: "success" });
    },
    onError: (error) => {
      void cache.invalidateQueries({ queryKey: SUBJECTS });
      toast({ title: "Chưa lưu được", description: isCode(error, "VERSION_CONFLICT") ? "Môn vừa được sửa ở nơi khác. Đã tải bản mới, hãy thử lại." : messageOf(error), tone: "error" });
    },
  });
  return (
    <>
      <PageHeader title={subject.name} actions={<>
        <Back />
        <Button onClick={() => setEditing(true)}><Pencil aria-hidden />Sửa</Button>
        <Menu align="end" trigger={<IconButton label="Tùy chọn khác"><Ellipsis aria-hidden /></IconButton>}>
          {subject.archivedAt
            ? <MenuItem icon={<ArchiveRestore aria-hidden />} onSelect={() => archive.mutate(false)}>Bỏ lưu trữ</MenuItem>
            : <MenuItem icon={<Archive aria-hidden />} onSelect={() => archive.mutate(true)}>Lưu trữ</MenuItem>}
          <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting(true)}>Xóa môn học</MenuItem>
        </Menu>
      </>} />
      <div className="grid gap-4 lg:gap-6">
        <Tabs label="Phần của môn học" current={onScores ? scores : home} className="w-full max-w-[320px]" tabs={[{ href: home, label: "Tổng quan" }, { href: scores, label: "Điểm" }]} />
        {onScores ? grades : (
          <>
            <About subject={subject} semester={semesters.find(({ id }) => id === subject.semesterId)?.name} />
            <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] lg:gap-6">
              <div className="grid min-w-0 gap-4 lg:gap-6">
                {tasks}
                <TopicTree subjectId={subject.id} />
              </div>
              {children}
            </div>
          </>
        )}
      </div>
      <SubjectSheet open={editing} onOpenChange={setEditing} subject={subject} subjects={subjects} semesters={semesters} />
      <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa môn học này?" version={subject.version}
        description={`“${subject.name}” cùng các chương, bài và bảng điểm sẽ bị xóa, không khôi phục được. Task và sự kiện của môn vẫn còn, nhưng không còn thuộc môn nào. Nếu chỉ muốn ẩn môn, hãy lưu trữ.`}
        run={async (opts) => {
          await api("DELETE", `/subjects/${subject.id}`, undefined, opts);
          deleted.current = true;
          router.push("/subjects");
          toast({ title: `Đã xóa môn “${subject.name}”` });
          for (const key of ["tasks", "exams", "grades", "goals"]) void cache.invalidateQueries({ queryKey: [key] });
        }}
        reload={() => cache.invalidateQueries({ queryKey: SUBJECTS })} />
    </>
  );
}

/** The subject in one band: its semester and notes, what is left to do, and what comes next. */
function About({ subject, semester }: { subject: SubjectDTO; semester?: string }) {
  const overview = useSubjectsOverview().data, own = overview?.find(({ subjectId }) => subjectId === subject.id);
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const when = (startAt: string) => { const { date, time } = localParts(startAt, timezone); return `${dayLabel(date, today)}, ${time}`; };
  const { done = 0, total = 0, nextClass, nextExam } = own ?? {};
  const facts = [
    ["Task", total ? (total === done ? `Xong cả ${total}` : `Còn ${total - done} trên ${total}`) : "Chưa có"],
    ["Buổi học tới", nextClass ? when(nextClass.startAt) : "Chưa có trong 2 tuần"],
    ["Kỳ thi tới", nextExam ? when(nextExam.startAt) : "Chưa có trong 2 tuần"],
  ];
  return (
    <Card aria-label="Thông tin môn học" className="flex flex-wrap items-center gap-x-8 gap-y-4">
      <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
        <SubjectIcon color={subject.color} />
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{semester}{subject.archivedAt && " · Đã lưu trữ"}</p>
          {subject.notes && <p className="text-[0.8125rem] wrap-anywhere whitespace-pre-line text-(--text-2)">{subject.notes}</p>}
        </div>
      </div>
      {overview && (
        <dl className="grid flex-[2_1_420px] gap-x-6 gap-y-2 sm:grid-cols-3">
          {facts.map(([name, value]) => <div key={name} className="flex items-baseline justify-between gap-3 sm:block"><dt className="text-[0.8125rem] text-(--text-2)">{name}</dt><dd className="text-sm font-semibold">{value}</dd></div>)}
        </dl>
      )}
    </Card>
  );
}
