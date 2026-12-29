"use client";

import { Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useMe } from "@/modules/identity/queries";
import { isCode, messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { toast } from "@/shared/ui/Toast";
import { clockText, NO_LINK } from "../clock";
import { keepLastChoice, lastChoice } from "../device";
import type { FocusMode } from "../domain";
import { useFocusWrites } from "../queries";
import { LinkField, useLinks } from "./LinkField";
import { Ring } from "./Ring";
import { minutesProblem } from "./SessionForm";
import { SoundSwitch } from "./SoundSwitch";

const MODES: { value: FocusMode; label: string }[] = [{ value: "countdown", label: "Đếm ngược" }, { value: "stopwatch", label: "Bấm giờ" }, { value: "pomodoro", label: "Pomodoro" }];
const LENGTHS = ["15", "25", "45", "60"], OTHER = "other";

/** Before a session: which clock, how long, and what for. */
export function SetUp({ wanted, onStarted }: { wanted?: string; onStarted: () => void }) {
  const [first] = useState(lastChoice), router = useRouter(), { start } = useFocusWrites();
  const [mode, setMode] = useState(first.mode);
  const [length, setLength] = useState(LENGTHS.includes(String(first.minutes)) ? String(first.minutes) : OTHER);
  const [typed, setTyped] = useState(String(first.minutes));
  const [link, setLink] = useState(wanted ?? NO_LINK), [problem, setProblem] = useState<string>(), [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false), field = useRef<HTMLInputElement>(null);
  const links = useLinks(true), cycle = useMe().data?.pomodoro;
  const text = length === OTHER ? typed : length, valid = !minutesProblem(text, 240);
  // A task that is finished or gone by now is not in the list, so the field shows that nothing is chosen.
  const chosen = links.options.some(({ value }) => value === link) ? link : NO_LINK;
  const planned = mode === "stopwatch" ? 0 : (mode === "pomodoro" ? cycle?.focusMin ?? 25 : valid ? Number(text) : 0) * 60_000;

  async function begin() {
    const wrong = mode === "countdown" ? minutesProblem(text, 240) : undefined;
    setProblem(wrong);
    setFailure("");
    if (wrong) return field.current?.focus();
    const choice = { mode, minutes: valid ? Number(text) : 25 };
    setBusy(true);
    try {
      await start(choice, chosen);
      keepLastChoice(choice);
      if (wanted) router.replace("/focus", { scroll: false });
      onStarted();
    } catch (error) {
      if (isCode(error, "FOCUS_RUNNING")) toast({ title: "Bạn đang có một phiên chưa kết thúc", description: "Đây là phiên đó. Kết thúc nó rồi bắt đầu phiên mới.", tone: "error" });
      else setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <form noValidate aria-label="Bắt đầu học" className="grid gap-6 md:grid-cols-2 md:items-center md:gap-8" onSubmit={(e) => { e.preventDefault(); void begin(); }}>
      <Ring share={null}>
        <span className="font-heading text-5xl leading-none font-bold tracking-[-.03em] tabular-nums md:text-6xl">{clockText({ leftMs: planned, focusMs: 0 })}</span>
        <span className="text-sm text-(--text-2)">{mode === "stopwatch" ? "Đếm lên từ 0" : mode === "pomodoro" ? "Vòng 1" : "Sẵn sàng"}</span>
      </Ring>
      <div className="grid min-w-0 gap-4">
        <Segmented label="Kiểu đồng hồ" options={MODES} value={mode} onValueChange={(next) => { setMode(next); setProblem(undefined); }} />
        {mode === "countdown" && (
          <>
            <Segmented label="Số phút" value={length} onValueChange={(next) => { setLength(next); setProblem(undefined); }}
              options={[...LENGTHS.map((value) => ({ value, label: <>{value}<span className="sr-only"> phút</span></> })), { value: OTHER, label: "Khác" }]} />
            {length === OTHER && <Field ref={field} label="Số phút tự chọn" inputMode="numeric" autoComplete="off" hint="Từ 1 đến 240." value={typed} error={problem} onChange={(e) => { setTyped(e.target.value); setProblem(undefined); }} />}
          </>
        )}
        {mode === "pomodoro" && (
          <p className="text-sm text-(--text-2)">
            {cycle ? `Học ${cycle.focusMin} phút, nghỉ ${cycle.breakMin} phút. Sau ${cycle.rounds} vòng thì nghỉ ${cycle.longBreakMin} phút.` : "Học và nghỉ xen kẽ."}{" "}
            <Link href="/settings#pomodoro" className="font-semibold text-(--glass-accent-ink) underline underline-offset-4">Đổi trong Cài đặt</Link>
          </p>
        )}
        {mode === "stopwatch" && <p className="text-sm text-(--text-2)">Chạy tới khi bạn dừng. Sau 4 giờ liền thì tự dừng và hỏi lại bạn.</p>}
        <LinkField links={links} value={chosen} onValueChange={setLink} />
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
        {/* Something was asked for that the list does not have yet: starting now would leave it out. */}
        <Button data-guide-id="timer-start" type="submit" variant="primary" size="touch" loading={busy || (link !== chosen && !links.loaded && !links.failed)}><Play aria-hidden />Bắt đầu</Button>
        <SoundSwitch />
      </div>
    </form>
  );
}
