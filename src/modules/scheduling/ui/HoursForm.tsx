"use client";

import { ChevronDown, Coffee, Copy, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { useNewest } from "@/modules/grades/queries";
import { messageOf } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { minutesText, WEEKDAY_NAMES } from "@/shared/time/local";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "@/shared/ui/Menu";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { TimeField } from "@/shared/ui/TimeField";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import { ADVISED, loadOf, shareWeek, weekendCap, weekOf } from "../advice";
import type { AvailabilityDTO } from "../dto";
import { copyDay, crosses, dayText, firstBadDay, type HourSpan, type HoursValues, hoursProblems, minuteOptions, readHours, rulesOf, weekOrder } from "../form";
import { useAvailability, useAvailabilityWrites } from "../queries";
import type { Limits } from "../types";
import { Exceptions } from "./Exceptions";

/** When I can study, and how much: what every proposed schedule keeps to. */
export function HoursForm() {
  const query = useAvailability();
  return query.data ? <Loaded saved={query.data} /> : <LoadNote what="giờ học" query={query} />;
}

const DAY = [60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 540, 600, 720];
const LIMITS: { name: keyof Limits; label: string; marks: number[] }[] = [
  { name: "dailyCapMin", label: "Tối đa ngày thường", marks: DAY },
  { name: "weekendCapMin", label: "Tối đa cuối tuần", marks: DAY },
  { name: "breakMin", label: "Nghỉ giữa hai phiên", marks: [0, 5, 10, 15, 20, 30, 45, 60] },
  { name: "minSessionMin", label: "Phiên ngắn nhất", marks: [15, 20, 25, 30, 45, 60] },
  { name: "maxSessionMin", label: "Phiên dài nhất", marks: [30, 45, 60, 90, 120, 150, 180, 240] },
];

function Loaded({ saved: cached }: { saved: AvailabilityDTO }) {
  const [saved, keep] = useNewest(cached), { patch, put, reload } = useAvailabilityWrites(), { weekStart } = usePerson();
  const [note, setNote] = useState(""), [opened, setOpened] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false), [failure, setFailure] = useState("");
  const form = useEditForm<AvailabilityDTO, HoursValues>({
    latest: saved, read: (record) => readHours(record!), check: hoursProblems, reload,
    send: async (changed, _, opts) => keep(await patch({ ...(changed.days && { rules: rulesOf(changed.days) }), ...(changed.limits && { limits: changed.limits }) }, opts)),
  });
  useLeaveGuard(form.dirty);
  // The profile form beside this one raises the same version. When only that number is new, what is typed here goes along with it.
  const seen = useRef(saved), { follow } = form;
  useEffect(() => {
    const old = seen.current;
    seen.current = saved;
    if (old !== saved && JSON.stringify(readHours(old)) === JSON.stringify(readHours(saved))) follow(saved);
  });
  const { days, limits } = form.values;
  const change = (next: Partial<HoursValues>) => { setNote(""); form.set(next); };

  async function save() {
    setNote("");
    // The wrong field has to be on the screen before the focus can go to it.
    const bad = firstBadDay(hoursProblems(form.values));
    if (bad !== null) setOpened(bad);
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return setNote("Không có gì thay đổi.");
    put(result.saved);
    setNote("Đã lưu.");
  }
  /** The hours that the app has assumed are right as they are. */
  async function confirm() {
    setConfirming(true);
    setFailure("");
    try {
      put(keep(await patch({ rules: saved.rules }, { version: saved.version, idempotencyKey: crypto.randomUUID() })));
      setNote("Đã lưu.");
    } catch (error) {
      setFailure(messageOf(error));
      void reload().catch(() => {});
    } finally {
      setConfirming(false);
    }
  }
  return (
    <div className="grid gap-6">
      <form ref={form.formRef} noValidate aria-label="Giờ học của tôi" className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {saved.usesDefault && (
          <div className="grid gap-2.5 rounded-2xl bg-(--flat-chip) p-3 text-sm">
            <p>Bạn chưa đặt giờ rảnh, nên app đang dùng tạm các giờ dưới đây. Sửa lại cho đúng rồi lưu.</p>
            {!form.dirty && <Button className="w-fit" loading={confirming} onClick={() => void confirm()}>Giờ này đúng rồi</Button>}
            <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
          </div>
        )}
        <div>
          <h3 className="text-[0.9375rem] font-bold">Giờ rảnh trong tuần</h3>
          <ul className="mt-1.5 grid">
            {weekOrder(weekStart).map((day) => (
              <DayHours key={day} day={day} spans={days[day]!} problems={form.problems} open={opened === day} onOpen={(open) => setOpened(open ? day : null)} order={weekOrder(weekStart)}
                onChange={(spans) => change({ days: days.map((old, i) => (i === day ? spans : old)) })}
                onCopy={(to) => { change({ days: copyDay(days, day, to) }); setNote(`Đã chép ${WEEKDAY_NAMES[day]} sang ${to.length === 1 ? WEEKDAY_NAMES[to[0]!] : `${to.length} ngày khác`}. Bấm Lưu để giữ lại.`); }} />
            ))}
          </ul>
          <p role="alert" className="mt-1.5 text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{form.problems.days ?? form.problems.rules}</p>
        </div>
        <div>
          <h3 className="mb-2.5 text-[0.9375rem] font-bold">Giới hạn</h3>
          <div className="grid grid-cols-2 items-end gap-3">
            {LIMITS.map(({ name, label, marks }) => (
              <Select key={name} label={label} value={String(limits[name] ?? limits.dailyCapMin)} error={form.problems[`limits.${name}`]} options={minuteOptions(marks, limits[name] ?? limits.dailyCapMin)}
                onValueChange={(minutes) => change({ limits: { ...limits, [name]: Number(minutes) } })} />
            ))}
          </div>
          <Advice limits={limits} needMin={saved.repeatWeekMin} onUse={() => change({ limits: { ...limits, ...ADVISED } })} />
        </div>
        <FormNotes form={form} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" variant="primary" loading={form.saving}>Lưu giờ học</Button>
          <p role="status" className="min-w-0 text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
        </div>
      </form>
      <Exceptions exceptions={saved.exceptions} />
    </div>
  );
}

const LOADS = {
  fine: "Mức này vừa sức, kể cả khi bạn lên lớp khoảng 15 giờ mỗi tuần.",
  slower: "Cộng khoảng 15 giờ lên lớp thì đã quá 48 giờ mỗi tuần: từ đây học thêm vẫn có ích nhưng ít dần.",
  risky: "Cộng khoảng 15 giờ lên lớp thì từ 55 giờ mỗi tuần trở lên, mức mà WHO cảnh báo có hại cho sức khỏe nếu kéo dài.",
};

/** What the limits come to in a week, and how the tasks that repeat would best be spread over it. */
function Advice({ limits, needMin, onUse }: { limits: Limits; needMin: number; onUse: () => void }) {
  const share = shareWeek(needMin, limits), usual = limits.dailyCapMin === ADVISED.dailyCapMin && weekendCap(limits) === ADVISED.weekendCapMin;
  return (
    <div className="mt-3 grid gap-2 rounded-2xl bg-(--flat-chip) p-3 text-[0.8125rem]">
      <p><b className="font-semibold">Tối đa {minutesText(weekOf(limits))} mỗi tuần.</b> {LOADS[loadOf(limits)]}</p>
      {needMin > 0 && <p>Các việc lặp lại cần {minutesText(needMin)} mỗi tuần. {share.missingMin
        ? `Nhiều hơn giới hạn ${minutesText(share.missingMin)}, nên các buổi sẽ xoay vòng và lùi dần. Tăng giới hạn hoặc bớt giờ nếu không muốn vậy.`
        : `Nên học khoảng ${minutesText(share.weekdayMin)} mỗi ngày thường và ${minutesText(share.weekendMin)} mỗi ngày cuối tuần.`}</p>}
      {!usual && <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><p className="min-w-0 flex-1">Mức app đề xuất: {minutesText(ADVISED.dailyCapMin)} ngày thường, {minutesText(ADVISED.weekendCapMin)} cuối tuần.</p><Button onClick={onUse}>Dùng mức này</Button></div>}
    </div>
  );
}

/** One weekday: its hours in words, and the fields once it is opened. */
function DayHours({ day, spans, problems, open, onOpen, order, onChange, onCopy }: {
  day: number; spans: HourSpan[]; problems: Record<string, string | undefined>; open: boolean; onOpen: (open: boolean) => void; order: number[];
  onChange: (spans: HourSpan[]) => void; onCopy: (to: number[]) => void;
}) {
  const id = useId(), name = WEEKDAY_NAMES[day]!, { free, rest } = dayText(spans);
  const box = useRef<HTMLDivElement>(null), [added, setAdded] = useState(0);
  useRowFocus(box);
  useEffect(() => {
    if (added) [...box.current!.querySelectorAll<HTMLElement>("[data-row]")].at(-1)?.querySelector("input")?.focus();
  }, [added]);
  const set = (index: number, values: Partial<HourSpan>) => onChange(spans.map((span, i) => (i === index ? { ...span, ...values } : span)));
  const add = (span: HourSpan) => { onChange([...spans, span]); setAdded((n) => n + 1); };
  const others = order.filter((one) => one !== day), weekdays = others.filter((one) => one !== 0 && one !== 6);
  return (
    <li className="border-b border-(--separator) last:border-b-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => onOpen(!open)}
        className="-mx-2.5 flex min-h-11 w-[calc(100%+20px)] items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-(--flat-chip)">
        <span className="w-[72px] shrink-0 font-semibold">{name}</span>
        <span className="min-w-0 flex-1 tabular-nums">
          <span className={cn(!spans.some(({ kind }) => kind === "available") && "text-(--text-2)")}><Hours text={free} /></span>
          {rest && <span className="block text-[0.8125rem] text-(--text-2)">Nghỉ {rest}</span>}
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={id} ref={box} tabIndex={-1} hidden={!open} className="grid gap-3 pt-1 pb-4 outline-none">
        {open && spans.map((span, i) => {
          const { kind, start, end } = span, what = kind === "available" ? "Rảnh" : "Nghỉ";
          return (
            <div key={i} data-row role="group" aria-label={`${name}, khoảng ${i + 1}: ${what.toLowerCase()}`} className="grid gap-1">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2">
                <TimeField label={`${what} từ`} value={start} error={problems[`days.${day}.${i}.start`]} onValueChange={(value) => set(i, { start: value })} />
                <TimeField label="Đến" value={end} error={problems[`days.${day}.${i}.end`]} onValueChange={(value) => set(i, { end: value })} />
                <IconButton label={`Bỏ khoảng ${i + 1} của ${name}`} className="mt-[25px]" onClick={() => onChange(spans.filter((_, at) => at !== i))}><X aria-hidden /></IconButton>
              </div>
              {crosses(span) && <p className="text-[0.8125rem] text-(--text-2)">Kéo sang {end} ngày hôm sau.</p>}
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => add({ kind: "available", start: "", end: "" })}><Plus aria-hidden />Giờ rảnh</Button>
          <Button onClick={() => add({ kind: "break", start: "", end: "" })}><Coffee aria-hidden />Giờ nghỉ</Button>
          <Menu trigger={<Button><Copy aria-hidden />Chép sang</Button>}>
            <MenuItem onSelect={() => onCopy(others)}>Mọi ngày khác</MenuItem>
            <MenuItem onSelect={() => onCopy(weekdays)}>Thứ Hai đến Thứ Sáu</MenuItem>
            <MenuSeparator />
            {others.map((one) => <MenuItem key={one} onSelect={() => onCopy([one])}>{WEEKDAY_NAMES[one]}</MenuItem>)}
          </Menu>
        </div>
      </div>
    </li>
  );
}

/** A line may end between two stretches of time, not inside one. */
const Hours = ({ text }: { text: string }) => text.split(", ").map((one, i) => <span key={i}>{i > 0 && ", "}<span className="whitespace-nowrap">{one}</span></span>);
