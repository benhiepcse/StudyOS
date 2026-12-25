"use client";

import { Atom, BookOpen, Brain, Calculator, CircuitBoard, Code, Cpu, FlaskConical, Globe, GraduationCap, type LucideIcon, Music, Palette, Presentation, Rocket, Trophy, Users } from "lucide-react";
import { useState } from "react";
import { cn } from "@/shared/ui/utils";
import type { HubDTO, HubIconKey } from "../domain";

export const ICONS: Record<HubIconKey, LucideIcon> = {
  circuit: CircuitBoard, cpu: Cpu, code: Code, brain: Brain, atom: Atom, flask: FlaskConical, calculator: Calculator, book: BookOpen,
  graduation: GraduationCap, presentation: Presentation, rocket: Rocket, trophy: Trophy, globe: Globe, palette: Palette, music: Music, users: Users,
};

export interface HubIconProps {
  /** A hub in the trash or in an invitation comes without icon and picture, and then shows its letter. */
  hub: Pick<HubDTO, "name" | "color"> & Partial<Pick<HubDTO, "id" | "icon" | "avatarTag">>;
  /** The address of a picture that is not saved yet. */
  preview?: string;
  /** The picture cannot be shown. */
  onBroken?: () => void;
  className?: string;
}

/** The picture of the hub, or else its icon, or else its first letter, on a tile in its colour. The name always stands beside
    it, so it says nothing itself. The letter is large and bold, as white on some of the colours is only 3:1. */
export function HubIcon({ hub, preview, onBroken, className }: HubIconProps) {
  const [broken, setBroken] = useState<string>();
  const picture = preview ?? (hub.id && hub.avatarTag ? `/api/v1/hubs/${hub.id}/avatar?v=${hub.avatarTag}` : undefined);
  const Icon = hub.icon && ICONS[hub.icon];
  return (
    <span aria-hidden className={cn("tile grid size-11 shrink-0 place-items-center overflow-hidden rounded-[14px] text-(--on-module)", className)} style={{ backgroundColor: `var(--mod-${hub.color})` }}>
      {picture && picture !== broken ? <img src={picture} alt="" draggable={false} className="size-full object-cover" onError={() => { setBroken(picture); onBroken?.(); }} />
        : Icon ? <Icon className="size-[54%]" />
        : <svg viewBox="0 0 28 28" className="size-[64%]"><text x="14" y="14" textAnchor="middle" dominantBaseline="central" fontSize="22" fontWeight="700" fill="currentColor">{[...hub.name.trim()][0]?.toUpperCase()}</text></svg>}
    </span>
  );
}
