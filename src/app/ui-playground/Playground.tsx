"use client";

import { useState } from "react";
import { GlassTuning } from "@/shared/glass/Glass";
import type { Module } from "@/shared/glass/materials";
import { Spheres } from "@/shared/glass/Spheres";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { Toaster } from "@/shared/ui/Toast";
import { AppIconDemo } from "./AppIconDemo";
import { ButtonsDemo } from "./ButtonsDemo";
import { CardsDemo } from "./CardsDemo";
import { FormsDemo } from "./FormsDemo";
import { HubsDemo } from "./HubsDemo";
import { InputsDemo } from "./InputsDemo";
import { MaterialsDemo } from "./MaterialsDemo";
import { OverlaysDemo } from "./OverlaysDemo";
import { Section } from "./Section";
import { ShellDemo } from "./ShellDemo";
import { DEFAULT_TUNING, TuningPanel } from "./TuningPanel";

export function Playground() {
  const [tuning, setTuning] = useState(DEFAULT_TUNING);
  const [module, setModule] = useState<Module>("dashboard");

  return (
    <GlassTuning value={tuning}>
      <Spheres />
      <main className="pt-8 pb-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h1 className="text-[28px] leading-9 font-bold">Bộ giao diện StudyOS</h1>
          <p className="mt-1 mb-6 max-w-prose text-pretty text-(--text-2)">Mọi màn hình của app được ghép từ các thành phần dưới đây. Kéo thanh chỉnh để xem kính thay đổi.</p>
        </div>
        <div className="mx-auto mt-6 grid max-w-6xl px-4 sm:px-6 items-start gap-x-8 gap-y-12 lg:grid-cols-[300px_minmax(0,1fr)]">
          <TuningPanel {...{ tuning, setTuning, module, setModule }} />
          <div className="grid min-w-0 gap-14">
            <MaterialsDemo module={module} />
            <ButtonsDemo />
            <FormsDemo />
            <Section title="Danh sách dài" note="Cuộn trong một khung có chiều cao cố định.">
              <ScrollPanel label="Danh sách mẫu" className="h-72">
                <ul className="grid gap-1">
                  {Array.from({ length: 30 }, (_, i) => <li key={i} className="flex min-h-11 items-center text-sm">Việc thứ {i + 1}</li>)}
                </ul>
              </ScrollPanel>
            </Section>
            <CardsDemo />
            <OverlaysDemo />
            <AppIconDemo />
            <InputsDemo />
            <HubsDemo />
          </div>
        </div>
        <ShellDemo />
      </main>
      <Toaster />
    </GlassTuning>
  );
}
