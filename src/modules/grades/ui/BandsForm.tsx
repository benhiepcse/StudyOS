"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { IconButton } from "@/shared/ui/IconButton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { type BandsDTO, MAX_BANDS } from "../domain";
import { bandInput, bandProblems, type BandValues, readBands, scoreProblem } from "../form";
import { useBands, useGradeWrites, useNewest } from "../queries";

/** The letters and from which score on each is reached: every school has its own. */
export function BandsForm() {
  const query = useBands();
  return query.data ? <Loaded saved={query.data} /> : <LoadNote what="mức điểm" query={query} />;
}

function Loaded({ saved: cached }: { saved: BandsDTO }) {
  const [saved, keep] = useNewest(cached), { putBands, reloadBands } = useGradeWrites();
  const [note, setNote] = useState(""), [added, setAdded] = useState(0);
  const form = useEditForm<BandsDTO, BandValues>({
    latest: saved, read: readBands, check: bandProblems, reload: reloadBands,
    send: async (_, values, opts) => keep(await api("PUT", "/grades/bands", bandInput(values), opts)),
  });
  useLeaveGuard(form.dirty);
  const box = useRef<HTMLDivElement>(null), { bands } = form.values;
  useRowFocus(box);
  useEffect(() => {
    if (added) [...box.current!.querySelectorAll<HTMLElement>("[data-row]")].at(-1)?.querySelector("input")?.focus();
  }, [added]);
  const change = (next: BandValues["bands"]) => { setNote(""); form.set({ bands: next }); };
  const set = (index: number, values: Partial<BandValues["bands"][number]>) => change(bands.map((band, i) => (i === index ? { ...band, ...values } : band)));

  async function save() {
    setNote("");
    const result = await form.save();
    if (result === "failed") return;
    if (result === "unchanged") return setNote("Không có gì thay đổi.");
    putBands(result.saved);
    setNote("Đã lưu.");
  }
  return (
    <form ref={form.formRef} noValidate aria-label="Mức điểm" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div ref={box} tabIndex={-1} className="grid gap-2.5 outline-none">
        {bands.map(({ label, min }, i) => (
          <div key={i} data-row role="group" aria-label={label.trim() || `Mức ${i + 1}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-3 not-first:[&_label]:sr-only">
            <Field label="Mức" autoComplete="off" maxLength={20} placeholder="Ví dụ: C" value={label} error={form.problems[`bands.${i}.label`]} onChange={(e) => set(i, { label: e.target.value })} />
            <Field label="Từ điểm" inputMode="decimal" autoComplete="off" placeholder="Ví dụ: 5,5" value={min} error={form.problems[`bands.${i}.min`] ?? scoreProblem(min)} onChange={(e) => set(i, { min: e.target.value })} />
            <IconButton label={`Bỏ mức ${label.trim() || i + 1}`} disabled={bands.length === 1} onClick={() => change(bands.filter((_, at) => at !== i))} className={i ? undefined : "mt-[25px]"}><X aria-hidden /></IconButton>
          </div>
        ))}
      </div>
      <div><Button disabled={bands.length >= MAX_BANDS} onClick={() => { change([...bands, { label: "", min: "" }]); setAdded((n) => n + 1); }}><Plus aria-hidden />Thêm mức</Button></div>
      <FormNotes form={form} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={form.saving}>Lưu mức điểm</Button>
        <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
      </div>
    </form>
  );
}
