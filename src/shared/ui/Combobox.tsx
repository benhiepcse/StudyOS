"use client";

import * as P from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Glass } from "../glass/Glass";
import { FieldFrame, Trough, type FieldTexts } from "./Trough";
import { cn } from "./utils";
import "./overlay.css";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Small text at the end of the row. */
  note?: string;
  /** More words that find it. */
  keywords?: string;
}
export interface ComboboxProps extends FieldTexts {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/** Lower case, no accents, and punctuation as spaces, so that "ho chi" finds "Asia/Ho_Chi_Minh". */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^\p{L}\p{N}+-]+/gu, " ").trim();

/** Scrolls the list, and nothing else, until the active row is in it. A ref, because the list is mounted later than it opens. */
const reveal = (row: HTMLLIElement | null) => {
  if (!row) return;
  const list = row.parentElement!, gap = 6;
  list.scrollTop = Math.min(Math.max(list.scrollTop, row.offsetTop + row.offsetHeight + gap - list.clientHeight), row.offsetTop - gap);
};

/** One choice out of a long list: type to search it. For a short list use Select. */
export function Combobox({ label, hint, error, options, value, onValueChange, className }: ComboboxProps) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null); // null: nothing typed since it opened
  const [active, setActive] = useState(0);
  const searchable = useMemo(() => options.map((o) => ({ ...o, text: plain(`${o.label} ${o.note ?? ""} ${o.keywords ?? ""}`) })), [options]);
  const words = plain(typed ?? "").split(" ");
  const found = searchable.filter((o) => words.every((word) => o.text.includes(word)));
  const chosen = options.find((o) => o.value === value)?.label ?? value;

  const show = () => {
    if (open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
    input.current!.select();
  };
  const hide = () => { setOpen(false); setTyped(null); };
  const choose = (next: string | undefined) => {
    if (next === undefined) return;
    onValueChange(next);
    hide();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      if (found.length) setActive((active + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      choose(found[active]?.value);
    } else if (e.key === "Tab") hide();
  };

  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <P.Root open={open} onOpenChange={(next) => { if (!next) hide(); }}>
        <P.Anchor asChild>
          <div ref={field}>
            <Trough data-invalid={error ? "" : undefined} className="pr-4" onClick={() => { input.current!.focus(); show(); }}>
              <input ref={input} id={id} role="combobox" autoComplete="off" spellCheck={false} value={typed ?? chosen}
                aria-expanded={open} aria-controls={open ? `${id}-list` : undefined} aria-autocomplete="list"
                aria-activedescendant={open && found.length ? `${id}-${active}` : undefined}
                aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-help` : undefined}
                onChange={(e) => { setTyped(e.target.value); setActive(0); setOpen(true); }} onKeyDown={onKeyDown}
                className="h-full w-full min-w-0 rounded-full bg-transparent px-4 text-sm outline-none pointer-coarse:text-base" />
              <ChevronDown aria-hidden className="size-4 shrink-0" />
            </Trough>
          </div>
        </P.Anchor>
        <P.Portal>
          {/* The focus stays in the field, so this is no dialog; a press on the field is not a press outside. */}
          <P.Content asChild role="region" aria-label={`${label}, danh sách`} align="start" sideOffset={6} collisionPadding={8} onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onInteractOutside={(e) => { if (field.current!.contains(e.target as Node)) e.preventDefault(); }}>
            <Glass material="elevated" radius={16} onMouseDown={(e) => e.preventDefault()}
              className="overlay z-(--z-overlay) w-(--radix-popover-trigger-width) min-w-44 origin-(--radix-popover-content-transform-origin) overflow-clip outline-none">
              <ul id={`${id}-list`} role="listbox" aria-label={label}
                className="max-h-[min(320px,var(--radix-popover-content-available-height,320px))] overflow-y-auto overscroll-contain p-1.5">
                {found.map((o, i) => (
                  <li key={o.value} ref={i === active ? reveal : undefined} id={`${id}-${i}`} role="option" aria-selected={o.value === value} data-highlighted={i === active ? "" : undefined}
                    onClick={() => choose(o.value)} onMouseMove={() => setActive(i)}
                    className={cn("flex min-h-8 cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-sm select-none data-highlighted:bg-(--primary-tint) pointer-coarse:min-h-11",
                      o.value === value && "font-semibold not-data-highlighted:bg-(--flat-chip)")}>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.note && <span className="shrink-0 text-[13px] text-(--text-2) in-data-highlighted:text-foreground">{o.note}</span>}
                    {o.value === value && <Check aria-hidden className="size-4 shrink-0" />}
                  </li>
                ))}
              </ul>
              <p role="status" className="px-4 text-sm not-empty:py-3">{found.length ? "" : "Không tìm thấy."}</p>
            </Glass>
          </P.Content>
        </P.Portal>
      </P.Root>
    </FieldFrame>
  );
}
