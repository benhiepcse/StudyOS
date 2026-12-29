import type { ReactNode } from "react";
import type { Module } from "../glass/materials";
import { Card } from "./Card";

export interface StatCardProps {
  module: Module;
  /** One icon; it is drawn white on the module's colour. */
  icon: ReactNode;
  label: string;
  value: string | number;
  note?: string;
}

/** One number of a module. */
export function StatCard({ module, icon, label, value, note }: StatCardProps) {
  return (
    <Card className="flex items-start gap-3 p-4 max-sm:flex-col max-sm:gap-2 xl:flex-col xl:justify-between">
      <span aria-hidden className="tile grid size-10 shrink-0 place-items-center rounded-[12px] text-(--on-module) [&_svg]:size-[18px]"
        style={{ backgroundColor: `var(--mod-${module})` }}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[0.8125rem] text-(--text-2)">{label}</p>
        <p className="font-heading text-2xl leading-8 font-bold tabular-nums">{value}</p>
        {note && <p className="text-[0.8125rem] text-(--text-2)">{note}</p>}
      </div>
    </Card>
  );
}
