"use client";

import { Check, Pause, Play, SkipForward, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { showMinutes } from "@/modules/calendar/plan";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { toast } from "@/shared/ui/Toast";
import { type Clock, clockMinutes, clockText, linkOf, nameOf } from "../clock";
import { lastChoice } from "../device";
import type { FocusAction, FocusDTO } from "../domain";
import { useFocusWrites } from "../queries";
import { useDoneAnswer } from "./DoneQuestion";
import { useLinks } from "./LinkField";
import { Ring } from "./Ring";
import { minutesProblem } from "./SessionForm";
import { SoundSwitch } from "./SoundSwitch";

export interface RunningProps {
  session: FocusDTO;
  clock: Clock;
  wanted?: string;
  onEnded: () => void;
  /** The session is saved: is its task done too? */
  onAsk: (session: FocusDTO) => void;
  onCorrect: (session: FocusDTO, minutes?: string) => void;
}

type Busy = FocusAction | "done" | "trim" | "swap" | null;

/** The session that runs or waits: its time, what it is for, and what can be done with it now. */
export function Running({ session, clock, wanted, onEnded, onAsk, onCorrect }: RunningProps) {
  const { act, start, refresh } = useFocusWrites(), subjects = useSubjects().data, router = useRouter();
  const [busy, setBusy] = useState<Busy>(null), [cancelling, setCancelling] = useState(false);
  const { answer, stillOpen } = useDoneAnswer();
  const { stoppedBy, phase, state } = clock, running = state === "running", studied = Math.floor(clock.focusMs / 60_000);
  const hasTask = !!(session.taskId || session.hubTaskId);
  const place = session.taskId ? `/tasks/${session.taskId}` : session.hub ? `/hubs/${session.hub.id}` : null, name = nameOf(session, subjects);
  const swap = wanted && wanted !== linkOf(session) ? wanted : null;

  async function run<T>(what: Busy, job: () => Promise<T>): Promise<T | undefined> {
    if (busy) return;
    setBusy(what);
    try { return await job(); } finally { setBusy(null); }
  }
  /** Tells what was written down. Without a session: it was too short to keep. */
  async function finish(): Promise<FocusDTO | null | undefined> {
    const saved = await act(session, "finish");
    if (saved === undefined) return;
    toast(saved ? { title: `Đã ghi ${showMinutes(Math.floor(saved.focusSec / 60))} học`, tone: "success" } : { title: "Phiên dưới 1 phút nên không được ghi" });
    onEnded();
    return saved;
  }
  const end = () => run("finish", async () => { const saved = await finish(); if (saved && await stillOpen(saved)) onAsk(saved); });
  const endWith = (done: boolean) => run(done ? "done" : "finish", async () => { const saved = await finish(); if (saved && done) await answer(saved); });
  /** Ends it with less than the clock says. The session is safe before the minutes go off it; if that fails the form has them. */
  const endAt = (minutes: string) => run("trim", async () => {
    const saved = await act(session, "finish");
    if (!saved) return;
    onEnded();
    try {
      if (Number(minutes) < Math.floor(saved.focusSec / 60)) await api("PATCH", `/focus/sessions/${saved.id}`, { minutes: Number(minutes) }, { version: saved.version });
      toast({ title: `Đã ghi ${showMinutes(Number(minutes))} học`, tone: "success" });
      if (await stillOpen(saved)) onAsk(saved);
    } catch (error) {
      toast({ title: "Đã kết thúc nhưng chưa bớt được phút", description: messageOf(error), tone: "error" });
      onCorrect(saved, minutes);
    }
    void refresh();
  });
  const change = () => run("swap", async () => {
    const saved = await finish();
    if (saved === undefined) return;
    try { await start(lastChoice(), swap!); router.replace("/focus", { scroll: false }); } catch (error) {
      toast({ title: "Chưa bắt đầu được", description: messageOf(error), tone: "error" });
    }
  });

  const label = stoppedBy === "target" ? "Hết giờ" : stoppedBy === "break_over" ? "Hết giờ nghỉ" : !running ? "Đang dừng" : phase === "break" ? "Đang nghỉ" : "Đang học";
  const cycle = session.cycle && (phase === "break" ? `Vòng ${clock.round} đã xong` : `Vòng ${clock.round}, nghỉ dài sau vòng ${Math.ceil(clock.round / session.cycle.rounds) * session.cycle.rounds}`);
  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-center md:gap-8">
      <Ring share={clock.share} resting={phase === "break"}>
        <span className="text-sm font-semibold text-(--text-2)">{label}</span>
        {/* Read by the minute; the seconds are for the eye. */}
        <span role="timer" aria-label={`${clock.leftMs === null ? "Đã học" : "Còn"} ${clockMinutes(clock)} phút`} className="font-heading text-5xl leading-none font-bold tracking-[-.03em] tabular-nums md:text-6xl"><span aria-hidden>{clockText(clock)}</span></span>
        {session.mode !== "stopwatch" && <span className="text-[0.8125rem] text-(--text-2)">Đã học {showMinutes(studied)}</span>}
      </Ring>
      <div className="grid min-w-0 gap-5">
        <div className="min-w-0">
          <h2 className="text-lg leading-6 font-bold wrap-anywhere">{place ? <Link href={place} className="underline decoration-1 underline-offset-4">{name}</Link> : name}</h2>
          {[session.hub?.name, cycle].filter(Boolean).map((line) => <p key={line} className="mt-1 text-sm text-(--text-2)">{line}</p>)}
        </div>
        {swap && <SwapNote link={swap} busy={busy === "swap"} disabled={!!busy} onSwap={() => void change()} />}
        {stoppedBy === "idle" ? <IdleQuestion max={studied} busy={busy} onResume={() => void run("resume", () => act(session, "resume"))} onEnd={() => void end()} onEndAt={(minutes) => void endAt(minutes)} />
          : stoppedBy === "target" && hasTask ? (
            <div role="group" aria-label={question(session)} className="grid gap-3">
              <p className="font-semibold">{question(session)}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="touch" loading={busy === "finish"} disabled={!!busy && busy !== "finish"} onClick={() => void endWith(false)}>Chưa xong</Button>
                <Button size="touch" variant="primary" loading={busy === "done"} disabled={!!busy && busy !== "done"} onClick={() => void endWith(true)}><Check aria-hidden />Xong rồi</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {phase === "break" && <Button size="touch" variant="primary" loading={busy === "skip_break"} onClick={() => void run("skip_break", () => act(session, "skip_break"))}><SkipForward aria-hidden />Học tiếp ngay</Button>}
              {stoppedBy !== "target" && (
                <Button size="touch" variant={phase === "break" ? "glass" : "primary"} loading={busy === "pause" || busy === "resume"} onClick={() => { const next = running ? "pause" : "resume"; void run(next, () => act(session, next)); }}>
                  {running ? <><Pause aria-hidden />Dừng</> : <><Play aria-hidden />Tiếp tục</>}
                </Button>
              )}
              <Button size="touch" variant={stoppedBy === "target" ? "primary" : "glass"} loading={busy === "finish"} onClick={() => void end()}><Check aria-hidden />Kết thúc</Button>
            </div>
          )}
        <div className="grid gap-1 border-t border-(--separator) pt-3">
          <SoundSwitch />
          <Button variant="danger" className="justify-self-start" disabled={!!busy} onClick={() => setCancelling(true)}><X aria-hidden />Hủy phiên</Button>
        </div>
      </div>
      <Dialog open={cancelling} onOpenChange={(open) => { if (!busy) setCancelling(open); }} title="Hủy phiên này?" description={studied ? `${showMinutes(studied)} đã học sẽ không được ghi lại.` : "Phiên này sẽ không được ghi lại."}
        footer={<>
          <Button disabled={!!busy} onClick={() => setCancelling(false)}>Giữ lại</Button>
          <Button variant="danger" loading={busy === "cancel"} onClick={() => void run("cancel", async () => {
            const done = await act(session, "cancel");
            setCancelling(false);
            if (done === null) { toast({ title: "Đã hủy phiên" }); onEnded(); }
          })}>Hủy phiên</Button>
        </>} />
    </div>
  );
}

export const question = ({ hubTaskId }: Pick<FocusDTO, "hubTaskId">) => (hubTaskId ? "Xong phần của bạn chưa?" : "Xong task này chưa?");

/** "Học ngay" was pressed for something else while this session was open. */
function SwapNote({ link, busy, disabled, onSwap }: { link: string; busy: boolean; disabled: boolean; onSwap: () => void }) {
  const next = useLinks(true).options.find(({ value }) => value === link)?.label;
  return (
    <div role="group" aria-label="Phiên khác đang mở" className="grid gap-2.5 rounded-2xl bg-(--flat-chip) p-3 text-sm">
      <p className="wrap-anywhere">Bạn đang có phiên này. Kết thúc nó để học{next ? <> <strong>{next}</strong></> : " việc vừa chọn"}?</p>
      <Button className="justify-self-start" loading={busy} disabled={disabled && !busy} onClick={onSwap}>Kết thúc và học việc mới</Button>
    </div>
  );
}

/** Four hours without a press: did they study all of it? */
function IdleQuestion({ max, busy, onResume, onEnd, onEndAt }: { max: number; busy: Busy; onResume: () => void; onEnd: () => void; onEndAt: (minutes: string) => void }) {
  const [minutes, setMinutes] = useState(""), [problem, setProblem] = useState<string>();
  return (
    <div role="group" aria-label="Bạn còn học không?" className="grid gap-4">
      <div>
        <p className="font-semibold">Bạn còn học không?</p>
        <p className="mt-1 text-sm text-(--text-2)">Đồng hồ đã chạy 4 giờ liền nên tự dừng.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="touch" variant="primary" loading={busy === "resume"} onClick={onResume}><Play aria-hidden />Còn, học tiếp</Button>
        <Button size="touch" loading={busy === "finish"} onClick={onEnd}>Kết thúc, ghi đủ {showMinutes(max)}</Button>
      </div>
      <form noValidate className="grid gap-2" onSubmit={(e) => {
        e.preventDefault();
        const wrong = minutesProblem(minutes, max, `Đồng hồ ghi ${max} phút. Nhập số phút không lớn hơn.`);
        setProblem(wrong);
        if (!wrong) onEndAt(minutes.trim());
        else e.currentTarget.querySelector("input")!.focus();
      }}>
        <Field label="Hoặc chỉ ghi số phút học thật" inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" value={minutes} error={problem} onChange={(e) => { setMinutes(e.target.value); setProblem(undefined); }} />
        <Button type="submit" className="justify-self-start" loading={busy === "trim"}>Kết thúc với số phút này</Button>
      </form>
    </div>
  );
}
