"use client";

import { useSyncExternalStore } from "react";
import type { Motion } from "./motion";
import type { Theme } from "./theme";

const subscribe = (changed: () => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme", "data-motion"] });
  return () => observer.disconnect();
};

/** The chosen theme, whichever control changed it. */
export const useTheme = (): Theme =>
  useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme as Theme | undefined) ?? "system", () => "system");
/** The chosen motion of the backdrop. */
export const useMotion = (): Motion =>
  useSyncExternalStore(subscribe, () => (document.documentElement.dataset.motion as Motion | undefined) ?? "off", () => "off");
