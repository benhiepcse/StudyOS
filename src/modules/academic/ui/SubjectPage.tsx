"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ChevronLeft, CircleAlert, Ellipsis, Pencil, SearchX, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { SUBJECTS, useSemesters, useSubjects } from "../queries";
import type { SemesterDTO, SubjectDTO } from "../service";
import { SubjectIcon } from "./SubjectIcon";
import { SubjectSheet } from "./SubjectSheet";
import { TopicList } from "./TopicList";

const Back = () => <ButtonLink href="/subjects"><ChevronLeft aria-hidden />Tất cả môn</ButtonLink>;

/** /subjects/:id. `children` is what other modules have to show about the subject, such as its tasks. */
export function SubjectPage({ id, children }: { id: string; children?: ReactNode }) {
  const subjects = useSubjects(), semesters = useSemesters();
  const subject = subjects.data?.find((s) => s.id === id);
  const problem = (!subjects.data && subjects.error) || (!semesters.data && semesters.error);
  if (subject && semesters.data) return <Loaded subject={subject} subjects={subjects.data!} semesters={semesters.data}>{children}</Loaded>;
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

function Loaded({ subject, subjects, semesters, children }: { subject: SubjectDTO; subjects: SubjectDTO[]; semesters: SemesterDTO[]; children?: ReactNode }) {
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
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="grid gap-4 lg:gap-6">
          <Card aria-label="Thông tin môn học">
            <div className="flex items-center gap-3">
              <SubjectIcon color={subject.color} />
              <div className="min-w-0">
                <p className="font-semibold wrap-anywhere">{subject.name}</p>
                <p className="text-[13px] wrap-anywhere text-(--text-2)">{semesters.find(({ id }) => id === subject.semesterId)?.name}{subject.archivedAt && " · Đã lưu trữ"}</p>
              </div>
            </div>
            {subject.notes && <p className="mt-3 text-sm wrap-anywhere whitespace-pre-line">{subject.notes}</p>}
          </Card>
          <TopicList subjectId={subject.id} />
        </div>
        {children}
      </div>
      <SubjectSheet open={editing} onOpenChange={setEditing} subject={subject} subjects={subjects} semesters={semesters} />
      <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa môn học này?" version={subject.version}
        description={`“${subject.name}” cùng các chủ đề và bảng điểm sẽ bị xóa, không khôi phục được. Task và sự kiện của môn vẫn còn, nhưng không còn thuộc môn nào. Nếu chỉ muốn ẩn môn, hãy lưu trữ.`}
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
