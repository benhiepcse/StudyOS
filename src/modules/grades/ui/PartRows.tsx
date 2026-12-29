"use client";

import { CircleCheck, Plus, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { IconButton } from "@/shared/ui/IconButton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import { MAX_PARTS, predict } from "../domain";
import { decimal, EMPTY_PART, type PartValues, SAMPLE, scoreProblem, shareOf, totalOf, totalText, showNumber, weightProblem } from "../form";

export interface PartRowsProps { parts: PartValues[]; problems: Record<string, string | undefined>; onChange: (parts: PartValues[]) => void }

/** The parts of a subject: name, share and score. On a phone the share and the score are under the name. */
export function PartRows({ parts, problems, onChange }: PartRowsProps) {
  const box = useRef<HTMLDivElement>(null), [added, setAdded] = useState(0);
  useRowFocus(box);
  useEffect(() => {
    if (added) [...box.current!.querySelectorAll<HTMLElement>("[data-row]")].at(-1)?.querySelector("input")?.focus();
  }, [added]);
  const add = (more: PartValues[]) => { onChange([...parts, ...more]); setAdded((n) => n + 1); };
  const set = (index: number, change: Partial<PartValues>) => onChange(parts.map((part, i) => (i === index ? { ...part, ...change } : part)));

  const shares = parts.map(({ weight }) => (weightProblem(weight) ? null : decimal(weight.replace("%", "")) ?? 0));
  const state = shares.includes(null) ? null : predict(shares.map((weight) => ({ weight: weight!, score: null })), []);
  const missing = state?.state === "incomplete" ? state.missing : 0;
  return (
    <div ref={box} tabIndex={-1} className="grid gap-4 outline-none">
      {parts.length === 0 && <p className="text-sm text-(--text-2)">Chia môn thành từng phần, ví dụ giữa kỳ 40% và cuối kỳ 60%. Có điểm phần nào thì nhập phần đó.</p>}
      {/* By place and not by id: a part gets its id when it is saved, and its field must keep the focus. */}
      {parts.map((part, i) => (
        <div key={i} data-row role="group" aria-label={part.name.trim() || `Phần ${i + 1}`}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 max-md:border-b max-md:border-(--separator) max-md:pb-4 md:grid-cols-[minmax(0,1fr)_104px_104px_52px_auto] md:not-first:[&_label]:sr-only">
          <Field label="Tên phần" autoComplete="off" maxLength={80} className="max-md:col-span-2" placeholder="Ví dụ: Giữa kỳ" value={part.name} error={problems[`parts.${i}.name`]} onChange={(e) => set(i, { name: e.target.value })} />
          <Field label="Phần trăm" inputMode="decimal" autoComplete="off" className="max-md:row-start-2" placeholder="Ví dụ: 40" value={part.weight} error={problems[`parts.${i}.weight`] ?? weightProblem(part.weight)} onChange={(e) => set(i, { weight: e.target.value })} />
          <Field label="Điểm" inputMode="decimal" autoComplete="off" className="max-md:row-start-2" placeholder="Chưa có" value={part.score} error={problems[`parts.${i}.score`] ?? scoreProblem(part.score)} onChange={(e) => set(i, { score: e.target.value })} />
          <p className="hidden text-right text-sm md:block"><span className={cn("block pb-1 text-[0.8125rem] leading-[18px] font-medium", i > 0 && "sr-only")}>Góp</span><span className="block leading-9 font-semibold tabular-nums">{shareOf(part) ?? "–"}</span></p>
          <IconButton label={`Bỏ ${part.name.trim() || `phần ${i + 1}`}`} onClick={() => onChange(parts.filter((_, at) => at !== i))} className={i ? "mt-[25px] md:mt-0" : "mt-[25px]"}><X aria-hidden /></IconButton>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button disabled={parts.length >= MAX_PARTS} onClick={() => add([EMPTY_PART])}><Plus aria-hidden />Thêm phần</Button>
        {parts.length === 0 && <Button onClick={() => add(SAMPLE)}>Dùng mẫu 10 – 40 – 50</Button>}
        {parts.length > 0 && state && (
          <p role="status" className="flex items-center gap-1.5 text-sm">
            {missing === 0 ? <CircleCheck aria-hidden className="size-4 shrink-0 text-(--glass-success-ink)" /> : <TriangleAlert aria-hidden className="size-4 shrink-0 text-(--glass-warning-ink)" />}
            <span>Tổng <span className="font-semibold tabular-nums">{showNumber(totalOf(missing))}%</span>{missing !== 0 && `. ${totalText(missing)}`}</span>
          </p>
        )}
      </div>
      {parts.length >= MAX_PARTS && <p className="text-[0.8125rem] text-(--text-2)">Mỗi môn có tối đa {MAX_PARTS} phần.</p>}
    </div>
  );
}
