"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { OPEN } from "../queries";
import { TaskForm } from "./TaskForm";
import { TaskList } from "./TaskList";

/** The open tasks of one subject, for the page of that subject. */
export function SubjectTasks({ subjectId }: { subjectId: string }) {
  const card = useRef<HTMLElement>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Card ref={card} aria-labelledby="subject-tasks" tabIndex={-1} className="outline-none">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="subject-tasks" className="text-lg leading-7 font-bold">Task chưa xong</h2>
        <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm task</Button>
      </div>
      <TaskList filters={{ subjectId, status: OPEN }} box={card} empty={<p className="py-2 text-sm text-(--text-2)">Môn này không còn task nào chưa xong.</p>} />
      <TaskForm open={adding} onOpenChange={setAdding} subjectId={subjectId} />
    </Card>
  );
}
