"use client";

import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 768px)";
const subscribe = (changed: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
/** False on a phone: the same width as `md:` in the classes. False on the server too. */
export const useWide = () => useSyncExternalStore(subscribe, () => matchMedia(WIDE).matches, () => false);
