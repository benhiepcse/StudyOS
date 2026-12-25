"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { BlockDTO } from "../domain";
import { BlockForm, type BlockFormProps } from "./BlockForm";

/** The form of a plan, and the keyboard focus with it: a session that was saved at another day is a new element there, and
    the focus goes along. `box` is the plan; it needs a tabindex. */
export function useBlockForm(box: RefObject<HTMLElement | null>) {
  const [form, setForm] = useState<Pick<BlockFormProps, "block" | "start" | "open"> | null>(null);
  const opener = useRef<{ id: string; el: HTMLElement } | null>(null);
  const find = (id: string) => box.current?.querySelector<HTMLElement>(`[data-block="${id}"]`);
  // The list can also change after the form has closed and given the focus back.
  useLayoutEffect(() => {
    if (!opener.current || opener.current.el.isConnected) return;
    if (document.activeElement === document.body) (find(opener.current.id) ?? box.current)?.focus({ preventScroll: true });
    opener.current = null;
  });
  const open = (block: BlockDTO | null, start?: BlockFormProps["start"]) => {
    const el = block && find(block.id);
    opener.current = el ? { id: block.id, el } : null;
    setForm({ block, start, open: true });
  };
  const block = form?.block;
  return {
    edit: (block: BlockDTO) => open(block),
    add: (start: BlockFormProps["start"]) => open(null, start),
    form: form && (
      <BlockForm {...form} onOpenChange={(next) => setForm({ ...form, open: next })}
        returnFocus={{ get current() { return (block && find(block.id)) || box.current; } }} />
    ),
  };
}
