"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { useTopics } from "@/modules/academic/topic-queries";
import { inOrder, subtree } from "@/modules/academic/tree";
import { useOpenTasks } from "@/modules/calendar/queries";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Checkbox } from "@/shared/ui/Checkbox";
import { IconButton } from "@/shared/ui/IconButton";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { GoalDTO } from "../domain";
import { withId, without, type GoalValues } from "../form";

const NONE = "none"; // a Select cannot hold an empty value
const SCOPES = [{ value: "all" as const, label: "Cả môn" }, { value: "some" as const, label: "Chọn từng phần" }];
interface Choice { id: string; title: string; subjectId: string | null; dueAt: string | null; done: boolean }

export interface GoalScopeProps {
  open: boolean;
  /** The goal as it is saved, for the names of its finished tasks. */
  goal: GoalDTO | null;
  values: GoalValues;
  set: (change: Partial<GoalValues>) => void;
  problem?: string;
}

/** Which tasks a goal has: pick a subject, then all of it, or some of its chapters and tasks, and so on for the next subject. */
export function GoalScope({ open, goal, values, set, problem }: GoalScopeProps) {
  const { subjectIds, taskIds, topicIds } = values, { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const subjects = useSubjects().data ?? [], query = useOpenTasks(open);
  const [picked, setPicked] = useState<string | null>(null);

  // Open tasks, and the finished ones that the goal has already, so that those can be taken out as well.
  const byId = new Map<string, Choice>();
  for (const { status, ...task } of [...query.data ?? [], ...goal?.tasks ?? []]) if (!byId.has(task.id)) byId.set(task.id, { ...task, done: status === "completed" });
  const tasks = [...byId.values()], chosen = new Set(taskIds);
  const of = (key: string) => tasks.filter(({ subjectId }) => (subjectId ?? NONE) === key);
  const nameOf = (key: string) => subjects.find(({ id }) => id === key)?.name ?? "Không thuộc môn nào";
  const used = [...new Set(tasks.filter(({ id }) => chosen.has(id)).map(({ subjectId }) => subjectId ?? NONE))];

  const options = [
    ...subjects.filter(({ id, archivedAt }) => !archivedAt || subjectIds.includes(id) || used.includes(id)).map(({ id, name }) => ({ value: id, label: name })),
    ...(of(NONE).length ? [{ value: NONE, label: "Không thuộc môn nào" }] : []),
  ];
  const at = picked ?? subjectIds[0] ?? used[0] ?? options[0]?.value, whole = at !== undefined && subjectIds.includes(at);
  const own = at === undefined ? [] : of(at);
  const topics = useTopics(open && at !== undefined && at !== NONE ? at : undefined).data ?? [];
  // The names of chapters of other subjects come with the goal, or were on the screen when they were picked.
  const [names, setNames] = useState<Record<string, string>>({});
  const topicName = (id: string) => names[id] ?? goal?.topicNames[goal.topicIds.indexOf(id)] ?? "Một chương";
  const inside = (id: string) => subtree(topics, id).slice(1).map((topic) => topic.id);
  const covered = new Set(topicIds.flatMap(inside));
  const drop = (key: string) => set({ taskIds: without(taskIds, of(key).map(({ id }) => id)) });

  return (
    <fieldset className="grid min-w-0 gap-4 border-t border-(--separator) pt-4">
      <legend className="sr-only">Task của mục tiêu</legend>
      {(subjectIds.length > 0 || used.length > 0 || topicIds.length > 0) && (
        <div>
          <p className="mb-1 text-[0.8125rem] font-semibold">Đã chọn</p>
          <ul>
            {subjectIds.map((id) => <Chosen key={id} text={`Cả môn ${nameOf(id)}`} onRemove={() => set({ subjectIds: without(subjectIds, [id]) })} />)}
            {topicIds.map((id) => <Chosen key={id} text={topicName(id)} onRemove={() => set({ topicIds: without(topicIds, [id]) })} />)}
            {used.map((key) => {
              const count = of(key).filter(({ id }) => chosen.has(id)).length;
              return <Chosen key={`some-${key}`} text={`${count} task ${key === NONE ? "không thuộc môn nào" : `của ${nameOf(key)}`}`} onRemove={() => drop(key)} />;
            })}
          </ul>
        </div>
      )}
      {!query.data ? <LoadNote what="task" query={query} /> : at === undefined ? (
        <p className="text-sm text-(--text-2)">Bạn chưa có môn học hay task nào để chọn. Cứ lưu mục tiêu rồi chọn sau.</p>
      ) : (
        <>
          <Select label="Chọn từ môn" options={options} value={at} onValueChange={setPicked} />
          {at !== NONE && (
            <Segmented label="Phạm vi" options={SCOPES} value={whole ? "all" : "some"} onValueChange={(scope) => set(scope === "all"
              ? { subjectIds: withId(subjectIds, at), taskIds: without(taskIds, own.map(({ id }) => id)), topicIds: without(topicIds, topics.map(({ id }) => id)) } : { subjectIds: without(subjectIds, [at]) })} />
          )}
          {whole ? <p className="text-sm text-(--text-2)">Gồm mọi task của môn, cả task thêm sau này.</p>
            : <>
              {topics.length > 0 && (
                <div role="group" aria-label={`Chương và bài của ${nameOf(at)}`} className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-(--flat-trough) px-3 py-1.5">
                  {inOrder(topics).map(({ id, name, level }) => (
                    <div key={id} style={{ paddingLeft: level * 20 }}>
                      <Checkbox checked={covered.has(id) || topicIds.includes(id)} disabled={covered.has(id)} label={<span className="wrap-anywhere">{name}</span>}
                        // A chapter takes in what is inside it, now and later, so that need not be named as well.
                        onCheckedChange={(on) => { setNames({ ...names, [id]: name }); set({ topicIds: on === true ? withId(without(topicIds, inside(id)), id) : without(topicIds, [id]) }); }} />
                    </div>
                  ))}
                </div>
              )}
              {own.length === 0 ? !topics.length && <p className="text-sm text-(--text-2)">Môn này không có task nào chưa xong. Chọn “Cả môn” để gồm cả task thêm sau.</p> : (
              <div role="group" aria-label={`Task của ${nameOf(at)}`} className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-(--flat-trough) px-3 py-1.5">
                {own.map(({ id, title, dueAt, done }) => (
                  <Checkbox key={id} checked={chosen.has(id)} onCheckedChange={(on) => set({ taskIds: on === true ? withId(taskIds, id) : without(taskIds, [id]) })}
                    label={<><span className="wrap-anywhere">{title}</span>{(done || dueAt) && <span className="block text-[0.8125rem] text-(--text-2)">{done ? "Đã xong" : `Hạn ${dayLabel(localParts(dueAt!, timezone).date, today)}`}</span>}</>} />
                ))}
              </div>
            )}
            </>}
        </>
      )}
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
    </fieldset>
  );
}

const Chosen = ({ text, onRemove }: { text: string; onRemove: () => void }) => (
  <li className="flex items-center gap-2 border-b border-(--separator) py-0.5 last:border-0">
    <span className="min-w-0 flex-1 text-sm wrap-anywhere">{text}</span>
    <IconButton label={`Bỏ ${text.replace(/^Cả/, "cả")}`} onClick={onRemove} className="bg-transparent hover:bg-(--flat-chip)"><X aria-hidden /></IconButton>
  </li>
);
