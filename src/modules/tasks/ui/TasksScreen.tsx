"use client";

import { List, ListTodo, Plus, SearchX, SquareKanban } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { Segmented } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { TaskColumns } from "./TaskColumns";
import { TaskFilters, useTaskFilters } from "./TaskFilters";
import { TaskForm } from "./TaskForm";
import { TaskList } from "./TaskList";

/** /tasks */
export function TasksScreen() {
  const [adding, setAdding] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const filters = useTaskFilters();
  return (
    <>
      <PageHeader title="Task" actions={<>
        <Segmented label="Cách xem" value={filters.board ? "board" : "list"} onValueChange={(view) => filters.set({ view })} className="min-w-0 max-md:flex-1 md:w-60"
          options={[{ value: "list", label: <><List aria-hidden className="max-sm:hidden" />Danh sách</> }, { value: "board", label: <><SquareKanban aria-hidden className="max-sm:hidden" />Cột</> }]} />
        <Button data-guide-id="task-add" variant="primary" onClick={() => setAdding(true)}><Plus aria-hidden />Thêm task</Button>
      </>} />
      <ScrollPanel ref={panel} below="actions" label="Danh sách task" top={<TaskFilters {...filters} />}>
        {filters.board ? <TaskColumns filters={{ q: filters.filters.q, subjectId: filters.filters.subjectId }} box={panel} /> : <TaskList filters={filters.filters} box={panel} empty={filters.active
          ? <EmptyState icon={<SearchX />} title="Không có task nào khớp" action={<Button onClick={() => filters.set({ q: "", status: "", subject: "" })}>Bỏ bộ lọc</Button>} />
          : <EmptyState icon={<ListTodo />} title="Không còn task nào" description="Mọi việc đã xong, hoặc bạn chưa thêm việc nào." action={<Button onClick={() => setAdding(true)}>Thêm task</Button>} />} />}
      </ScrollPanel>
      <TaskForm open={adding} onOpenChange={setAdding} />
    </>
  );
}
