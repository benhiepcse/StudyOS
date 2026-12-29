"use client";

import { useQueryClient } from "@tanstack/react-query";
import { hubKey } from "@/modules/hubs/queries";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import type { InsightDTO, SprintDTO } from "../domain";
import { insightKey } from "../overview-queries";
import type { HubWork } from "../queries";
import { Part } from "./Part";

const BOXES = [
  { name: "good", label: "Điều làm tốt", placeholder: "Ví dụ: Chia việc rõ từ đầu" },
  { name: "bad", label: "Điều chưa tốt", placeholder: "Ví dụ: Ghép mạch quá muộn" },
  { name: "next", label: "Lần sau sẽ làm gì", placeholder: "Ví dụ: Thử mạch từ tuần đầu" },
] as const;
type Values = Record<(typeof BOXES)[number]["name"], string>;

/** What the hub learned from a sprint. Written when it is finished; everybody can change it. */
export function Retro({ sprint, work }: { sprint: SprintDTO; work: HubWork }) {
  const cache = useQueryClient();
  const form = useEditForm<SprintDTO, Values>({
    latest: sprint,
    read: (one) => ({ good: one?.retro?.good ?? "", bad: one?.retro?.bad ?? "", next: one?.retro?.next ?? "" }),
    send: (_, values, opts) => api("PUT", `/sprints/${sprint.id}/retro`, values, opts),
    reload: () => work.newestSprint(sprint.id),
  });
  useLeaveGuard(form.dirty);
  // Reopened by somebody else while this person writes: the text stays, and saving says why it cannot be saved.
  const open = sprint.state === "completed" || form.dirty, { retro } = sprint;

  async function save() {
    const result = await form.save();
    if (typeof result === "string") return;
    cache.setQueryData<InsightDTO>(insightKey(work.hubId, sprint.id), (old) => old?.sprint ? { ...old, sprint: { ...old.sprint, info: result.saved } } : old);
    void cache.invalidateQueries({ queryKey: hubKey(work.hubId) });
    toast({ title: "Đã lưu phần nhìn lại", tone: "success" });
  }
  if (!open) {
    return (
      <Part title="Nhìn lại Sprint">
        <p className="text-sm text-(--text-2)">Khi Sprint kết thúc, cả nhóm viết ở đây điều làm tốt, điều chưa tốt và lần sau sẽ làm gì.</p>
        {retro && <dl className="mt-3 grid gap-3 text-sm">{BOXES.map(({ name, label }) => retro[name] && <div key={name}><dt className="font-semibold">{label}</dt><dd className="wrap-anywhere whitespace-pre-line">{retro[name]}</dd></div>)}</dl>}
      </Part>
    );
  }
  return (
    <Part title="Nhìn lại Sprint">
      <form ref={form.formRef} noValidate aria-label="Nhìn lại Sprint" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="-mt-1.5 text-[0.8125rem] text-(--text-2)">Viết chung cho cả nhóm, ai cũng sửa được. Nói về cách làm việc, không nói về từng người.</p>
        <div className="grid items-start gap-4 md:grid-cols-3">
          {BOXES.map(({ name, label, placeholder }) => <Textarea key={name} label={label} rows={4} maxLength={2000} placeholder={placeholder} value={form.values[name]} error={form.problems[name]} onChange={(e) => form.set({ [name]: e.target.value })} />)}
        </div>
        <FormNotes form={form} />
        <div className="flex justify-end gap-2">
          {form.dirty && <Button disabled={form.saving} onClick={form.reset}>Bỏ thay đổi</Button>}
          <Button type="submit" variant="primary" loading={form.saving}>Lưu phần nhìn lại</Button>
        </div>
      </form>
    </Part>
  );
}
