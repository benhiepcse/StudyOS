import { choiceScript, keepChoice } from "./deviceChoice";

export type Theme = "light" | "dark" | "system";

/** Applies the choice to <html data-theme> and remembers it; "system" clears both. */
export const setTheme = (t: Theme) => keepChoice("theme", t === "system" ? null : t);

const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
export const isDark = () => { const chosen = document.documentElement.dataset.theme; return chosen ? chosen === "dark" : systemDark(); };

let spreading: ViewTransition | null = null;
/** setTheme with the new colours spreading in a circle from the control that was used (shell.css). Without an effect when the
    colours stay the same, when motion is reduced and in browsers that cannot. */
export function spreadTheme(t: Theme) {
  const root = document.documentElement, dark = t === "system" ? systemDark() : t === "dark";
  if (dark === isDark() || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return setTheme(t);
  const used = document.activeElement, box = used && used !== document.body ? used.getBoundingClientRect() : new DOMRect(innerWidth, 0, 0, 0);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  root.style.setProperty("--spread-at", `${x}px ${y}px`);
  root.style.setProperty("--spread-to", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  root.dataset.spread = "";
  const run = spreading = document.startViewTransition(() => setTheme(t));
  run.ready.catch(() => {}); // skipped for a newer one, or in a hidden tab: the theme is set all the same
  void run.finished.catch(() => {}).then(() => { if (spreading === run) delete root.dataset.spread; });
}

export const themeScript = choiceScript("theme", ["light", "dark"]);
