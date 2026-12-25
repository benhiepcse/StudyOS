"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";
import { Trough } from "./Trough";
import { cn } from "./utils";

export interface SearchFieldProps {
  /** What is searched: the accessible name, and the placeholder. */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  maxLength?: number;
  className?: string;
}

/** Filters the list under it while typing. The cross and Escape clear it. */
export function SearchField({ label, value, onValueChange, maxLength, className }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Trough className={cn("pl-4", className)}>
      <Search aria-hidden className="size-4 shrink-0 text-(--text-2)" />
      <input ref={input} type="search" aria-label={label} placeholder={label} value={value} maxLength={maxLength} autoComplete="off" enterKeyHint="search"
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !value) return;
          e.preventDefault(); // a dialog around it stays open
          onValueChange("");
        }}
        className="h-full w-full min-w-0 rounded-full bg-transparent pr-4 pl-2.5 text-sm outline-none placeholder:text-(--text-2) placeholder:opacity-100 pointer-coarse:text-base [&::-webkit-search-cancel-button]:hidden" />
      {value && (
        <button type="button" aria-label="Xóa từ khóa" onClick={() => { onValueChange(""); input.current!.focus(); }}
          className="mr-1 grid size-7 shrink-0 place-items-center rounded-full -outline-offset-2 hover:bg-(--flat-chip) pointer-coarse:mr-0 pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </button>
      )}
    </Trough>
  );
}
