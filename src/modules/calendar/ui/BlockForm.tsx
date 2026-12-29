"use client";

import { CalendarX2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Combobox } from "@/shared/ui/Combobox";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { DateField } from "@/shared/ui/DateField";
import { FormNotes } from "@/shared/ui/FormNotes";
import type { ModalProps } from "@/shared/ui/ModalPanel";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Switch } from "@/shared/ui/Switch";
import { TimeField } from "@/shared/ui/TimeField";
import { toast } from "@/shared/ui/Toast";
import type { BlockDTO, UnscheduledItem } from "../domain";
import { afterDue, blockProblems, blockTimes, overnight, readBlock, taskInput, taskValue, type BlockValues } from "../form";
import { useBlock, useBlockWrites, useOpenTasks, useUnscheduled } from "../queries";
import { BlockStates } from "./BlockItem";

export interface BlockFormProps extends Pick<ModalProps, "open" | "onOpenChange" | "returnFocus"> {
  /** The session to edit, or null for a new one. */
  block: BlockDTO | null;
  /** What a new session starts with: a task as `taskValue` writes it, a date "2026-12-28", times "14:30". Any part can be left out. */
  start?: Partial<Pick<BlockValues, "taskId" | "date" | "start" | "end">>;
  /** The task the form was opened for: one of a hub with a session already is not among those waiting. */
  also?: UnscheduledItem;
}

/** Adds or edits a work session, in a sheet on a phone and a dialog from 768 px. It needs nothing around it but the shell.
    `onOpenChange(false)` tells that it closes: saved, deleted or given up. Keep `block` and `start` until it opens again. */
export function BlockForm(props: BlockFormProps) {
  const { block, start } = props;
  return <Form key={block?.id ?? JSON.stringify(start ?? {})} {...props} />;
}

function Form({ open, onOpenChange, returnFocus, block, start, also }: BlockFormProps) {
  const id = useId(), { timezone, weekStart } = usePerson();
  const today = localParts(useNow(), timezone).date;
  const writes = useBlockWrites(), latest = useBlock(block);
  const tasks = useOpenTasks(open && !block), waiting = useUnscheduled(open && !block);
  const lockKey = useSaveKey();
  // A task of a hub that is no longer theirs cannot be opened.
  const place = latest?.taskId ? `/tasks/${latest.taskId}` : latest?.hub ? `/hubs/${latest.hub.id}?task=${latest.hubTaskId}` : null;
  const [locking, setLocking] = useState<boolean | null>(null); // what the switch is on its way to
  const [lockFailure, setLockFailure] = useState("");
  const [deleting, setDeleting] = useState(false);

  const setLocked = ({ id, version }: BlockDTO, locked: boolean) =>
    api<BlockDTO>("PATCH", `/time-blocks/${id}`, { locked }, { version, idempotencyKey: lockKey.keyFor([id, version, locked]) }).then((saved) => { lockKey.saved(); return saved; });

  const form = useEditForm<BlockDTO, BlockValues>({
    latest,
    read: (record) => readBlock(record, timezone, start),
    check: blockProblems,
    send: async (_, values, opts) => {
      if (block) return api("PATCH", `/time-blocks/${block.id}`, blockTimes(values), opts);
      const saved = await api<BlockDTO>("POST", "/time-blocks", { ...taskInput(values.taskId), ...blockTimes(values) }, opts);
      if (!values.locked) return saved;
      // The server makes every session unlocked. It is there now, so a failure from here on must not look like "not saved".
      return setLocked(saved, true).catch((error) => {
        toast({ title: "Phiên đã có nhưng chưa khóa được", description: messageOf(error), tone: "error" });
        return saved;
      });
    },
    reload: () => writes.reload(block!.id),
  });
  const { values, problems, set } = form;
  const locked = locking ?? (latest ? latest.locked : values.locked);
  const busy = form.saving || locking !== null;
  // A message about the end can come from any of the three, so a change of one clears all of them.
  const setTimes = (changes: Partial<BlockValues>) => set({ date: values.date, start: values.start, end: values.end, ...changes });

  function close() {
    form.reset();
    setLockFailure("");
    onOpenChange(false);
  }

  async function save() {
    // Saving a session without a place asks for its place, also at the old time, which may be free again.
    if (latest?.displaced) set({ place: true });
    const result = await form.save();
    if (result === "failed") return;
    if (result !== "unchanged") {
      writes.put(result.saved);
      toast({ title: block ? "Đã lưu phiên" : `Đã xếp phiên cho “${result.saved.taskTitle}”`, description: result.saved.conflict === "DEADLINE_MOVED" ? "Phiên kết thúc sau hạn của task."
        : result.saved.conflict === "BEFORE_LEARNING" ? "Phiên ôn này đứng trước lúc học xong bài." : undefined, tone: "success" });
    }
    close();
  }

  /** Locking is a request of its own, at once: the server refuses a new time together with the unlock. */
  async function toggleLock(on: boolean) {
    if (!latest) return set({ locked: on });
    setLocking(on);
    setLockFailure("");
    try {
      const saved = await setLocked(latest, on);
      form.follow(saved);
      writes.put(saved);
    } catch (error) {
      if (isCode(error, "VERSION_CONFLICT")) {
        await writes.reload(latest.id).catch(() => {});
        setLockFailure("Phiên vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy thử lại.");
      } else setLockFailure(messageOf(error));
    }
    setLocking(null);
  }

  const mine = tasks.data?.map(({ id, title, dueAt }) => ({ value: id, label: title, dueAt, hub: "" }));
  // Of the tasks of hubs only those without a session to come are known here.
  const theirs = [...waiting.data?.items ?? [], ...also && !waiting.data?.items.some(({ id }) => id === also.id) ? [also] : []].filter(({ source }) => source === "hub_task").map((one) => ({ value: taskValue(one), label: one.title, dueAt: one.dueAt, hub: one.hub?.name ?? "" }));
  const all = mine && [...mine, ...theirs ?? []], dueAt = all?.find(({ value }) => value === values.taskId)?.dueAt;
  const options = all?.map(({ value, label, dueAt, hub }) => ({ value, label, note: [hub, dueAt && dayLabel(localParts(dueAt, timezone).date, today)].filter(Boolean).join(" · ") || undefined }));
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }} title={block ? "Sửa phiên" : "Xếp phiên"} returnFocus={returnFocus}
        footer={<>
          <Button disabled={busy} onClick={close}>Hủy</Button>
          <Button variant="primary" type="submit" form={id} disabled={locking !== null} loading={form.saving}>Lưu phiên</Button>
        </>}>
        <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {latest ? (
            <div className="grid gap-2">
              <p className="text-[0.9375rem] font-semibold wrap-anywhere">{place ? <Link href={place} className="underline decoration-1 underline-offset-4">{latest.taskTitle}</Link> : latest.taskTitle}</p>
              <BlockStates block={latest} explain />
            </div>
          ) : (
            <div className="grid justify-items-start gap-2">
              <Combobox className="w-full" label="Task" options={options ?? []} value={options?.some(({ value }) => value === values.taskId) ? values.taskId : ""} onValueChange={(taskId) => set({ taskId })}
                error={problems.taskId ?? problems.hubTaskId ?? (tasks.error && !options ? "Chưa tải được danh sách task." : undefined)}
                hint={!options ? "Đang tải danh sách task…" : options.length ? "Gõ để tìm trong các task chưa xong." : "Không còn task nào chưa xong. Hãy thêm task trước."} />
              {tasks.error && !options && <Button loading={tasks.isFetching} onClick={() => void tasks.refetch()}>Thử lại</Button>}
            </div>
          )}
          <DateField label="Ngày" today={today} weekStart={weekStart} disabled={!!latest && locked} value={values.date} error={problems.date ?? problems["start.date"]} onValueChange={(date) => setTimes({ date })} />
          <div>
            <div className="grid grid-cols-2 gap-3">
              <TimeField label="Bắt đầu" disabled={!!latest && locked} value={values.start} error={problems.start ?? problems["start.time"]} onValueChange={(start) => setTimes({ start })} />
              <TimeField label="Kết thúc" disabled={!!latest && locked} value={values.end} error={problems.end ?? problems["end.date"] ?? problems["end.time"]} onValueChange={(end) => setTimes({ end })} />
            </div>
            <p aria-live="polite" className="mt-1.5 text-[0.8125rem] text-(--text-2) empty:hidden">{overnight(values) ? "Phiên kết thúc vào ngày hôm sau." : ""}</p>
            <p aria-live="polite" className="mt-1.5 text-[0.8125rem] font-medium empty:hidden">{!latest && dueAt && afterDue(values, dueAt, timezone) && <span className="flex items-start gap-1.5"><CalendarX2 aria-hidden className="mt-px size-4 shrink-0 text-(--glass-danger-ink)" />Phiên kết thúc sau hạn của task ({dayLabel(localParts(dueAt, timezone).date, today)}, {localParts(dueAt, timezone).time}).</span>}</p>
          </div>
          <Switch label="Khóa giờ" hint={latest && locked ? "Mở khóa để đổi ngày giờ." : "Phiên khóa thì không dời được."} checked={locked} disabled={busy} onCheckedChange={(on) => void toggleLock(on)} />
          <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{lockFailure}</p>
          <FormNotes form={form} />
          {block && <Button variant="danger" disabled={busy} className="justify-self-start" onClick={() => setDeleting(true)}><Trash2 aria-hidden />Xóa phiên</Button>}
        </form>
      </Sheet>
      {latest && (
        <ConfirmDelete open={deleting} onOpenChange={setDeleting} title="Xóa phiên này?" version={latest.version} returnFocus={returnFocus}
          description={`Phiên của “${latest.taskTitle}” sẽ bị xóa. Task vẫn còn.`}
          run={async (opts) => {
            await writes.remove(latest.id, opts);
            toast({ title: "Đã xóa phiên" });
            close();
          }}
          reload={() => writes.reload(latest.id)} />
      )}
    </>
  );
}
