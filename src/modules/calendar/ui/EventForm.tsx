"use client";

import { Lock, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Switch } from "@/shared/ui/Switch";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import type { Clash, EventDTO, EventKind } from "../domain";
import { eventInput, eventProblems, readEvent, type EventValues } from "../eventForm";
import { useCalendarWrites, useEvent } from "../eventQueries";
import { FormSheet, useSaved, type FormSheetProps } from "./FormSheet";
import { LoadNote } from "./LoadNote";
import { SubjectSelect } from "./SubjectSelect";
import { WhenFields } from "./WhenFields";

const KINDS: { value: EventKind; label: string }[] = [{ value: "class", label: "Học" }, { value: "exam", label: "Thi" }, { value: "meeting", label: "Họp" }, { value: "other", label: "Khác" }];
type SavedEvent = EventDTO & { warnings?: Clash[] };

export interface EventFormProps extends FormSheetProps {
  /** The event to edit; the form loads it. Leave it out for a new one. */
  eventId?: string;
  /** What a new event has at first, such as the time that was picked in the calendar. */
  start?: Partial<EventValues>;
}

/** Adds, edits or deletes a single event. Keep it mounted and use `open`: what was typed is still there after closing it by accident. */
export const EventForm = (props: EventFormProps) => <OneEvent key={props.eventId ?? JSON.stringify(props.start ?? null)} {...props} />;

function OneEvent({ open, onOpenChange, eventId, start }: EventFormProps) {
  const { timezone } = usePerson(), query = useEvent(eventId, open), event = query.data ?? null;
  const { newestEvent, changed: refresh } = useCalendarWrites();
  const { saved, finish } = useSaved({ open, onOpenChange });
  const [deleting, setDeleting] = useState(false);
  const unlockKey = useSaveKey(), unlocking = useRef<number>(undefined);
  const form = useEditForm<SavedEvent, EventValues>({
    latest: event,
    read: (record) => readEvent(record, timezone, start),
    check: eventProblems,
    async send(changed, values, opts) {
      if (!eventId) return api("POST", "/events", eventInput(values, values), opts);
      const input = eventInput(changed, values);
      let { version } = opts;
      // The server moves a locked event only once it has been unlocked. The person switched the lock off before they could
      // reach the time, so that goes first, on its own. A second try repeats it with the same key and gets the same answer.
      if (input.start && (event!.locked || unlocking.current === version)) {
        unlocking.current = version;
        ({ version } = await api<EventDTO>("PATCH", `/events/${eventId}`, { locked: false }, { version, idempotencyKey: unlockKey.keyFor(version) }));
        input.locked = values.locked;
      }
      return api("PATCH", `/events/${eventId}`, input, { ...opts, version });
    },
    reload: () => newestEvent(eventId!),
  });
  const { values, problems, set } = form;
  // An exam opens in the form of its own. Here it is one that is being made, or an event that became one elsewhere.
  const exam = values.kind === "exam", held = Boolean(event?.kind === "exam" || (event?.locked && values.locked));

  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return onOpenChange(false);
    finish({ title: eventId ? `Đã lưu “${result.saved.title}”` : `Đã thêm “${result.saved.title}”`, warnings: result.saved.warnings ?? [] });
  }
  const pickKind = (kind: EventKind) => set({ kind, ...(kind === "exam" ? { locked: true } : !eventId && values.kind === "exam" ? { locked: false } : {}) });

  return (
    <>
      <FormSheet {...{ open, onOpenChange, form, saved }} title={eventId ? "Sửa sự kiện" : "Thêm sự kiện"} submit={eventId ? "Lưu thay đổi" : "Lưu sự kiện"} onSubmit={() => void save()}
        loading={eventId && !event ? <LoadNote what="sự kiện" query={query} /> : undefined}>
        <Field label="Tên sự kiện" autoComplete="off" maxLength={200} placeholder="Ví dụ: Thi giữa kỳ Toán" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
        <div>
          <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Loại</p>
          <Segmented label="Loại" options={KINDS} value={values.kind} onValueChange={pickKind} />
        </div>
        <SubjectSelect value={values.subjectId} error={problems.subjectId} onPick={(subjectId) => set({ subjectId })} />
        <WhenFields value={values} problems={problems} onChange={set} disabled={held} />
        {event?.kind === "exam" && <div><ButtonLink href={`/exams?exam=${event.id}`}>Đổi giờ ở trang Lịch thi</ButtonLink></div>}
        {exam
          ? <p className="flex gap-2 text-sm"><Lock aria-hidden className="mt-0.5 size-4 shrink-0" />Giờ thi luôn khóa trên lịch, chỉ đổi được ở trang Lịch thi.</p>
          : <Switch label="Khóa giờ" hint={held ? "Đang khóa. Tắt khóa để đổi giờ." : "Giờ của sự kiện đã khóa không đổi được cho đến khi mở khóa."} checked={values.locked} onCheckedChange={(locked) => set({ locked })} />}
        <Field label="Địa điểm" autoComplete="off" maxLength={200} placeholder="Ví dụ: Hội trường A" value={values.location} error={problems.location} onChange={(e) => set({ location: e.target.value })} />
        <Textarea label="Ghi chú" maxLength={5000} value={values.notes} error={problems.notes} onChange={(e) => set({ notes: e.target.value })} />
        {eventId && <div><Button variant="danger" onClick={() => setDeleting(true)}><Trash2 aria-hidden />Xóa sự kiện</Button></div>}
      </FormSheet>
      {event && (
        <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa sự kiện này?" version={event.version} description={`“${event.title}” sẽ bị xóa, không khôi phục được.`}
          run={async (opts) => {
            await api("DELETE", `/events/${event.id}`, undefined, opts);
            form.reset();
            onOpenChange(false);
            refresh();
            toast({ title: `Đã xóa “${event.title}”` });
          }}
          reload={() => newestEvent(event.id)} />
      )}
    </>
  );
}
