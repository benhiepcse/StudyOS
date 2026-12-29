"use client";

import { useState } from "react";
import { reasonOf } from "@/modules/academic/topic-queries";
import { showMinutes } from "@/modules/calendar/plan";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { isCode } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { Select } from "@/shared/ui/Select";
import { Textarea } from "@/shared/ui/Textarea";
import { toast } from "@/shared/ui/Toast";
import type { Rating, SessionDTO } from "../domain";
import { useStudyWrites } from "../queries";
import type { OutcomeInput } from "../schema";
import { missingChoices, RATINGS } from "../view";

/** What became of a session. Nothing is taken as learned before the person says so. A review starts with writing down what is
    still known, and ends with how well that went. */
export function Answer({ session, title, planId, onDone }: { session: Pick<SessionDTO, "id" | "kind" | "startAt" | "endAt" | "version"> & Partial<Pick<SessionDTO, "missingMin" | "recallNote">>; title: string; planId: string; onDone?: () => void }) {
  const writes = useStudyWrites(), saveKey = useSaveKey(), plan = usePlanner(), choices = missingChoices(session);
  const [busy, setBusy] = useState(""), [failure, setFailure] = useState(""), [partial, setPartial] = useState(false), [recall, setRecall] = useState(session.recallNote ?? "");
  const [missing, setMissing] = useState(() => session.missingMin ?? choices.find((one) => one >= 15) ?? choices[0]!);
  const review = session.kind === "review" || session.kind === "group" || session.kind === "final";
  async function send(body: OutcomeInput, what: string) {
    setBusy(what);
    setFailure("");
    try {
      const { learned } = await writes.answer(session.id, session.version, body, saveKey.keyFor([session.id, session.version, body]));
      saveKey.saved();
      const again = { label: "Xếp lại", onClick: () => plan({ trigger: "rebalance_study", studyPlanId: planId }) };
      if (body.outcome === "done") { if (learned) toast({ title: `Đã học xong “${title}”`, tone: "success" }); }
      else toast({ title: body.outcome === "missed" ? "Đã ghi là chưa học" : `Đã ghi: còn thiếu ${showMinutes(body.missingMin)}`, description: "Phần này chưa có chỗ trên lịch.", action: again });
      onDone?.();
    } catch (error) {
      setFailure(isCode(error, "VERSION_CONFLICT") ? "Phiên vừa được sửa ở nơi khác. Đã tải bản mới, hãy thử lại." : reasonOf(error));
      void writes.refresh();
    } finally {
      setBusy("");
    }
  }
  const note = recall.trim() || null, off = busy !== "";
  return (
    <div className="grid gap-3">
      {review ? (
        <>
          <Textarea label="Bạn còn nhớ gì?" hint="Viết ra trước, rồi mới mở tài liệu để so. Có thể bỏ trống." rows={3} maxLength={5000} value={recall} onChange={(e) => setRecall(e.target.value)} />
          <div role="group" aria-label="Nhớ tới đâu" className="flex flex-wrap gap-2">
            {(Object.keys(RATINGS) as Rating[]).map((rating) => <Button key={rating} disabled={off} loading={busy === rating} onClick={() => void send({ outcome: "done", recallNote: note, recallRating: rating }, rating)}>{RATINGS[rating]}</Button>)}
            <Button disabled={off} loading={busy === "missed"} onClick={() => void send({ outcome: "missed" }, "missed")}>Chưa ôn</Button>
          </div>
        </>
      ) : partial ? (
        <div className="flex flex-wrap items-end gap-2">
          <Select className="min-w-36 flex-1" label="Còn thiếu bao lâu?" value={String(missing)} options={[...new Set([...choices, missing])].sort((a, b) => a - b).map((one) => ({ value: String(one), label: showMinutes(one) }))} onValueChange={(value) => setMissing(Number(value))} />
          <Button disabled={off} onClick={() => setPartial(false)}>Quay lại</Button>
          <Button variant="primary" loading={off} onClick={() => void send({ outcome: "partial", missingMin: missing }, "partial")}>Ghi lại</Button>
        </div>
      ) : (
        <div role="group" aria-label={`Phiên “${title}” thế nào`} className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={off} loading={busy === "done"} onClick={() => void send({ outcome: "done" }, "done")}>Đã học xong</Button>
          <Button disabled={off} onClick={() => setPartial(true)}>Còn thiếu</Button>
          <Button disabled={off} loading={busy === "missed"} onClick={() => void send({ outcome: "missed" }, "missed")}>Chưa học</Button>
        </div>
      )}
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
    </div>
  );
}
