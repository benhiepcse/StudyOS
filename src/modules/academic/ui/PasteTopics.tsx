"use client";

import { TriangleAlert } from "lucide-react";
import { useDeferredValue, useId, useState } from "react";
import { api } from "@/shared/http/client";
import { fieldErrors, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { Sheet } from "@/shared/ui/Sheet";
import { Switch } from "@/shared/ui/Switch";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import { blocks, MAX_TOPICS, parseOutline, problemText } from "../outline";
import { useTopicWrites } from "../topic-queries";
import { LEVEL_NAMES, MAX_LEVELS, type Placed, type TopicDTO } from "../tree";

const EXAMPLE = "Chương 1. Giới hạn\n  1.1 Giới hạn dãy số\n  1.2 Giới hạn hàm số\nChương 2. Đạo hàm\n  - Quy tắc tính\n  - Ứng dụng";

/** Adds many chapters and lessons at once from a table of contents, and shows first what it makes of it. */
export function PasteTopics({ subjectId, topics, parent, open, onOpenChange }: { subjectId: string; topics: TopicDTO[]; parent: Placed<TopicDTO> | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const id = useId(), saveKey = useSaveKey(), { set } = useTopicWrites(subjectId);
  const [text, setText] = useState(""), [saving, setSaving] = useState(false), [failure, setFailure] = useState(""), [moveTask, setMoveTask] = useState(false);
  const base = parent ? parent.level + 1 : 0, seen = useDeferredValue(text), { items, problems } = parseOutline(seen, MAX_LEVELS - base, MAX_TOPICS - topics.length);
  const empty = !text.trim(), blocked = problems.some(blocks), hands = Boolean(parent?.task && !parent.hasChildren);

  async function save() {
    setSaving(true);
    setFailure("");
    const body = { subjectId, parentId: parent?.id ?? null, text, moveTask };
    try {
      set(await api<TopicDTO[]>("POST", "/topics/paste", body, { idempotencyKey: saveKey.keyFor(body) }));
      saveKey.saved();
      onOpenChange(false);
      setText("");
      toast({ title: `Đã thêm ${items.length} mục`, tone: "success" });
    } catch (error) {
      setFailure(Object.values(fieldErrors(error)).flat().join(" ") || messageOf(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }} title="Dán danh sách" description={parent ? `Thêm vào cuối “${parent.name}”.` : "Dán mục lục hoặc đề cương. Dòng thụt vào là phần nằm bên trong dòng trên."}
      footer={<>
        <Button disabled={saving} onClick={() => onOpenChange(false)}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={saving} disabled={empty || blocked || (hands && !moveTask)}>{empty || blocked ? "Thêm" : `Thêm ${items.length} mục`}</Button>
      </>}>
      <form id={id} className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Textarea data-first-focus label="Danh sách" rows={7} placeholder={EXAMPLE} value={text} onChange={(e) => { setText(e.target.value); setFailure(""); }} spellCheck={false} />
        {hands && <Switch label="Chuyển task sang bài đầu tiên" hint={`“${parent!.name}” đang có task. Có bài bên trong thì nó không còn là một bài nữa.`} checked={moveTask} onCheckedChange={setMoveTask} />}
        {!empty && (
          <section aria-label="Xem trước">
            <p className="mb-1.5 text-[0.8125rem] font-semibold">Xem trước</p>
            {problems.length > 0 && items.length > 0 && (
              <ul className="mb-2 grid gap-1 text-[0.8125rem]">
                {problems.slice(0, 6).map((problem) => <li key={`${problem.kind}${problem.line}`} className="flex gap-1.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" /><span className="min-w-0 wrap-anywhere">{problemText(problem)}</span></li>)}
                {problems.length > 6 && <li>Và {problems.length - 6} dòng khác.</li>}
              </ul>
            )}
            <ol className="max-h-72 overflow-y-auto overscroll-contain rounded-2xl bg-(--flat-trough) px-4 py-2 text-sm">
              {items.slice(0, 200).map(({ name, level, line }) => (
                <li key={line} style={{ paddingLeft: level * 20 }} className="flex items-baseline gap-2 py-1">
                  <span className="w-14 shrink-0 text-xs text-(--text-2)">{LEVEL_NAMES[level + base]}</span><span className={level + base === 0 ? "min-w-0 font-semibold wrap-anywhere" : "min-w-0 wrap-anywhere"}>{name}</span>
                </li>
              ))}
              {items.length > 200 && <li className="py-1 text-(--text-2)">Và {items.length - 200} mục nữa.</li>}
            </ol>
          </section>
        )}
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
      </form>
    </Sheet>
  );
}
