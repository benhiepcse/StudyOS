"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Segmented } from "@/shared/ui/Segmented";
import { Sheet } from "@/shared/ui/Sheet";
import { Textarea } from "@/shared/ui/Textarea";
import { useTopicWrites } from "../topic-queries";
import { DIFFICULTY_NAMES, readTopic, topicInput, topicProblems, type TopicValues } from "../topicForm";
import { DIFFICULTIES, inOrder, LEVEL_NAMES, subtree, type Placed, type TopicDTO } from "../tree";

const DIFFICULTY = DIFFICULTIES.map((value) => ({ value, label: DIFFICULTY_NAMES[value] }));
const PRIORITY = [{ value: "low" as const, label: "Thấp" }, { value: "medium" as const, label: "Vừa" }, { value: "high" as const, label: "Cao" }];

/** Edits a chapter, a section or a lesson. How long and how hard is asked of lessons only: a chapter is the sum of its own. */
export function TopicSheet({ topic, topics, open, onOpenChange }: { topic: Placed<TopicDTO>; topics: TopicDTO[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const cache = useQueryClient(), id = useId(), { refresh } = useTopicWrites(topic.subjectId), what = LEVEL_NAMES[topic.level]!.toLowerCase();
  const form = useEditForm<TopicDTO, TopicValues>({
    latest: topic,
    read: (record) => readTopic(record!),
    check: topicProblems,
    send: (changed, _, opts) => api("PATCH", `/topics/${topic.id}`, topicInput(changed), opts),
    reload: async () => { const newest = await api<TopicDTO>("GET", `/topics/${topic.id}`); void refresh(); return newest; },
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    void refresh();
    void cache.invalidateQueries({ queryKey: ["tasks"] }); // the task goes by the name of its lesson
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={`Sửa ${what}`}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>Lưu thay đổi</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={`Tên ${what}`} autoComplete="off" maxLength={120} value={values.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
        {!topic.hasChildren && (
          <>
            <Field label="Thời lượng học (phút)" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" hint="Để trống thì kế hoạch học tự chia theo độ khó."
              value={values.durationMin} error={problems.durationMin} onChange={(e) => set({ durationMin: e.target.value })} />
            <Choice label="Độ khó" options={DIFFICULTY} value={values.difficulty} onValueChange={(difficulty) => set({ difficulty })} />
          </>
        )}
        <Choice label="Mức quan trọng" options={PRIORITY} value={values.priority} onValueChange={(priority) => set({ priority })} />
        <Needs {...{ topic, topics }} value={values.needs} error={problems.needs} onChange={(needs) => set({ needs })} />
        <Field label="Liên kết tài liệu" type="url" inputMode="url" autoComplete="off" placeholder="Ví dụ: drive.google.com/…" value={values.link} error={problems.link} onChange={(e) => set({ link: e.target.value })} />
        <Textarea label="Ghi chú" maxLength={5000} value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}

function Choice<V extends string>(props: { label: string; options: { value: V; label: string }[]; value: V; onValueChange: (value: V) => void }) {
  return <div><p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">{props.label}</p><Segmented {...props} /></div>;
}

/** What has to be learned before this. Closed at first: most lessons simply follow the one above them. */
function Needs({ topic, topics, value, error, onChange }: { topic: TopicDTO; topics: TopicDTO[]; value: string[]; error?: string; onChange: (needs: string[]) => void }) {
  const [open, setOpen] = useState(value.length > 0);
  const own = new Set(subtree(topics, topic.id).map(({ id }) => id));
  const others = inOrder(topics).filter(({ id }) => !own.has(id) && !subtree(topics, id).some((one) => one.id === topic.id));
  if (!others.length) return null;
  return (
    <div>
      <p className="mb-1.5 text-[0.8125rem] font-semibold">Cần học trước</p>
      {!open ? <Button onClick={() => setOpen(true)}>Chọn bài cần học trước</Button> : (
        <div role="group" aria-label="Cần học trước" className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-(--flat-trough) px-3 py-1.5">
          {others.map(({ id, name, level }) => (
            <div key={id} style={{ paddingLeft: level * 20 }}>
              <Checkbox checked={value.includes(id)} label={<span className="wrap-anywhere">{name}</span>}
                onCheckedChange={(on) => onChange(on === true ? [...value, id] : value.filter((one) => one !== id))} />
            </div>
          ))}
        </div>
      )}
      <p role="alert" className="mt-1.5 text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{error}</p>
    </div>
  );
}
