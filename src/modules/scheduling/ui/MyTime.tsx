"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { showMinutes } from "@/modules/calendar/plan";
import { PartSection, useDraft } from "@/modules/hub-tasks/ui/PartSection";
import { messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { useEffort, useEffortWrite } from "../queries";
import { DoSoon } from "./DoSoon";

/** How many minutes I still need for my part of a hub task. Nobody else in the hub can see it. */
export function MyTime({ hubTaskId }: { hubTaskId: string }) {
  const query = useEffort(hubTaskId), write = useEffortWrite(), saveKey = useSaveKey(), saved = query.data;
  const [typed, setTyped] = useState<string | null>(null), [problem, setProblem] = useState(""), [note, setNote] = useState(""), [saving, setSaving] = useState(false);
  const before = saved?.remainingMin?.toString() ?? "", text = typed ?? before, dirty = typed !== null && typed.trim() !== before;
  useDraft(dirty);
  const change = (next: string) => { setTyped(next); setProblem(""); setNote(""); };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const value = text.trim(), minutes = value ? Number(value) : null;
    if (minutes !== null && (!/^\d+$/.test(value) || minutes > 60_000)) return setProblem("Nhập số phút, ví dụ 90.");
    if (!dirty) return setNote("Không có gì thay đổi.");
    setSaving(true);
    try {
      await write(hubTaskId, minutes, saveKey.keyFor([hubTaskId, minutes]));
      saveKey.saved();
      setTyped((now) => (now === typed ? null : now)); // typed on while it was being saved
      setNote("Đã lưu.");
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <PartSection title="Giờ của tôi" action={<DoSoon task={{ hubTaskId }} />}>
      {!saved ? <LoadNote what="giờ của bạn" query={query} /> : (
        <form noValidate aria-label="Giờ của tôi" className="grid gap-2" onSubmit={(e) => void save(e)}>
          <div className="flex items-end gap-2">
            <Field label="Tôi còn cần (phút)" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" className="flex-1" value={text}
              aria-invalid={problem ? true : undefined} aria-describedby="my-time-help" onChange={(e) => change(e.target.value)} />
            <Button type="submit" loading={saving}>Lưu giờ</Button>
          </div>
          <div id="my-time-help" className="grid gap-1.5 text-[0.8125rem]">
            <p role="alert" className="font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
            <p className="flex items-center gap-1.5 text-(--text-2)"><Lock aria-hidden className="size-3.5 shrink-0" />Chỉ mình bạn thấy số này. App dùng nó để xếp lịch cho bạn.</p>
          </div>
          {saved.remainingMin === null && saved.suggestedMin !== null && typed === null && (
            <Button className="w-fit" onClick={() => change(String(saved.suggestedMin))}>Dùng gợi ý {showMinutes(saved.suggestedMin)}</Button>
          )}
          <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink) empty:hidden">{note}</p>
        </form>
      )}
    </PartSection>
  );
}
