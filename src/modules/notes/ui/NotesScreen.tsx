"use client";

import { ChevronDown, Folder, NotebookPen, NotebookText, SearchX, SquarePen, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { SearchField } from "@/shared/ui/SearchField";
import { Sheet } from "@/shared/ui/Sheet";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { cn } from "@/shared/ui/utils";
import { groupNotes, type NoteRow } from "../domain";
import { useFolders, useNotes } from "../queries";
import { Folders } from "./Folders";
import { NotePane } from "./NotePane";
import "./notes.css";

const NEW = "new", WAIT = 250;

/** /notes: folders, the list and the note that is open, as in the notes of a phone. What is open is in the address, so that
    Back leads from a note to the list. */
export function NotesScreen() {
  const params = useSearchParams(), folder = params.get("folder"), open = params.get("note");
  const [typed, setTyped] = useState(""), [q, setQ] = useState(""), [picking, setPicking] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), WAIT);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = useNotes(folder, q), folders = useFolders();
  const rows = useMemo(() => list.data?.pages.flatMap(({ items }) => items) ?? [], [list.data]);
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;

  // A new note keeps its pane when it gets its id: the text in it is being written.
  const [drafts, setDrafts] = useState(0), [born, setBorn] = useState<{ id: string; draft: number } | null>(null);
  const pane = open === NEW ? `new ${drafts}` : open && born?.id === open ? `new ${born.draft}` : open;
  const pushed = useRef(false);
  const go = (next: { folder?: string | null; note?: string | null }, push = false) => {
    const to = new URLSearchParams();
    const [inside, note] = [next.folder === undefined ? folder : next.folder, next.note === undefined ? open : next.note];
    if (inside) to.set("folder", inside);
    if (note) to.set("note", note);
    const address = to.size ? `?${to}` : window.location.pathname;
    if (push) { pushed.current = true; window.history.pushState(null, "", address); } else window.history.replaceState(null, "", address);
  };
  const write = () => {
    setDrafts((n) => n + 1);
    go({ note: NEW, folder: folder === "trash" ? null : folder }, !open);
  };
  const back = () => { if (pushed.current) { pushed.current = false; window.history.back(); } else go({ note: null }); };
  const pick = (next: string | null) => { setPicking(false); setTyped(""); go({ folder: next, note: null }); };

  const name = folder === "trash" ? "Đã xóa gần đây" : folder ? folders.data?.folders.find(({ id }) => id === folder)?.name ?? "Thư mục" : "Tất cả ghi chú";
  const panel = folders.data ? <Folders data={folders.data} current={folder} onPick={pick} /> : <LoadNote what="thư mục" query={folders} />;
  return (
    <>
      <div className={cn(open && "max-md:sr-only")}>
        <PageHeader title="Ghi chú" actions={<Button data-guide-id="note-new" variant="primary" onClick={write}><SquarePen aria-hidden />Ghi chú mới</Button>} />
      </div>
      <Card material="dense" data-open={open ? "" : undefined} className="notes p-0">
        <div className="notes__folders overflow-y-auto p-3">{panel}</div>
        <div data-guide-id="note-list" className="notes__list flex flex-col">
          <div className="grid shrink-0 gap-2.5 p-3 pb-2">
            <Button className="justify-between lg:hidden" onClick={() => setPicking(true)}>
              <span className="flex min-w-0 items-center gap-2">{folder === "trash" ? <Trash2 aria-hidden /> : folder ? <Folder aria-hidden /> : <NotebookText aria-hidden />}<span className="truncate">{name}</span></span><ChevronDown aria-hidden />
            </Button>
            <SearchField label="Tìm trong ghi chú" maxLength={200} value={typed} onValueChange={setTyped} />
          </div>
          <div role="region" aria-label="Danh sách ghi chú" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 -outline-offset-4">
            {!list.data ? <LoadNote what="ghi chú" query={list} /> : rows.length === 0 ? (
              q ? <EmptyState icon={<SearchX />} title="Không tìm thấy ghi chú nào" />
                : folder === "trash" ? <EmptyState icon={<Trash2 />} title="Không có gì ở đây" description="Ghi chú đã xóa ở lại đây 30 ngày." />
                : <EmptyState icon={<NotebookPen />} title="Chưa có ghi chú nào" description="Ghi lại bài giảng, ý tưởng, hay danh sách việc cần mua." action={<Button onClick={write}>Viết ghi chú đầu tiên</Button>} />
            ) : (
              <>
                {list.error && <p role="alert" className="py-2 text-[0.8125rem] font-medium text-(--glass-danger-ink)">Danh sách có thể đã cũ. {messageOf(list.error)}</p>}
                {(folder === "trash" ? [{ name: "", notes: rows }] : groupNotes(rows, today, (at) => localParts(at, timezone).date)).map((group) => (
                  <section key={group.name} aria-label={group.name || name} className="mb-3">
                    {group.name && <h2 className="px-2.5 pt-1.5 pb-1 text-[0.8125rem] font-bold">{group.name}</h2>}
                    <ul className="grid gap-0.5">
                      {group.notes.map((note) => <Row key={note.id} note={note} active={note.id === open} today={today} timezone={timezone} folder={folder ? undefined : folders.data?.folders.find(({ id }) => id === note.folderId)?.name} onOpen={() => go({ note: note.id }, !open)} />)}
                    </ul>
                  </section>
                ))}
                {list.hasNextPage && <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} className="mx-auto flex">Xem thêm</Button>}
              </>
            )}
          </div>
        </div>
        <div className="notes__note">
          {pane ? (
            <NotePane key={pane} id={open === NEW ? null : open} folderId={folder && folder !== "trash" ? folder : null} folders={folders.data?.folders ?? []} onBack={back} onClose={() => go({ note: null })}
              onCreated={(id) => { setBorn({ id, draft: drafts }); go({ note: id }); }} />
          ) : (
            <div className="grid h-full place-items-center"><EmptyState icon={<NotebookPen />} title="Chọn một ghi chú để đọc" description="Hoặc viết một ghi chú mới." /></div>
          )}
        </div>
      </Card>
      <Sheet open={picking} onOpenChange={setPicking} title="Thư mục">{panel}</Sheet>
    </>
  );
}

function Row({ note, active, today, timezone, folder, onOpen }: { note: NoteRow; active: boolean; today: string; timezone: string; folder?: string; onOpen: () => void }) {
  const { date, time } = localParts(note.editedAt, timezone);
  return (
    <li>
      <button type="button" aria-current={active ? "true" : undefined} onClick={onOpen} className="grid w-full gap-0.5 rounded-xl px-2.5 py-2 text-left -outline-offset-2 hover:bg-(--flat-chip) aria-[current]:bg-(--primary-tint)">
        <span className="truncate text-[0.9375rem] leading-5 font-semibold">{note.title || "Ghi chú mới"}</span>
        <span className="flex min-w-0 gap-2 text-[0.8125rem] leading-[18px] text-(--text-2) in-aria-[current]:text-foreground"><span className="shrink-0">{date === today ? time : dayLabel(date, today)}</span><span className="min-w-0 truncate">{note.preview || "Không có thêm nội dung"}</span></span>
        {folder && <span className="flex min-w-0 items-center gap-1.5 text-xs text-(--text-2) in-aria-[current]:text-foreground"><Folder aria-hidden className="size-3 shrink-0" /><span className="truncate">{folder}</span></span>}
      </button>
    </li>
  );
}
