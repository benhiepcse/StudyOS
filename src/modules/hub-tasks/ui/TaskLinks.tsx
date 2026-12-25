"use client";

import { Link2, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import type { LinkDTO } from "../domain";
import { fullUrl, hostOf, linkProblems } from "../links";
import { clip, type TaskParts } from "../queries";
import { PartSection, useDraft } from "./PartSection";

/** Links to files and pages elsewhere. StudyOS never opens them itself. */
export function TaskLinks({ parts, links }: { parts: TaskParts; links: LinkDTO[] }) {
  const box = useRef<HTMLElement>(null), opener = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false), [deleting, setDeleting] = useState<{ link: LinkDTO; open: boolean } | null>(null);
  const form = useEditForm<{ version: number }, { url: string; title: string }>({
    latest: null,
    read: () => ({ url: "", title: "" }),
    check: linkProblems,
    send: async (_, { url, title }, opts) => { await parts.write("POST", `/hub-tasks/${parts.id}/links`, { url: fullUrl(url), title }, opts); return { version: 1 }; },
  });
  useDraft(form.dirty && (form.values.url + form.values.title).trim() !== "");
  const close = () => { setAdding(false); opener.current?.focus(); };
  return (
    <PartSection box={box} title="Liên kết" count={links.length || undefined}
      action={<IconButton ref={opener} label="Thêm link" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus aria-hidden /></IconButton>}>
      {adding && (
        <form ref={form.formRef} noValidate aria-label="Thêm link" className="grid gap-3 rounded-2xl bg-(--flat-chip) p-3" onSubmit={async (e) => { e.preventDefault(); if (typeof (await form.save()) !== "string") close(); }}>
          <Field autoFocus label="Địa chỉ" type="url" inputMode="url" autoComplete="off" maxLength={2000} placeholder="https://" value={form.values.url} error={form.problems.url} onChange={(e) => form.set({ url: e.target.value })} />
          <Field label="Tên link" autoComplete="off" maxLength={120} placeholder="Ví dụ: Tài liệu MQTT" value={form.values.title} error={form.problems.title} onChange={(e) => form.set({ title: e.target.value })} />
          <FormNotes form={form} />
          <div className="flex justify-end gap-2">
            <Button disabled={form.saving} onClick={() => { form.reset(); close(); }}>Hủy</Button>
            <Button type="submit" variant="primary" loading={form.saving}>Lưu link</Button>
          </div>
        </form>
      )}
      {links.length > 0 ? (
        <ul className="grid gap-1.5">
          {links.map((link) => (
            <li key={link.id} className="flex items-center gap-1 rounded-2xl bg-(--flat-chip) py-0.5 pr-0.5">
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-2xl py-1.5 pl-3 text-sm -outline-offset-2 hover:underline">
                <Link2 aria-hidden className="size-4 shrink-0" />
                {/* The host is never cut off: its end is what says whose it is. */}
                <span className="grid min-w-0"><span className="font-medium wrap-anywhere">{link.title}</span><span className="text-[13px] wrap-anywhere text-(--text-2)">{hostOf(link.url)}<span className="sr-only">, mở ở tab mới</span></span></span>
              </a>
              <IconButton label={`Xóa link ${link.title}`} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => setDeleting({ link, open: true })}><Trash2 aria-hidden /></IconButton>
            </li>
          ))}
        </ul>
      ) : !adding && <p className="text-sm text-(--text-2)">Gắn tài liệu, bản vẽ hay mã nguồn để cả nhóm mở nhanh.</p>}
      {deleting && (
        <ConfirmDelete key={deleting.link.id} open={deleting.open} onOpenChange={(open) => setDeleting({ ...deleting, open })} returnFocus={box} title="Xóa link này?" version={1}
          description={`“${clip(deleting.link.title, 120)}” biến mất với cả nhóm. Tệp ở ${hostOf(deleting.link.url)} vẫn còn.`}
          run={({ idempotencyKey }) => parts.write("DELETE", `/hub-links/${deleting.link.id}`, undefined, { idempotencyKey })} reload={parts.refresh} />
      )}
    </PartSection>
  );
}
