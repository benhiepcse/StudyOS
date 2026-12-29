"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import type { EditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import type { Clash } from "../domain";
import { clashLines } from "../eventForm";
import { useCalendarWrites } from "../eventQueries";

export interface FormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
interface Saved { title: string; description?: string; warnings: Clash[] }

/** What the forms of the calendar do once they have saved: everything on the page is loaded again, and the form closes with
    a message. With clashes it stays open to name them, because there can be more of them than a message has time for. */
export function useSaved({ open, onOpenChange }: FormSheetProps) {
  const { changed } = useCalendarWrites();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [was, setWas] = useState(open);
  if (was !== open) { // not on closing, or the empty form would show while the sheet leaves
    setWas(open);
    if (open) setSaved(null);
  }
  return {
    saved,
    finish(result: Saved) {
      changed();
      if (result.warnings.length) return setSaved(result);
      onOpenChange(false);
      toast({ title: result.title, description: result.description, tone: "success" });
    },
  };
}

type SheetForm = EditForm & { saving: boolean; formRef: RefObject<HTMLFormElement | null> };

/** The sheet of a form of the calendar. `loading` takes the place of the fields until there is something to edit. */
export function FormSheet({ open, onOpenChange, title, description, submit, form, saved, onSubmit, loading, children }: FormSheetProps & {
  title: string; description?: string; submit: string; form: SheetForm; saved: Saved | null; onSubmit: () => void; loading?: ReactNode; children: ReactNode;
}) {
  const id = useId(), { timezone } = usePerson(), waiting = Boolean(loading);
  // The fields came after the sheet had opened, so the focus is still on a button.
  const waited = useRef(false);
  useEffect(() => {
    if (open && !waiting && waited.current) form.formRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    waited.current = open && waiting;
  }, [open, waiting, form.formRef]);

  const done = saved && {
    title: "Đã lưu, nhưng trùng giờ", description: undefined,
    footer: <Button variant="primary" onClick={() => onOpenChange(false)}>Đã hiểu</Button>,
  };
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }}
      {...done ?? {
        title, description,
        footer: <>
          <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
          <Button variant="primary" type="submit" form={id} loading={form.saving} disabled={waiting}>{submit}</Button>
        </>,
      }}>
      {saved ? (
        <div className="grid gap-3 text-sm">
          <p><span className="font-semibold">{saved.title}.</span> {saved.description}</p>
          <ul className="grid gap-3">
            {clashLines(saved.warnings, timezone).map(({ key, what, when }) => (
              <li key={key} className="flex gap-2">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />
                <span className="min-w-0"><span className="block font-medium wrap-anywhere">{what}</span><span className="block text-[0.8125rem] text-(--text-2)">{when}</span></span>
              </li>
            ))}
          </ul>
        </div>
      ) : loading || (
        <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
          {children}
          <FormNotes form={form} />
        </form>
      )}
    </Sheet>
  );
}
