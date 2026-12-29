"use client";

import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSemesters } from "@/modules/academic/queries";
import type { SubjectDTO } from "@/modules/academic/service";
import { inOrder, type Placed, subtree, type TopicDTO } from "@/modules/academic/tree";
import type { useTopics } from "@/modules/academic/topic-queries";
import { PasteTopics } from "@/modules/academic/ui/PasteTopics";
import { SubjectSheet } from "@/modules/academic/ui/SubjectSheet";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { messageOf } from "@/shared/http/problems";
import { minutesText } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Checkbox } from "@/shared/ui/Checkbox";
import { IconButton } from "@/shared/ui/IconButton";
import { RadioList } from "@/shared/ui/RadioList";
import { Select } from "@/shared/ui/Select";
import { toast } from "@/shared/ui/Toast";
import type { TemplateDTO } from "../domain";
import { useStudyWrites } from "../queries";
import { TEMPLATES, withMethod } from "../templates";
import type { Draft } from "../view";

const TITLE = "text-lg leading-7 font-bold";

/** The first step: the subject, which of its lessons, and the way of learning. */
export function StepWhat({ draft, set, subjects, topics, templates, taken, error }: {
  draft: Draft; set: (changes: Partial<Draft>) => void; subjects?: SubjectDTO[]; topics: ReturnType<typeof useTopics>; templates?: TemplateDTO[]; taken: ReadonlySet<string>; error?: string;
}) {
  const semesters = useSemesters().data, [adding, setAdding] = useState(false), [pasting, setPasting] = useState(false), writes = useStudyWrites();
  const open = subjects?.filter(({ id, archivedAt }) => !archivedAt || id === draft.subjectId) ?? [];
  function pick(id: string) {
    const own = templates?.find((one) => one.id === id), template = TEMPLATES.find((one) => one.id === id);
    // The days and hours stay as they are: a template is only a way of learning.
    if (template) set({ template: id, settings: withMethod(draft.settings, template.method) });
    else if (own) set({ template: id, settings: { ...own.settings, dailyMin: draft.settings.dailyMin, frames: draft.settings.frames } });
  }
  async function drop(template: TemplateDTO) {
    try {
      await writes.dropTemplate(template);
      if (draft.template === template.id) set({ template: "custom" });
      toast({ title: `Đã xóa mẫu “${template.name}”` });
    } catch (problem) {
      toast({ title: "Chưa xóa được mẫu", description: messageOf(problem), tone: "error" });
    }
  }
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
      <Card aria-labelledby="what-content" className="grid gap-4">
        <h2 id="what-content" className={TITLE}>Nội dung</h2>
        <div className="flex items-end gap-2">
          <Select className="min-w-0 flex-1" label="Môn hoặc dự án" placeholder="Chọn môn" value={draft.subjectId} onValueChange={(subjectId) => set({ subjectId, examId: null })} options={open.map(({ id, name }) => ({ value: id, label: name }))} />
          <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm môn</Button>
        </div>
        {draft.subjectId && (!topics.data ? <LoadNote what="nội dung môn" query={topics} /> : (
          <Lessons topics={topics.data} taken={taken} chosen={draft.lessonIds} set={(lessonIds) => set({ lessonIds })} error={error} onPaste={() => setPasting(true)} />
        ))}
        {!draft.subjectId && <p className="text-sm text-(--text-2)">Chọn môn để thấy các chương và bài của nó. Dự án cá nhân cũng là một môn, với giai đoạn thay cho chương.</p>}
      </Card>
      <Card aria-labelledby="what-method" className="grid gap-2">
        <h2 id="what-method" className={TITLE}>Cách học</h2>
        <RadioList label="Cách học" value={draft.template} onValueChange={pick} options={TEMPLATES.map(({ id, name, about }) => ({ value: id, label: name, hint: about }))} />
        {!!templates?.length && (
          <>
            <h3 className="mt-1 text-[0.9375rem] font-bold">Mẫu của bạn</h3>
            <ul>
              {templates.map((one) => (
                <li key={one.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><RadioList label={`Mẫu ${one.name}`} value={draft.template} onValueChange={pick} options={[{ value: one.id, label: one.name }]} /></div>
                  <IconButton label={`Xóa mẫu ${one.name}`} className="bg-transparent hover:bg-(--flat-chip)" onClick={() => void drop(one)}><Trash2 aria-hidden /></IconButton>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      {subjects && semesters && <SubjectSheet open={adding} onOpenChange={setAdding} subject={null} subjects={subjects} semesters={semesters} />}
      {topics.data && draft.subjectId && <PasteTopics key={draft.subjectId} open={pasting} onOpenChange={setPasting} subjectId={draft.subjectId} topics={topics.data} parent={null} />}
    </div>
  );
}

function Lessons({ topics, taken, chosen, set, error, onPaste }: { topics: TopicDTO[]; taken: ReadonlySet<string>; chosen: string[]; set: (ids: string[]) => void; error?: string; onPaste: () => void }) {
  const rows = useMemo(() => inOrder(topics), [topics]), on = new Set(chosen);
  const isTaken = ({ task }: TopicDTO) => !!task && taken.has(task.id);
  const lessons = rows.filter(({ hasChildren }) => !hasChildren), inside = (row: Placed<TopicDTO>) => subtree(topics, row.id).filter((one) => !one.hasChildren && !isTaken(one)).map(({ id }) => id);
  const tick = (ids: string[], add: boolean) => {
    const next = new Set(chosen);
    for (const id of ids) if (add) next.add(id); else next.delete(id);
    set(lessons.map(({ id }) => id).filter((id) => next.has(id)));
  };
  const stateOf = (ids: string[]) => { const count = ids.filter((id) => on.has(id)).length; return count === 0 ? false : count === ids.length ? true : "indeterminate" as const; };
  if (!lessons.length) {
    return (
      <div className="grid justify-items-start gap-3 rounded-2xl bg-(--flat-chip) p-4 text-sm">
        <p>Môn này chưa có bài nào. Dán mục lục hay danh sách bài vào là có ngay.</p>
        <Button variant="primary" onClick={onPaste}><ClipboardPaste aria-hidden />Dán danh sách</Button>
      </div>
    );
  }
  const all = lessons.filter((one) => !isTaken(one)).map(({ id }) => id);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Checkbox label={<b className="font-semibold">Chọn tất cả</b>} checked={stateOf(all)} aria-invalid={error && !on.size ? true : undefined} onCheckedChange={(next) => tick(all, next === true)} />
        <Button onClick={onPaste}><ClipboardPaste aria-hidden />Dán thêm</Button>
      </div>
      <div role="region" aria-label="Các bài của môn" tabIndex={0} className="max-h-[420px] overflow-y-auto overscroll-contain rounded-2xl bg-(--flat-trough) px-3 py-1.5">
        <ul>
          {rows.map((row) => (
            <li key={row.id} style={{ paddingLeft: row.level * 20 }}>
              <Checkbox disabled={row.hasChildren ? !inside(row).length : isTaken(row)} checked={row.hasChildren ? stateOf(inside(row)) : on.has(row.id)} onCheckedChange={(next) => tick(row.hasChildren ? inside(row) : [row.id], next === true)}
                label={<span className="flex flex-wrap items-baseline gap-x-2"><span className={row.level ? "wrap-anywhere" : "font-semibold wrap-anywhere"}>{row.name}</span>
                  {!row.hasChildren && (row.durationMin || row.task?.status === "completed" || isTaken(row)) && <span className="text-xs text-(--text-2)">{[row.task?.status === "completed" && "Đã học", isTaken(row) && "Đang ở kế hoạch khác", row.durationMin && minutesText(row.durationMin)].filter(Boolean).join(" · ")}</span>}</span>} />
            </li>
          ))}
        </ul>
      </div>
      <p role={error ? "alert" : undefined} className={error && !on.size ? "text-[0.8125rem] font-medium text-(--glass-danger-ink)" : "text-[0.8125rem] text-(--text-2)"}>{error && !on.size ? error : `Đã chọn ${on.size} trên ${lessons.length} bài.`}</p>
    </div>
  );
}
