"use client";

import { createContext, use, useEffect, useId, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";

/** One part of a task in its panel: a title, how much there is, and perhaps a button beside it. Takes the focus when a row of
    it is deleted and none is left. */
export function PartSection({ title, count, action, box, children }: { title: string; count?: ReactNode; action?: ReactNode; box?: RefObject<HTMLElement | null>; children: ReactNode }) {
  const id = useId();
  return (
    <section ref={box} tabIndex={-1} aria-labelledby={id} className="grid min-w-0 gap-2 rounded-xl outline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-(--ring)">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 id={id} className="text-[0.9375rem] font-bold">{title}{count ? <span className="ml-1.5 text-sm font-semibold text-(--text-2) tabular-nums">{count}</span> : null}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** How many texts in the panel are typed and not saved: as long as there are any, it stays open when the task is deleted elsewhere. */
export const Drafts = createContext<Dispatch<SetStateAction<number>>>(() => {});
/** Asks before the page or the task is left with something typed. */
export function useDraft(dirty: boolean) {
  const setCount = use(Drafts);
  useLeaveGuard(dirty);
  useEffect(() => {
    if (!dirty) return;
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, [dirty, setCount]);
}

/** Boxes that show their tick at once, while the command is still on its way. When it fails they show what is saved again. */
export function useTicks() {
  const [wanted, setWanted] = useState<Record<string, { on: boolean } | undefined>>({});
  return {
    shown: (id: string, saved: boolean) => wanted[id]?.on ?? saved,
    async tick(id: string, on: boolean, save: () => Promise<unknown>) {
      const mine = { on };
      setWanted((old) => ({ ...old, [id]: mine }));
      await save();
      // Only this press: a later one on the same box is still on its way.
      setWanted((old) => (old[id] === mine ? { ...old, [id]: undefined } : old));
    },
  };
}
