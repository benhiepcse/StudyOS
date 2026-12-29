"use client";

import { CalendarOff, CalendarPlus, Coffee, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { fieldErrors, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField, dateProblem } from "@/shared/ui/DateField";
import { IconButton } from "@/shared/ui/IconButton";
import { Segmented } from "@/shared/ui/Segmented";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Switch } from "@/shared/ui/Switch";
import { TimeField, timeProblem } from "@/shared/ui/TimeField";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { ExceptionDTO } from "../dto";
import { crosses, EXCEPTION_NAMES, exceptionWhen } from "../form";
import { useAvailabilityWrites } from "../queries";

const ICONS = { available: CalendarPlus, busy: CalendarOff, break: Coffee };

/** Single days that differ from the week: more time, or less. Each is saved at once. */
export function Exceptions({ exceptions }: { exceptions: ExceptionDTO[] }) {
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const { remove } = useAvailabilityWrites();
  const [adding, setAdding] = useState(false), [leaving, setLeaving] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useRowFocus(box);
  async function drop({ id }: ExceptionDTO) {
    setLeaving(id);
    try {
      await remove(id);
    } catch (error) {
      toast({ title: "Chưa xóa được ngày này", description: messageOf(error), tone: "error" });
    } finally {
      setLeaving(null);
    }
  }
  return (
    <section ref={box} tabIndex={-1} aria-labelledby="exceptions" className="grid gap-2 outline-none">
      <div className="flex items-center justify-between gap-3">
        <h3 id="exceptions" className="text-[0.9375rem] font-bold">Ngày khác thường</h3>
        <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm ngày</Button>
      </div>
      {!exceptions.length && <p className="text-sm text-(--text-2)">Thêm một ngày bạn bận, muốn nghỉ hoặc rảnh nhiều hơn thường lệ.</p>}
      <ul className="grid gap-1.5 empty:hidden">
        {exceptions.map((one) => {
          const Icon = ICONS[one.kind], { date, time } = exceptionWhen(one, timezone), label = `${EXCEPTION_NAMES[one.kind]}, ${dayLabel(date, today)}, ${time}`;
          return (
            <li key={one.id} data-row className="flex items-center gap-3 rounded-2xl bg-(--flat-chip) py-1.5 pr-1.5 pl-3 text-sm">
              <Icon aria-hidden className="size-[18px] shrink-0 text-(--glass-accent-ink)" />
              <span className="min-w-0 flex-1"><span className="font-semibold">{dayLabel(date, today)}</span><span className="block text-[0.8125rem] text-(--text-2)">{EXCEPTION_NAMES[one.kind]}, {time}</span></span>
              <IconButton label={`Xóa ${label}`} disabled={leaving === one.id} onClick={() => void drop(one)}><X aria-hidden /></IconButton>
            </li>
          );
        })}
      </ul>
      <NewException open={adding} onOpenChange={setAdding} />
    </section>
  );
}

const KINDS = (["busy", "break", "available"] as const).map((value) => ({ value, label: EXCEPTION_NAMES[value] }));
const EMPTY = { kind: "busy" as ExceptionDTO["kind"], date: "", until: "", whole: true, start: "", end: "" };
const WHAT: Record<ExceptionDTO["kind"], string> = {
  busy: "App không xếp việc vào lúc này.", break: "App không xếp việc vào lúc này. Chỉ mình bạn thấy.", available: "App được xếp việc vào lúc này.",
};

/** `date`: the day that is chosen at first. `blocking`: opened to block days, so it offers no extra free time. */
export function NewException({ open, onOpenChange, date: first = "", blocking = false }: { open: boolean; onOpenChange: (open: boolean) => void; date?: string; blocking?: boolean }) {
  const { add } = useAvailabilityWrites(), { weekStart, timezone } = usePerson(), saveKey = useSaveKey(), today = localParts(useNow(), timezone).date;
  const blank = { ...EMPTY, date: first }, [values, setValues] = useState(blank), [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const [failure, setFailure] = useState(""), [saving, setSaving] = useState(false), form = useRef<HTMLFormElement>(null);
  const { kind, date, until, whole, start, end } = values;
  const set = (changes: Partial<typeof EMPTY>) => {
    setValues((old) => ({ ...old, ...changes }));
    setProblems({});
    setFailure("");
  };
  const pointOut = (found: typeof problems) => {
    setProblems(found);
    setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const found = {
      date: date ? dateProblem(date) : "Chọn ngày.",
      until: whole && until ? dateProblem(until) ?? (until < date ? "Không được trước ngày đầu." : undefined) : undefined,
      ...(!whole && {
        start: start ? timeProblem(start) : "Nhập giờ bắt đầu.",
        end: !end ? "Nhập giờ kết thúc." : timeProblem(end) ?? (start === end ? "Phải khác giờ bắt đầu." : undefined),
      }),
    };
    if (Object.values(found).some(Boolean)) return pointOut(found);
    const body = { kind, date, ...(whole ? until && until !== date && { until } : { start, end }) };
    setSaving(true);
    try {
      const { moved } = await add(body, saveKey.keyFor(body));
      saveKey.saved();
      setValues(blank);
      onOpenChange(false);
      toast({ title: blocking ? "Đã chặn" : "Đã thêm ngày khác thường", description: moved ? `${moved} việc lặp lại được chuyển sang ngày trống kế tiếp.` : undefined, tone: "success" });
    } catch (error) {
      const fields = Object.entries(fieldErrors(error));
      if (fields.length) pointOut(Object.fromEntries(fields.map(([field, texts]) => [field, texts?.[0]])));
      else setFailure(messageOf(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }} title={blocking ? "Chặn ngày bận" : "Thêm ngày khác thường"} description="Chỉ đổi ngày bạn chọn, các tuần khác vẫn như cũ."
      footer={<><Button disabled={saving} onClick={() => { set(blank); onOpenChange(false); }}>Hủy</Button><Button variant="primary" type="submit" form="new-exception" loading={saving}>{blocking ? "Chặn" : "Thêm"}</Button></>}>
      <form ref={form} id="new-exception" noValidate className="grid gap-4" onSubmit={(e) => void save(e)}>
        <div>
          <Segmented label="Ngày này tôi" options={blocking ? KINDS.slice(0, 2) : KINDS} value={kind} onValueChange={(next) => set({ kind: next })} />
          <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">{WHAT[kind]}{kind === "busy" && whole && " Bạn cùng Hub thấy bạn bận ngày đó, không thấy gì khác."}</p>
        </div>
        <div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <DateField label={whole ? "Từ ngày" : "Ngày"} today={today} weekStart={weekStart} value={date} error={problems.date} onValueChange={(next) => set({ date: next })} />
            {whole && <DateField label="Đến ngày" today={today} weekStart={weekStart} value={until} error={problems.until} onValueChange={(next) => set({ until: next })} />}
          </div>
          {whole && <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Chỉ một ngày thì để trống ô Đến ngày.</p>}
        </div>
        <Switch label="Cả ngày" checked={whole} onCheckedChange={(next) => set({ whole: next })} />
        {!whole && (
          <div>
            <div className="grid grid-cols-2 items-start gap-3">
              <TimeField label="Từ" value={start} error={problems.start} onValueChange={(next) => set({ start: next })} />
              <TimeField label="Đến" value={end} error={problems.end} onValueChange={(next) => set({ end: next })} />
            </div>
            {crosses({ start, end }) && <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Kéo sang {end} ngày hôm sau.</p>}
          </div>
        )}
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
      </form>
    </Sheet>
  );
}
