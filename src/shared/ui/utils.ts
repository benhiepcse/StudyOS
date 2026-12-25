import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** The value of an `aria-describedby` that several parts of a component add to. */
export function joinIds(...ids: (string | false | undefined)[]) {
  return ids.filter(Boolean).join(" ") || undefined;
}

/** Joins class names; a later Tailwind utility wins over an earlier conflicting one. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
