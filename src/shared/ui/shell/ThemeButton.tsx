"use client";

import { Moon, Sun } from "lucide-react";
import { IconButton } from "../IconButton";
import { isDark, spreadTheme } from "../theme";

/** Light or dark. A phone has no room for it in the bar; the choice is in Settings too. */
export function ThemeButton() {
  return (
    <IconButton label="Đổi giao diện sáng hoặc tối" size="touch" onClick={() => spreadTheme(isDark() ? "light" : "dark")} className="wide-only">
      <Moon aria-hidden className="dark:hidden" /><Sun aria-hidden className="hidden dark:block" />
    </IconButton>
  );
}
