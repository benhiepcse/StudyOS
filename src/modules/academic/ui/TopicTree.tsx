"use client";

import { ArrowRightLeft, ChevronRight, ClipboardPaste, Clock, Copy, Ellipsis, ExternalLink, ListPlus, ListTodo, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { minutesText } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Checkbox } from "@/shared/ui/Checkbox";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { cn } from "@/shared/ui/utils";
import { useTopics, useTopicWrites } from "../topic-queries";
import { DIFFICULTY_NAMES } from "../topicForm";
import { childrenOf, inOrder, LEVEL_NAMES, MAX_LEVELS, progressOf, spotOf, subtree, withMoves, type Placed, type Spot, type TopicDTO } from "../tree";
import { DragTopics, DropMark, Grip, TopicRows, useLifted } from "./DragTopics";
import { MoveTopic } from "./MoveTopic";
import { PasteTopics } from "./PasteTopics";
import { TopicSheet } from "./TopicSheet";

type Row = Placed<TopicDTO>;
/** What is open beside the list: one thing at a time. */
type Asked = { kind: "edit" | "move" | "delete" | "paste"; topic: Row | null };
const INDENT = 20;
const MANY = 60; // rows; a longer tree starts with its chapters closed

/** What a subject consists of: chapters, sections and lessons. Lessons can be ticked, and everything can be moved. */
export function TopicTree({ subjectId }: { subjectId: string }) {
  const query = useTopics(subjectId), writes = useTopicWrites(subjectId), card = useRef<HTMLElement>(null);
  const topics = useMemo(() => query.data && withMoves(query.data, writes.moves), [query.data, writes.moves]);
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set()), [adding, setAdding] = useState<Spot | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null), [shown, setShown] = useState(false);
  const ask = useCallback((kind: Asked["kind"], topic: Row | null) => { setAsked({ kind, topic }); setShown(true); }, []);
  // Making a lesson into a chapter takes its task away from it, which is the person's to allow.
  const [handing, setHanding] = useState<{ name: string; go: () => void } | null>(null);

  const rows = useMemo(() => inOrder(topics ?? []), [topics]), progress = useMemo(() => progressOf(topics ?? []), [topics]);
  const long = rows.length > MANY, isOpen = useCallback((id: string) => toggled.has(id) === long, [toggled, long]);
  const toggle = (id: string) => setToggled((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const unfold = (id: string | null) => { if (id && !isOpen(id)) toggle(id); };
  const hidden = new Set(rows.filter(({ id, hasChildren }) => hasChildren && !isOpen(id)).flatMap(({ id }) => subtree(topics!, id).slice(1).map((one) => one.id)));
  const visible = rows.filter(({ id }) => !hidden.has(id));

  /** Runs `go` at once, or after the person agrees that the task of `parentId` moves to the lesson inside. */
  const under = (parentId: string | null, go: (moveTask: boolean) => void) => {
    const parent = rows.find(({ id }) => id === parentId);
    if (!parent?.task || parent.hasChildren) return go(false);
    setHanding({ name: parent.name, go: () => go(true) });
  };
  const move = (topic: TopicDTO, spot: Spot) => under(spot.parentId === topic.parentId ? null : spot.parentId, (moveTask) => { unfold(spot.parentId); void writes.move(topic, spot, moveTask); });
  // The menu that asks for the field gives the focus back to its button as it closes; this gives it to the field instead.
  const wantsField = useRef(false);
  const onMenuClosed = (event: Event) => {
    if (!wantsField.current) return;
    wantsField.current = false;
    event.preventDefault();
    card.current?.querySelector<HTMLElement>("[data-adder] input")?.focus();
  };
  const addInside = (topic: Row) => { wantsField.current = true; unfold(topic.id); setAdding({ parentId: topic.id, index: childrenOf(topics!, topic.id).length }); };
  const addBelow = (topic: Row) => { wantsField.current = true; const { parentId, index } = spotOf(topics!, topic.id); setAdding({ parentId, index: index + 1 }); };

  const all = { done: 0, total: 0 };
  for (const { id, level } of rows) if (level === 0) { all.done += progress.get(id)!.done; all.total += progress.get(id)!.total; }
  /** The row below which the new one is typed: the last one inside what stands before it. */
  const above = adding && topics && (() => {
    const before = childrenOf(topics, adding.parentId)[adding.index - 1];
    const inside = new Set(before ? subtree(topics, before.id).map(({ id }) => id) : [adding.parentId]);
    return visible.filter(({ id }) => inside.has(id)).at(-1)?.id ?? null;
  })();
  const adder = (spot: Spot, end: boolean) => <AddTopic key={end ? "end" : `${spot.parentId}`} {...{ subjectId, spot, end }} level={spot.parentId ? rows.find(({ id }) => id === spot.parentId)!.level + 1 : 0}
    under={under} onAdded={() => { if (!end) setAdding({ ...spot, index: spot.index + 1 }); }} onClose={() => { setAdding(null); card.current?.focus(); }} />;
  const newest = asked?.topic && (rows.find(({ id }) => id === asked.topic!.id) ?? asked.topic);
  const dialog = { open: shown, onOpenChange: setShown };
  return (
    <Card ref={card} aria-labelledby="topics" tabIndex={-1} data-guide-id="topic-tree" className="outline-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="topics" className="text-lg leading-7 font-bold">Nội dung môn</h2>
        <Button data-guide-id="topic-paste" onClick={() => ask("paste", null)}><ClipboardPaste aria-hidden />Dán danh sách</Button>
      </div>
      {!topics ? <LoadNote what="nội dung môn" query={query} /> : (
        <>
          {all.total > 0 && <Progress className="mt-3" label="Đã học" value={all.done} max={all.total} valueText={`${all.done}/${all.total} bài`} />}
          <div className="mt-2">
            {rows.length ? (
              <DragTopics topics={topics} isOpen={isOpen} onMove={move}>
                <TopicRows label="Chương, mục và bài">
                  {visible.map((topic) => (
                    <TopicRow key={topic.id} topic={topic} busy={writes.busy.has(topic.id)} open={isOpen(topic.id)} count={progress.get(topic.id)!} needs={namesOf(topics, topic.needs)}
                      onMenuClosed={onMenuClosed} onToggle={() => toggle(topic.id)} onTick={(done) => void writes.task(topic, done)}
                      below={adding && above === topic.id ? adder(adding, false) : null}
                      menu={<>
                        <MenuItem icon={<Pencil aria-hidden />} onSelect={() => ask("edit", topic)}>Sửa</MenuItem>
                        {topic.level + 1 < MAX_LEVELS && <MenuItem icon={<ListPlus aria-hidden />} onSelect={() => addInside(topic)}>Thêm {LEVEL_NAMES[topic.level + 1]!.toLowerCase()} bên trong</MenuItem>}
                        <MenuItem icon={<Plus aria-hidden />} onSelect={() => addBelow(topic)}>Chèn {LEVEL_NAMES[topic.level]!.toLowerCase()} phía dưới</MenuItem>
                        {topic.level + 1 < MAX_LEVELS && <MenuItem icon={<ClipboardPaste aria-hidden />} onSelect={() => ask("paste", topic)}>Dán danh sách vào trong</MenuItem>}
                        <MenuSeparator />
                        {!topic.hasChildren && (topic.task ? <MenuItem icon={<ListTodo aria-hidden />} href={`/tasks/${topic.task.id}`}>Mở task</MenuItem>
                          : <MenuItem icon={<ListTodo aria-hidden />} onSelect={() => void writes.task(topic)}>Tạo task</MenuItem>)}
                        <MenuItem icon={<ArrowRightLeft aria-hidden />} onSelect={() => ask("move", topic)}>Chuyển tới…</MenuItem>
                        <MenuItem icon={<Copy aria-hidden />} onSelect={() => void writes.duplicate(topic)}>Nhân bản</MenuItem>
                        <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => ask("delete", topic)}>Xóa {LEVEL_NAMES[topic.level]!.toLowerCase()}</MenuItem>
                      </>} />
                  ))}
                </TopicRows>
              </DragTopics>
            ) : <p className="py-2 text-sm text-(--text-2)">Chia môn thành chương, mục và bài để theo dõi đã học tới đâu. Có sẵn mục lục hay đề cương thì bấm “Dán danh sách”.</p>}
          </div>
          {adder({ parentId: null, index: rows.filter(({ level }) => level === 0).length }, true)}
        </>
      )}
      {topics && asked?.kind === "paste" && <PasteTopics key={newest?.id ?? "top"} {...{ subjectId, topics, ...dialog }} parent={newest ?? null} />}
      {topics && newest && asked?.kind === "edit" && <TopicSheet key={newest.id} topic={newest} {...{ topics, ...dialog }} />}
      {topics && newest && asked?.kind === "move" && shown && <MoveTopic key={newest.id} topic={newest} {...{ topics, ...dialog }} onMove={(spot) => move(newest, spot)} />}
      {newest && asked?.kind === "delete" && (
        <ConfirmDelete key={newest.id} {...dialog} title={`Xóa ${LEVEL_NAMES[newest.level]!.toLowerCase()} này?`} version={newest.version} returnFocus={card}
          description={`“${newest.name}”${newest.hasChildren ? ` và ${subtree(topics!, newest.id).length - 1} mục bên trong` : ""} sẽ bị xóa, không khôi phục được. Task đã tạo từ các bài vẫn còn.`}
          run={(opts) => writes.remove(newest, opts)} reload={() => writes.refresh()} />
      )}
      <Dialog open={handing !== null} onOpenChange={() => setHanding(null)} title="Chuyển task sang bài bên trong?" description={`“${handing?.name}” đang có task. Khi có bài bên trong, nó thành một chương hoặc mục, và task sẽ thuộc về bài đầu tiên bên trong.`}
        footer={<><Button onClick={() => setHanding(null)}>Hủy</Button><Button variant="primary" onClick={() => { const { go } = handing!; setHanding(null); go(); }}>Chuyển task</Button></>} />
    </Card>
  );
}

const namesOf = (topics: TopicDTO[], ids: string[]) => ids.flatMap((id) => topics.find((topic) => topic.id === id)?.name ?? []);

function TopicRow({ topic, busy, open, count, needs, onMenuClosed, onToggle, onTick, below, menu }: {
  topic: Row; busy: boolean; open: boolean; count: { done: number; total: number }; needs: string[]; onMenuClosed: (event: Event) => void; onToggle: () => void; onTick: (done: boolean) => void; below: ReactNode; menu: ReactNode;
}) {
  const indent = topic.level * INDENT, lifted = useLifted() === topic.id, [wanted, setWanted] = useState<boolean | null>(null);
  // The tick shows at once. Once the server has answered, what it says counts.
  const [was, setWas] = useState(busy);
  if (was !== busy) { setWas(busy); if (!busy) setWanted(null); }
  const done = wanted ?? topic.task?.status === "completed", all = topic.hasChildren && count.done === count.total;
  return (
    <>
      <li data-topic={topic.id} data-row className={cn("relative border-b border-(--separator) last:border-0", lifted && "opacity-40")}>
        <DropMark topic={topic} indent={indent} />
        <div style={{ paddingLeft: indent }} className="flex min-h-11 items-center gap-1 py-1">
          <Grip topic={topic} />
          {topic.hasChildren ? (
            <button type="button" aria-expanded={open} aria-label={`${open ? "Thu gọn" : "Mở"} ${topic.name}`} onClick={onToggle}
              className="grid size-8 shrink-0 place-items-center rounded-full -outline-offset-2 hover:bg-(--flat-chip) pointer-coarse:size-11">
              <ChevronRight aria-hidden className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
            </button>
          ) : (
            <Checkbox className="w-8 shrink-0 justify-center pl-1.5 pointer-coarse:w-11" label={<span className="sr-only">Đã học: {topic.name}</span>} checked={done}
              onCheckedChange={(on) => { if (busy) return; setWanted(on === true); onTick(on === true); }} />
          )}
          <div className="min-w-0 flex-1 py-1">
            <p className={cn("text-sm leading-5 wrap-anywhere", topic.level === 0 ? "font-semibold" : "font-medium", (all || (!topic.hasChildren && done)) && "text-(--text-2)", !topic.hasChildren && done && "line-through")}>{topic.name}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.8125rem] text-(--text-2) empty:hidden [&_svg]:size-3.5 [&_svg]:shrink-0">
              {!topic.hasChildren && topic.durationMin && <span className="flex items-center gap-1"><Clock aria-hidden />{minutesText(topic.durationMin)}</span>}
              {!topic.hasChildren && topic.difficulty !== "medium" && <span>{DIFFICULTY_NAMES[topic.difficulty]}</span>}
              {topic.priority === "high" && <span>Quan trọng</span>}
              {needs.length > 0 && <span className="flex min-w-0 items-center gap-1"><Lock aria-hidden /><span className="wrap-anywhere">Sau: {needs.join(", ")}</span></span>}
              {topic.link && <a href={topic.link} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 rounded font-medium text-(--glass-accent-ink) underline underline-offset-2"><ExternalLink aria-hidden />Tài liệu</a>}
            </p>
            {topic.notes && <p className="text-[0.8125rem] wrap-anywhere whitespace-pre-line text-(--text-2)">{topic.notes}</p>}
          </div>
          {topic.hasChildren && <span className="shrink-0 px-1 text-[0.8125rem] text-(--text-2) tabular-nums"><span className="sr-only">Đã học </span>{count.done}/{count.total}</span>}
          <Menu align="end" onClosed={onMenuClosed} trigger={<IconButton label={`Tùy chọn cho ${topic.name}`} className="bg-transparent hover:bg-(--flat-chip)"><Ellipsis aria-hidden /></IconButton>}>{menu}</Menu>
        </div>
      </li>
      {below && <li style={{ paddingLeft: indent }} className="border-b border-(--separator) py-2 last:border-0">{below}</li>}
    </>
  );
}

/** Takes one name after another with Enter. At the end of the list it is always there, elsewhere until it is closed. */
function AddTopic({ subjectId, spot, level, end, under, onAdded, onClose }: {
  subjectId: string; spot: Spot; level: number; end: boolean; under: (parentId: string | null, go: (moveTask: boolean) => void) => void; onAdded: () => void; onClose: () => void;
}) {
  const { refresh } = useTopicWrites(subjectId), name = useRef<HTMLInputElement>(null), what = LEVEL_NAMES[level]!, moveTask = useRef(false);
  const form = useEditForm<TopicDTO, { name: string }>({
    latest: null,
    read: () => ({ name: "" }),
    check: (values) => ({ name: values.name.trim() ? undefined : `Nhập tên ${what.toLowerCase()}.` }),
    send: (_, values, opts) => api("POST", "/topics", { subjectId, name: values.name, ...spot, moveTask: moveTask.current }, opts),
  });
  async function add(hands: boolean) {
    moveTask.current = hands;
    const result = await form.save();
    if (typeof result === "string") return;
    await refresh();
    onAdded();
    name.current?.focus();
  }
  return (
    <form ref={form.formRef} noValidate data-adder={end ? undefined : ""} aria-label={end ? "Thêm chương" : `Thêm ${what.toLowerCase()}`} className={cn("grid gap-2", end && "mt-3")}
      onKeyDown={(e) => { if (e.key === "Escape" && !end) { e.stopPropagation(); onClose(); } }}
      onSubmit={(e) => { e.preventDefault(); if (form.values.name.trim()) under(spot.parentId, (hands) => void add(hands)); else void add(false); }}>
      <div className="flex items-start gap-2">
        <Field ref={name} autoFocus={!end} label={`${what} mới`} autoComplete="off" maxLength={120} className="flex-1" value={form.values.name} error={form.problems.name}
          onChange={(e) => form.set({ name: e.target.value })} />
        <Button type="submit" loading={form.saving} className="mt-[26px]">Thêm</Button>
        {!end && <IconButton label="Đóng ô thêm" onClick={onClose} className="mt-[26px]"><X aria-hidden /></IconButton>}
      </div>
      <FormNotes form={form} />
    </form>
  );
}
