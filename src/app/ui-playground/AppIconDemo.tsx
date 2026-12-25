"use client";

import { useState } from "react";
import { AppIcon, type AppIconAppearance } from "@/shared/app-icon/AppIcon";
import { Switch } from "@/shared/ui/Switch";
import { Section } from "./Section";
import "./app-icon-demo.css";

const APPEARANCES: [AppIconAppearance, string][] = [
  ["default", "Mặc định"], ["dark", "Tối"], ["clear", "Trong"], ["tinted", "Nhuộm màu"],
];

export function AppIconDemo() {
  const [grid, setGrid] = useState(false);
  const [small, setSmall] = useState(false);
  return (
    <Section title="Biểu tượng app" note="Bốn kiểu, đặt trên ảnh phong cảnh hoặc trên lưới để thấy đường thẳng cong ở mép.">
      <div className="mb-4 flex flex-wrap gap-x-8 gap-y-1">
        <Switch label="Đặt trên lưới" checked={grid} onCheckedChange={setGrid} />
        <Switch label="Cỡ nhỏ" checked={small} onCheckedChange={setSmall} />
      </div>
      <div data-testid="app-icon" className={`icon-demo icon-demo--${grid ? "grid" : "scene"}`}>
        {APPEARANCES.map(([appearance, label]) => (
          <figure key={appearance}>
            <button type="button" aria-label={`StudyOS, ${label}`}><AppIcon appearance={appearance} size={small ? 64 : 160} /></button>
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}
