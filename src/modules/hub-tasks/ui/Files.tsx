"use client";

import { FileArchive, FileImage, FileSpreadsheet, FileText, LoaderCircle, Presentation, RotateCw, Trash2, Upload, X, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { agoText } from "@/modules/hubs/text";
import { useClock } from "@/modules/hubs/ui/useClock";
import { messageOf } from "@/shared/http/problems";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { IconButton } from "@/shared/ui/IconButton";
import type { FileDTO } from "../domain";
import { ACCEPT, extOf, fileProblem, sizeText } from "../files";
import { clip, type Docs } from "../queries";
import { LongList } from "./Part";
import { PartSection } from "./PartSection";

const ICONS: Record<string, LucideIcon> = {
  zip: FileArchive, png: FileImage, jpg: FileImage, jpeg: FileImage, webp: FileImage,
  xls: FileSpreadsheet, xlsx: FileSpreadsheet, ppt: Presentation, pptx: Presentation,
};

/** A file on its way. `failed` says why it is not there; `final` when sending it again cannot help. */
interface Sending { key: string; file: File; failed?: string; final?: boolean }

export interface FilesProps {
  docs: Pick<Docs, "attach" | "write" | "refresh">;
  /** Where a new file goes, under `/api/v1`. */
  to: string;
  files: FileDTO[];
  /** Two of these can be on the screen at once, the hub behind the panel of a task, so their names differ. */
  title: string;
  people: Map<string, MemberDTO>;
  /** Said while there is none. */
  empty: string;
  /** Under the list, such as how much room is left. */
  note?: string;
}

/** Files that the hub keeps for a task or for everybody. They are only ever downloaded: StudyOS never opens one. */
export function Files({ docs, to, files, title, people, empty, note }: FilesProps) {
  const box = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null), { now, timezone } = useClock();
  const [sending, setSending] = useState<Sending[]>([]), [deleting, setDeleting] = useState<{ file: FileDTO; open: boolean } | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  useLeaveGuard(sending.some(({ failed }) => !failed));

  /** One after the other, each with a key of its own: sent again after a lost answer, a file is still added once. */
  function send(one: Sending) {
    line.current = line.current.then(async () => {
      try {
        await docs.attach<FileDTO>(to, one.file, one.key);
        setSending((all) => all.filter(({ key }) => key !== one.key));
      } catch (error) {
        setSending((all) => all.map((other) => (other.key === one.key ? { ...one, failed: messageOf(error) } : other)));
      }
    });
  }
  function choose(chosen: File[]) {
    const all = chosen.map((file): Sending => {
      const problem = fileProblem(file.name, file.size);
      return { key: crypto.randomUUID(), file, ...(problem && { failed: problem.message, final: true }) };
    });
    setSending((old) => [...old, ...all]);
    all.filter(({ failed }) => !failed).forEach(send);
  }
  function again(one: Sending) {
    const fresh = { key: one.key, file: one.file };
    setSending((all) => all.map((other) => (other.key === one.key ? fresh : other)));
    send(fresh);
  }
  const about = (file: FileDTO) => {
    const who = file.uploadedBy && people.get(file.uploadedBy)?.name;
    return [sizeText(file.size), who, agoText(file.createdAt, timezone, now)].filter(Boolean).join(" · ");
  };
  return (
    <PartSection box={box} title={title} count={files.length || undefined} action={<>
      <input ref={input} type="file" multiple accept={ACCEPT} aria-label="Chọn file để tải lên" tabIndex={-1} className="hidden" onChange={(e) => {
        const chosen = [...(e.target.files ?? [])];
        e.target.value = ""; // so that the same file can be chosen again
        choose(chosen);
      }} />
      <Button onClick={() => input.current?.click()}><Upload aria-hidden />Tải file lên</Button>
    </>}>
      <ul aria-label="File đang tải lên" className="grid gap-1.5 empty:hidden">
        {sending.map((one) => (
          <li key={one.key} className="flex min-h-12 items-center gap-3 rounded-2xl bg-(--flat-chip) py-1.5 pr-0.5 pl-3 text-sm">
            {one.failed ? <X aria-hidden className="size-4 shrink-0 text-(--glass-danger-ink)" /> : <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
            <span className="grid min-w-0 flex-1"><span className="font-medium wrap-anywhere">{one.file.name}</span>
              <span role={one.failed ? "alert" : "status"} className={one.failed ? "text-[0.8125rem] font-medium text-(--glass-danger-ink)" : "text-[0.8125rem] text-(--text-2)"}>{one.failed ?? "Đang tải lên…"}</span></span>
            {one.failed && !one.final && <IconButton label={`Thử lại ${one.file.name}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => again(one)}><RotateCw aria-hidden /></IconButton>}
            {one.failed && <IconButton label={`Bỏ qua ${one.file.name}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => { setSending((all) => all.filter(({ key }) => key !== one.key)); box.current?.focus({ preventScroll: true }); }}><X aria-hidden /></IconButton>}
          </li>
        ))}
      </ul>
      {files.length > 0 ? (
        <LongList label="Danh sách file" long={files.length > 6}>
          <ul className="grid gap-1.5">
            {files.map((file) => {
              const Icon = ICONS[extOf(file.name)] ?? FileText;
              return (
                <li key={file.id} className="flex items-center gap-1 rounded-2xl bg-(--flat-chip) py-0.5 pr-0.5">
                  <a href={`/api/v1/hub-files/${file.id}`} download={file.name} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-2xl py-1.5 pl-3 text-sm -outline-offset-2 hover:underline">
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className="grid min-w-0"><span className="font-medium wrap-anywhere"><span className="sr-only">Tải về </span>{file.name}</span>
                      <span className="text-[0.8125rem] wrap-anywhere text-(--text-2)">{about(file)}{file.taskTitle && to.startsWith("/hubs/") && <span className="block">Trong task “{clip(file.taskTitle)}”</span>}</span></span>
                  </a>
                  <IconButton label={`Xóa file ${file.name}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => setDeleting({ file, open: true })}><Trash2 aria-hidden /></IconButton>
                </li>
              );
            })}
          </ul>
        </LongList>
      ) : !sending.length && <p className="text-sm text-(--text-2)">{empty}</p>}
      {note && <p className="text-[0.8125rem] text-(--text-2)">{note}</p>}
      {deleting && (
        <ConfirmDelete key={deleting.file.id} open={deleting.open} onOpenChange={(open) => setDeleting({ ...deleting, open })} returnFocus={box} title="Xóa file này?" version={1}
          description={`“${clip(deleting.file.name, 120)}” bị xóa hẳn với cả nhóm và không khôi phục được.`}
          run={({ idempotencyKey }) => docs.write("DELETE", `/hub-files/${deleting.file.id}`, undefined, { idempotencyKey })} reload={docs.refresh} />
      )}
    </PartSection>
  );
}
