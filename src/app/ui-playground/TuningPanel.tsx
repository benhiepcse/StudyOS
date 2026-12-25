"use client";

import { useEffect, useState } from "react";
import type { Module } from "@/shared/glass/materials";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { setTheme, type Theme } from "@/shared/ui/theme";
import "./range.css";

export const DEFAULT_TUNING = { refraction: 1, amount: 1, blur: 1, light: 315, tint: 1, dispersion: 1 };
export type Tuning = typeof DEFAULT_TUNING;

const MODULES: { value: Module; label: string }[] = [
  { value: "dashboard", label: "Tổng quan" }, { value: "courses", label: "Môn học" }, { value: "tasks", label: "Task" },
  { value: "calendar", label: "Lịch" }, { value: "focus", label: "Tập trung" }, { value: "hub", label: "Nhóm" },
  { value: "analytics", label: "Thống kê" }, { value: "documents", label: "Tài liệu" }, { value: "ai", label: "Xếp lịch AI" },
  { value: "grades", label: "Điểm" }, { value: "goals", label: "Mục tiêu" }, { value: "exams", label: "Kỳ thi" },
];
const percent = (value: number) => `${Math.round(value * 100)}%`;
const SLIDERS: { key: keyof Tuning; label: string; max: number; step: number; show: (value: number) => string }[] = [
  { key: "refraction", label: "Khúc xạ", max: 1.25, step: 0.05, show: percent }, // the bend stops growing at 1.25
  { key: "amount", label: "Độ đục", max: 2, step: 0.1, show: percent },
  { key: "blur", label: "Độ mờ", max: 2, step: 0.1, show: percent },
  { key: "light", label: "Hướng sáng", max: 360, step: 15, show: (value) => `${value}°` },
  { key: "tint", label: "Sắc độ", max: 1.4, step: 0.1, show: percent }, // and the tint at 1.4
  { key: "dispersion", label: "Tán sắc", max: 3, step: 0.1, show: percent },
];

interface TuningPanelProps {
  tuning: Tuning;
  setTuning: (tuning: Tuning) => void;
  module: Module;
  setModule: (module: Module) => void;
}

export function TuningPanel({ tuning, setTuning, module, setModule }: TuningPanelProps) {
  const [theme, chooseTheme] = useState<Theme>("system");
  useEffect(() => chooseTheme((document.documentElement.dataset.theme as Theme | undefined) ?? "system"), []);

  return (
    <Card aria-label="Điều chỉnh" className="grid gap-4 lg:sticky lg:top-6">
      <Segmented label="Giao diện sáng tối" value={theme} onValueChange={(t) => { chooseTheme(t); setTheme(t); }}
        options={[{ value: "light", label: "Sáng" }, { value: "dark", label: "Tối" }, { value: "system", label: "Hệ thống" }]} />
      <Select label="Màu theo module" value={module} onValueChange={(m) => setModule(m as Module)} options={MODULES} />
      {SLIDERS.map(({ key, label, max, step, show }) => (
        <div key={key} className="text-[13px]">
          <div className="flex justify-between">
            <label htmlFor={`tuning-${key}`} className="font-semibold">{label}</label>
            <output htmlFor={`tuning-${key}`} className="text-(--text-2) tabular-nums">{show(tuning[key])}</output>
          </div>
          <input id={`tuning-${key}`} type="range" className="range" min={0} max={max} step={step} value={tuning[key]}
            aria-valuetext={show(tuning[key])} style={{ "--share": tuning[key] / max } as React.CSSProperties}
            onChange={(e) => setTuning({ ...tuning, [key]: Number(e.target.value) })} />
        </div>
      ))}
      <Button onClick={() => setTuning(DEFAULT_TUNING)}>Đặt lại</Button>
    </Card>
  );
}
