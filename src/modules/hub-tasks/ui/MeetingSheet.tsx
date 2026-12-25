"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import { useId, useState, type RefObject } from "react";
import type { When } from "@/modules/calendar/eventForm";
import { WhenFields } from "@/modules/calendar/ui/WhenFields";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { meetingInput, meetingProblems, readMeeting, type MeetingValues } from "../calendar-view";
import type { HubEventDTO } from "../domain";
import { hostOf } from "../links";
import { clip } from "../queries";

export interface MeetingSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hubId: string;
  /** The one to edit, or null for a new one. */
  meeting: HubEventDTO | null;
  /** When a new one is, as far as it is known. */
  start?: When;
  reload: (id: string) => Promise<HubEventDTO>;
  /** Something was saved or deleted. */
  onChanged: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Adds, edits or deletes a meeting of the hub. The room itself is elsewhere: here is only the link to it. */
export function MeetingSheet({ open, onOpenChange, hubId, meeting, start, reload, onChanged, returnFocus }: MeetingSheetProps) {
  const id = useId(), { timezone } = usePerson(), [deleting, setDeleting] = useState(false);
  const form = useEditForm<HubEventDTO, MeetingValues>({
    latest: meeting,
    read: (one) => readMeeting(one, timezone, start),
    check: meetingProblems,
    send: (changed, values, opts) => (meeting ? api("PATCH", `/hub-events/${meeting.id}`, meetingInput(changed, values), opts) : api("POST", `/hubs/${hubId}/events`, meetingInput(values, values), opts)),
    reload: () => reload(meeting!.id),
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    onChanged();
    toast({ title: meeting ? "Đã lưu lịch họp" : `Đã thêm lịch họp “${clip(result.saved.title)}”`, tone: "success" });
  }
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={meeting ? "Sửa lịch họp" : "Thêm lịch họp"} returnFocus={returnFocus}
        description="Cả nhóm thấy buổi họp này và được báo khi nó thay đổi."
        footer={<>
          <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
          <Button variant="primary" type="submit" form={id} loading={form.saving}>{meeting ? "Lưu thay đổi" : "Lưu lịch họp"}</Button>
        </>}>
        <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {meeting?.link && (
            <a href={meeting.link} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2.5 rounded-2xl bg-(--flat-chip) px-3 py-2 text-sm font-semibold hover:underline">
              <ExternalLink aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">Mở phòng họp <span className="font-normal text-(--text-2)">({hostOf(meeting.link)})</span><span className="sr-only">, mở ở tab mới</span></span>
            </a>
          )}
          <Field label="Tên buổi họp" autoComplete="off" maxLength={120} placeholder="Ví dụ: Chốt phần mạch" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
          <WhenFields value={values} problems={problems} onChange={set} />
          <Field label="Địa điểm" autoComplete="off" maxLength={200} placeholder="Ví dụ: Thư viện tầng 2" value={values.location} error={problems.location} onChange={(e) => set({ location: e.target.value })} />
          <Field label="Link phòng họp" type="url" inputMode="url" autoComplete="off" maxLength={2000} placeholder="https://meet.google.com/…" hint="Tạo phòng ở Google Meet hoặc Zoom rồi dán link vào đây."
            value={values.link} error={problems.link} onChange={(e) => set({ link: e.target.value })} />
          <FormNotes form={form} />
          {meeting && <Button variant="danger" className="justify-self-start" disabled={form.saving} onClick={() => setDeleting(true)}><Trash2 aria-hidden />Xóa lịch họp</Button>}
        </form>
      </Sheet>
      {meeting && (
        <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa lịch họp này?" version={meeting.version} returnFocus={returnFocus}
          description={`“${clip(meeting.title, 120)}” biến mất với cả nhóm và không khôi phục được. Mọi người được báo.`}
          run={async (opts) => {
            await api("DELETE", `/hub-events/${meeting.id}`, undefined, opts);
            form.reset();
            onOpenChange(false);
            onChanged();
            toast({ title: `Đã xóa lịch họp “${clip(meeting.title)}”` });
          }}
          reload={() => reload(meeting.id)} />
      )}
    </>
  );
}
