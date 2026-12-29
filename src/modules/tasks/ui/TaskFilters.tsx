"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { cn } from "@/shared/ui/utils";
import { TASK_STATUSES } from "../domain";
import { OPEN, STATUS_NAMES, type TaskFilters as Filters } from "../queries";

const ALL = "all", OPEN_VIEW = "open";
const VIEWS = [
  { value: OPEN_VIEW, label: "Chưa xong" }, { value: "overdue", label: "Quá hạn" }, { value: "inbox", label: "Chưa phân loại" },
  ...TASK_STATUSES.map((status) => ({ value: status as string, label: STATUS_NAMES[status] })), { value: ALL, label: "Tất cả" },
];
const START: Record<string, string> = { status: OPEN_VIEW, subject: ALL, view: "list" }; // not worth a place in the address
const WAIT = 250; // ms after the last key before the search starts

/** The filters of the task list. They live in the address, so that Back from a task leads to the same list. */
export function useTaskFilters() {
  const params = useSearchParams();
  const view = VIEWS.find(({ value }) => value === params.get("status"))?.value ?? OPEN_VIEW;
  const board = params.get("view") === "board", subject = params.get("subject") ?? ALL, q = params.get("q") ?? "";
  const set = (changes: Record<string, string>) => {
    // The address itself, not `params`: that is a render behind when two filters change at once.
    const next = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(changes)) if (!value || value === START[name]) next.delete(name); else next.set(name, value);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const filters: Filters = {
    q: q || undefined, subjectId: subject === ALL ? undefined : subject, overdue: view === "overdue" || undefined, inbox: view === "inbox" || undefined,
    status: view === OPEN_VIEW || view === "inbox" ? OPEN : TASK_STATUSES.filter((status) => status === view),
  };
  if (!filters.status!.length) delete filters.status;
  return { board, view, subject, q, filters, set, active: (view !== OPEN_VIEW && !board) || subject !== ALL || q !== "" };
}

export function TaskFilters({ board, view, subject, q, set }: ReturnType<typeof useTaskFilters>) {
  const subjects = useSubjects().data ?? [];
  const [typed, setTyped] = useState(q);
  // The address changed by something else, such as the button that clears the filters.
  const [last, setLast] = useState(q);
  if (last !== q) {
    setLast(q);
    if (q !== typed.trim()) setTyped(q);
  }
  const latest = useRef(set);
  useEffect(() => { latest.current = set; });
  useEffect(() => {
    if (typed.trim() === q) return;
    const timer = setTimeout(() => latest.current({ q: typed.trim() }), WAIT);
    return () => clearTimeout(timer);
  }, [typed, q]);
  return (
    <div role="search" aria-label="Lọc task" className={cn("grid grid-cols-2 items-end gap-3", board ? "md:grid-cols-[2fr_1fr]" : "md:grid-cols-[2fr_1fr_1fr]")}>
      <SearchField label="Tìm theo tên task" maxLength={200} value={typed} onValueChange={setTyped} className="col-span-2 md:col-span-1" />
      {!board && <Select label="Trạng thái" options={VIEWS} value={view} onValueChange={(status) => set({ status })} />}
      <Select label="Môn học" className={board ? "max-md:col-span-2" : undefined} value={subjects.some(({ id }) => id === subject) ? subject : ALL} onValueChange={(id) => set({ subject: id })}
        options={[{ value: ALL, label: "Tất cả các môn" }, ...subjects.map(({ id, name, archivedAt }) => ({ value: id, label: archivedAt ? `${name} (lưu trữ)` : name }))]} />
    </div>
  );
}
