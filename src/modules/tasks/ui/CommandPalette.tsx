"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ListTodo, NotebookPen, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSubjects } from "@/modules/academic/queries";
import type { SubjectColor } from "@/modules/academic/schema";
import { useHubs } from "@/modules/hubs/queries";
import { bodyOf, type NoteDTO } from "@/modules/notes/domain";
import { NOTES, type NotePage, useNoteWrites } from "@/modules/notes/queries";
import { HubIcon } from "@/modules/hubs/ui/HubIcon";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { mayLeave } from "@/shared/http/useLeaveGuard";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { plain } from "@/shared/ui/Combobox";
import { Dialog } from "@/shared/ui/Dialog";
import { IconButton } from "@/shared/ui/IconButton";
import { NAV, SETTINGS } from "@/shared/ui/nav";
import { toast } from "@/shared/ui/Toast";
import { Trough } from "@/shared/ui/Trough";
import type { TaskDTO } from "../domain";
import { TASKS, useTaskWrites } from "../queries";

const WAIT = 200; // ms without typing before the server is asked
interface Row { id: string; group: string; label: string; icon: ReactNode; note?: string; run: () => void }

/** Search on every screen, by the button or Ctrl+K: goes to a screen, a subject, a hub, a task or a note, or makes a task or a note of what is typed. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault(); // the browser's own search
      if (!document.querySelector("[data-modal]")) setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <IconButton label="Tìm nhanh" size="touch" aria-keyshortcuts="Control+K Meta+K" onClick={() => setOpen(true)}><Search aria-hidden /></IconButton>
      <Dialog open={open} onOpenChange={setOpen} title="Tìm nhanh"><Palette close={() => setOpen(false)} /></Dialog>
    </>
  );
}

/** Block, so that it keeps its size outside a flex row. */
const Dot = ({ color }: { color: SubjectColor }) => <span className="m-[3px] block size-2.5 rounded-full" style={{ background: `var(--mod-${color})` }} />;

function Palette({ close }: { close: () => void }) {
  const id = useId(), router = useRouter(), saveKey = useSaveKey(), { refreshLists } = useTaskWrites(), { put } = useNoteWrites();
  const [typed, setTyped] = useState(""), [asked, setAsked] = useState("");
  const [picked, setPicked] = useState<string | null>(null); // null: the first row
  const [saving, setSaving] = useState(false), [failure, setFailure] = useState("");
  const text = typed.trim();
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text), WAIT);
    return () => clearTimeout(timer);
  }, [text]);

  const subjects = useSubjects().data, hubs = useHubs().data?.items;
  const tasks = useQuery({
    queryKey: [...TASKS, "list", "palette", asked], enabled: asked !== "",
    queryFn: () => api<{ items: TaskDTO[] }>("GET", `/tasks?${new URLSearchParams({ q: asked, limit: "6" })}`),
  });
  const notes = useQuery({
    queryKey: [...NOTES, "palette", asked], enabled: asked !== "",
    queryFn: () => api<NotePage>("GET", `/notes?${new URLSearchParams({ q: asked, limit: "6" })}`),
  });
  // Only an answer to what is typed now: Enter must not open a task of the word before.
  const answered = text !== "" && asked === text && !tasks.isPending && !notes.isPending;

  const go = (href: string) => () => {
    if (!mayLeave()) return;
    close();
    router.push(href);
  };
  async function add(kind: "task" | "note") {
    if (saving) return;
    setSaving(true);
    setFailure("");
    try {
      const opts = { idempotencyKey: saveKey.keyFor([kind, text]) };
      if (kind === "note") {
        const note = await api<NoteDTO>("POST", "/notes", { body: bodyOf(text) }, opts);
        saveKey.saved();
        put(note);
        close();
        if (mayLeave()) router.push(`/notes?note=${note.id}`);
        return;
      }
      const task = await api<TaskDTO>("POST", "/tasks", { title: text }, opts);
      saveKey.saved();
      void refreshLists();
      toast({ title: `Đã thêm “${task.title}”`, description: "Xem ở trang Task.", tone: "success" });
      close();
    } catch (error) {
      setFailure(messageOf(error));
      setSaving(false);
    }
  }

  const words = plain(text).split(" "), fits = (label: string) => words.every((word) => plain(label).includes(word));
  const rows: Row[] = [
    ...[...NAV, SETTINGS].filter(({ label, also = "" }) => fits(`${label} ${also}`)).map(({ href, label, icon: Icon }) => ({ id: href, group: "Màn hình", label, icon: <Icon />, run: go(href) })),
    ...(text ? subjects ?? [] : []).filter(({ name, archivedAt }) => !archivedAt && fits(name)).slice(0, 6).map((subject) => ({
      id: subject.id, group: "Môn học", label: subject.name, icon: <Dot color={subject.color} />, run: go(`/subjects/${subject.id}`),
    })),
    ...(text ? hubs ?? [] : []).filter(({ name }) => fits(name)).slice(0, 6).map((hub) => ({
      id: hub.id, group: "Nhóm", label: hub.name, icon: <HubIcon hub={hub} className="-m-1 size-6 rounded-lg" />, run: go(`/hubs/${hub.id}`),
    })),
    ...(answered ? tasks.data?.items ?? [] : []).map((task) => ({
      id: task.id, group: "Task", label: task.title, icon: task.status === "completed" ? <CircleCheck /> : <ListTodo />, note: task.status === "completed" ? "Đã xong" : undefined, run: go(`/tasks/${task.id}`),
    })),
    ...(answered ? notes.data?.items ?? [] : []).map((note) => ({ id: note.id, group: "Ghi chú", label: note.title || "Ghi chú mới", icon: <NotebookPen />, note: note.preview ? note.preview.slice(0, 30) : undefined, run: go(`/notes?note=${note.id}`) })),
    // Not before the search has an answer, or a quick Enter would add a task that is there already.
    ...(answered ? [{ id: "add", group: "Thêm mới", label: `Thêm task “${text}”`, icon: <Plus />, run: () => void add("task") }, { id: "note", group: "Thêm mới", label: `Tạo ghi chú “${text}”`, icon: <NotebookPen />, run: () => void add("note") }] : []),
  ];
  const active = Math.max(0, rows.findIndex((row) => row.id === picked));

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return; // Vietnamese input methods end a word with these keys
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (rows.length) setPicked(rows[(active + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]!.id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      rows[active]?.run();
    }
  }
  const groups = [...new Set(rows.map(({ group }) => group))];
  return (
    <>
      <Trough className="pl-4">
        <Search aria-hidden className="size-4 shrink-0 text-(--text-2)" />
        <input role="combobox" aria-label="Tìm màn hình, môn, nhóm, task, ghi chú" placeholder="Tìm màn hình, môn, nhóm, task, ghi chú" autoComplete="off" spellCheck={false} maxLength={200} value={typed} readOnly={saving}
          aria-expanded={rows.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={rows.length ? `${id}-${active}` : undefined}
          onChange={(e) => { setTyped(e.target.value); setPicked(null); setFailure(""); }} onKeyDown={onKeyDown}
          className="h-full w-full min-w-0 rounded-full bg-transparent pr-4 pl-2.5 text-sm outline-none placeholder:text-(--text-2) placeholder:opacity-100 pointer-coarse:text-base" />
      </Trough>
      <div id={`${id}-list`} role="listbox" aria-label="Kết quả" className="-mx-2 h-[min(340px,45dvh)] overflow-y-auto overscroll-contain" onMouseDown={(e) => e.preventDefault()}>
        {groups.map((group) => (
          <ul key={group} role="group" aria-label={group} className="pb-2">
            <li role="presentation" className="px-2.5 pt-1 pb-1 text-xs font-semibold text-(--text-2)">{group}</li>
            {rows.map((row, i) => row.group === group && (
              <li key={row.id} ref={i === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} id={`${id}-${i}`} role="option" aria-selected={i === active} onClick={row.run} onMouseMove={() => setPicked(row.id)}
                className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-sm select-none aria-selected:bg-(--primary-tint) pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0">
                <span aria-hidden className="shrink-0">{row.icon}</span>
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                {row.note && <span className="shrink-0 text-[0.8125rem] text-(--text-2) in-aria-selected:text-foreground">{row.note}</span>}
              </li>
            ))}
          </ul>
        ))}
      </div>
      <p role="status" className="text-[0.8125rem] text-(--text-2) empty:hidden">{saving ? "Đang thêm…" : text && !answered ? "Đang tìm…" : ""}</p>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure || (answered && tasks.error ? `Chưa tìm được task. ${messageOf(tasks.error)}` : "")}</p>
    </>
  );
}
