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
        <h3 id="exceptions" className="text-[15px] font-bold">Ngày khác thường</h3>
        <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm ngày</Button>
      </div>
      {!exceptions.length && <p className="text-sm text-(--text-2)">Thêm một ngày bạn bận, muốn nghỉ hoặc rảnh nhiều hơn thường lệ.</p>}
      <ul className="grid gap-1.5 empty:hidden">
        {exceptions.map((one) => {
          const Icon = ICONS[one.kind], { date, time } = exceptionWhen(one, timezone), label = `${EXCEPTION_NAMES[one.kind]}, ${dayLabel(date, today)}, ${time}`;
          return (
            <li key={one.id} data-row className="flex items-center gap-3 rounded-2xl bg-(--flat-chip) py-1.5 pr-1.5 pl-3 text-sm">
              <Icon aria-hidden className="size-[18px] shrink-0 text-(--glass-accent-ink)" />
              <span className="min-w-0 flex-1"><span className="font-semibold">{dayLabel(date, today)}</span><span className="block text-[13px] text-(--text-2)">{EXCEPTION_NAMES[one.kind]}, {time}</span></span>
              <IconButton label={`Xóa ${label}`} disabled={leaving === one.id} onClick={() => void drop(one)}><X aria-hidden /></IconButton>
            </li>
          );
        })}
      </ul>
      <NewException open={adding} onOpenChange={setAdding} today={today} />
    </section>
  );
}

const KINDS = (["busy", "break", "available"] as const).map((value) => ({ value, label: EXCEPTION_NAMES[value] }));
const EMPTY = { kind: "busy" as ExceptionDTO["kind"], date: "", whole: true, start: "", end: "" };

function NewException({ open, onOpenChange, today }: { open: boolean; onOpenChange: (open: boolean) => void; today: string }) {
  const { add } = useAvailabilityWrites(), { weekStart } = usePerson(), saveKey = useSaveKey();
  const [values, setValues] = useState(EMPTY), [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const [failure, setFailure] = useState(""), [saving, setSaving] = useState(false), form = useRef<HTMLFormElement>(null);
  const { kind, date, whole, start, end } = values;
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
      ...(!whole && {
        start: start ? timeProblem(start) : "Nhập giờ bắt đầu.",
        end: !end ? "Nhập giờ kết thúc." : timeProblem(end) ?? (start === end ? "Phải khác giờ bắt đầu." : undefined),
      }),
    };
    if (Object.values(found).some(Boolean)) return pointOut(found);
    const body = { kind, date, ...(!whole && { start, end }) };
    setSaving(true);
    try {
      await add(body, saveKey.keyFor(body));
      saveKey.saved();
      setValues(EMPTY);
      onOpenChange(false);
      toast({ title: "Đã thêm ngày khác thường", tone: "success" });
    } catch (error) {
      const fields = Object.entries(fieldErrors(error));
      if (fields.length) pointOut(Object.fromEntries(fields.map(([field, texts]) => [field, texts?.[0]])));
      else setFailure(messageOf(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }} title="Thêm ngày khác thường" description="Chỉ đổi ngày bạn chọn, các tuần khác vẫn như cũ."
      footer={<><Button disabled={saving} onClick={() => { set(EMPTY); onOpenChange(false); }}>Hủy</Button><Button variant="primary" type="submit" form="new-exception" loading={saving}>Thêm</Button></>}>
      <form ref={form} id="new-exception" noValidate className="grid gap-4" onSubmit={(e) => void save(e)}>
        <Segmented label="Ngày này tôi" options={KINDS} value={kind} onValueChange={(next) => set({ kind: next })} />
        <DateField label="Ngày" today={today} weekStart={weekStart} value={date} error={problems.date} onValueChange={(next) => set({ date: next })} />
        <Switch label="Cả ngày" checked={whole} onCheckedChange={(next) => set({ whole: next })} />
        {!whole && (
          <div>
            <div className="grid grid-cols-2 items-start gap-3">
              <TimeField label="Từ" value={start} error={problems.start} onValueChange={(next) => set({ start: next })} />
              <TimeField label="Đến" value={end} error={problems.end} onValueChange={(next) => set({ end: next })} />
            </div>
            {crosses({ start, end }) && <p className="mt-1.5 text-[13px] text-(--text-2)">Kéo sang {end} ngày hôm sau.</p>}
          </div>
        )}
        <p role="alert" className="text-[13px] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
      </form>
    </Sheet>
  );
}
