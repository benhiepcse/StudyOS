"use client";

import { Hourglass, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { invalid } from "@/shared/http/errors";
import { isCode } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Combobox } from "@/shared/ui/Combobox";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { HubTaskDTO } from "../domain";
import { STATUS_NAMES } from "../plan";
import { clip, type HubWork, type TaskParts } from "../queries";
import { loopText, openWaits, startedEarly } from "../timeline";
import { openTask } from "./address";
import { PartSection } from "./PartSection";

const quoted = (tasks: HubTaskDTO[], most = 3) =>
  tasks.slice(0, most).map(({ title }) => `“${clip(title)}”`).join(", ") + (tasks.length > most ? ` và ${tasks.length - most} việc khác` : "");

/** Said at the top of the task: it is being worked on, and something it has to wait for is not done. Nothing is forbidden. */
export function EarlyNote({ task, tasks }: { task: HubTaskDTO; tasks: HubTaskDTO[] }) {
  if (!startedEarly(task, tasks)) return null;
  return (
    <p className="flex gap-2 rounded-2xl bg-(--flat-chip) p-3 text-sm">
      <Hourglass aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />
      <span className="min-w-0 wrap-anywhere">Việc này đang làm trong khi {quoted(openWaits(task, tasks))} chưa xong. Hỏi lại nhóm để khỏi phải làm lại.</span>
    </p>
  );
}

/** The tasks that have to be done before this one. */
export function TaskDeps({ task, work, parts }: { task: HubTaskDTO; work: HubWork; parts: TaskParts }) {
  const { tasks } = work.data!, box = useRef<HTMLElement>(null), opener = useRef<HTMLButtonElement>(null);
  useRowFocus(box);
  const [adding, setAdding] = useState(false), [removing, setRemoving] = useState<string[]>([]);
  const path = `/hub-tasks/${task.id}/deps`;
  const saved = (next: HubTaskDTO) => { work.put(next); void parts.refresh().catch(() => {}); };
  const form = useEditForm<HubTaskDTO, { waitsFor: string }>({
    latest: null,
    read: () => ({ waitsFor: "" }),
    check: ({ waitsFor }) => ({ waitsFor: waitsFor ? undefined : "Chọn một task." }),
    send: async (_, { waitsFor }, opts) => {
      try {
        return await api("POST", path, { waitsFor }, opts);
      } catch (error) {
        if (!isCode(error, "DEPENDENCY_LOOP")) throw error;
        const { tasks: newest } = await work.refresh().catch(() => work.data!); // the other half of the loop may be new
        throw invalid({ waitsFor: [loopText(newest, task.id, waitsFor)] });
      }
    },
  });
  const waits = tasks.filter(({ id }) => task.waitsFor.includes(id)), held = tasks.filter(({ waitsFor, status }) => status !== "done" && waitsFor.includes(task.id));
  const free = tasks.filter(({ id }) => id !== task.id && !task.waitsFor.includes(id));
  const close = () => { form.reset(); setAdding(false); opener.current?.focus(); };

  async function remove(other: HubTaskDTO) {
    setRemoving((all) => [...all, other.id]);
    try {
      saved(await api<HubTaskDTO>("DELETE", path, { waitsFor: other.id }));
    } catch (error) {
      toast({ title: `Chưa bỏ được “${clip(other.title)}”`, description: work.reason(error, task), tone: "error" });
    }
    setRemoving((all) => all.filter((id) => id !== other.id));
  }
  return (
    <PartSection box={box} title="Chờ task khác" count={waits.length || undefined}
      action={<IconButton ref={opener} label="Thêm task phải chờ" aria-expanded={adding} onClick={() => (adding ? close() : setAdding(true))}><Plus aria-hidden /></IconButton>}>
      {adding && (
        <form ref={form.formRef} noValidate aria-label="Thêm task phải chờ" className="grid gap-3 rounded-2xl bg-(--flat-chip) p-3" onSubmit={async (e) => {
          e.preventDefault();
          const result = await form.save();
          if (typeof result === "string") return;
          saved(result.saved);
          close();
        }}>
          {free.length ? (
            <Combobox label="Task phải xong trước" hint="Gõ vài chữ trong tên để tìm" value={form.values.waitsFor} error={form.problems.waitsFor} onValueChange={(waitsFor) => form.set({ waitsFor })}
              options={[...free.filter(({ status }) => status !== "done"), ...free.filter(({ status }) => status === "done")].map(({ id, title, status }) => ({ value: id, label: title, note: STATUS_NAMES[status] }))} />
          ) : <p className="text-sm">Nhóm không còn task nào khác để chọn.</p>}
          <FormNotes form={form} />
          <div className="flex justify-end gap-2">
            <Button disabled={form.saving} onClick={close}>Hủy</Button>
            {free.length > 0 && <Button type="submit" variant="primary" loading={form.saving}>Thêm</Button>}
          </div>
        </form>
      )}
      {waits.length > 0 ? (
        <ul className="grid gap-1.5">
          {waits.map((other) => (
            <li key={other.id} data-row="" className="flex items-center gap-1 rounded-2xl bg-(--flat-chip) py-0.5 pr-0.5">
              <button type="button" onClick={() => openTask(other.id)} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl py-1.5 pl-3 text-left text-sm font-medium -outline-offset-2 hover:underline">
                <span className="min-w-0 flex-1 wrap-anywhere">{other.title}</span>
                {other.status === "done" ? <Badge tone="completed">Xong</Badge> : <Badge tone="progress" icon={Hourglass}>Chưa xong</Badge>}
              </button>
              <IconButton label={`Không chờ ${other.title} nữa`} disabled={removing.includes(other.id)} className="bg-transparent hover:bg-(--flat-trough)" onClick={() => void remove(other)}><X aria-hidden /></IconButton>
            </li>
          ))}
        </ul>
      ) : !adding && <p className="text-sm text-(--text-2)">Không phải chờ việc nào.</p>}
      {held.length > 0 && <p className="text-[0.8125rem] wrap-anywhere text-(--text-2)">Đang chờ task này: {quoted(held)}.</p>}
    </PartSection>
  );
}
