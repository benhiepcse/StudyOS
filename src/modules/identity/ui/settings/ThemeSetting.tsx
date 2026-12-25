"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { Segmented } from "@/shared/ui/Segmented";
import { spreadTheme } from "@/shared/ui/theme";
import { useTheme } from "@/shared/ui/useDeviceChoice";

/** On a phone the words alone fill the control. */
const ICON = "max-sm:hidden";
const THEMES = [
  { value: "light" as const, label: <><Sun aria-hidden className={ICON} />Sáng</> },
  { value: "dark" as const, label: <><Moon aria-hidden className={ICON} />Tối</> },
  { value: "system" as const, label: <><Monitor aria-hidden className={ICON} />Hệ thống</> },
];

export function ThemeSetting() {
  return <Segmented label="Giao diện" options={THEMES} value={useTheme()} onValueChange={spreadTheme} />;
}
