"use client";

import { createContext, use, useCallback, useState, type ReactNode } from "react";
import { clearToasts } from "@/shared/ui/toastStore";
import type { NewPlanInput } from "../schema";
import { PlanSheet } from "./PlanSheet";

export type PlanRequest = NewPlanInput;
const PlannerContext = createContext<(request: PlanRequest) => void>(() => {});
/** Asks for a proposed schedule and shows it. Nothing on the calendar changes until it is applied there. */
export const usePlanner = () => use(PlannerContext);

/** Holds the preview for every screen of the app, so that a button anywhere can open it. */
export function Planner({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<{ request: PlanRequest; nr: number; open: boolean } | null>(null);
  const ask = useCallback((request: PlanRequest) => {
    clearToasts();
    setAsked((old) => ({ request, nr: (old?.nr ?? 0) + 1, open: true }));
  }, []);
  return (
    <PlannerContext value={ask}>
      {children}
      {asked && <PlanSheet key={asked.nr} request={asked.request} open={asked.open} onOpenChange={(open) => setAsked({ ...asked, open })} />}
    </PlannerContext>
  );
}
