"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { FocusDTO } from "../domain";
import { useFocusClock } from "../queries";
import { DaySessions } from "./DaySessions";
import { DoneQuestion } from "./DoneQuestion";
import { Running } from "./Running";
import { SessionForm } from "./SessionForm";
import { SetUp } from "./SetUp";

export type Correction = { session: FocusDTO | null; minutes?: string; open: boolean; date: string };

/** /focus. `wanted` is what "Học ngay" was pressed for while another session was open. */
export function FocusScreen({ wanted }: { wanted?: string }) {
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date;
  const { query, session, clock } = useFocusClock();
  const card = useRef<HTMLElement>(null);
  const [form, setForm] = useState<Correction | null>(null);
  const [asked, setAsked] = useState<{ session: FocusDTO; open: boolean } | null>(null);
  const correct = (session: FocusDTO | null, minutes?: string, date = today) => setForm({ session, minutes, date, open: true });
  // The buttons that had the focus are gone when a session starts or ends.
  const settle = () => card.current?.focus({ preventScroll: true });
  return (
    <>
      <PageHeader title="Timer" actions={<Button data-guide-id="timer-log" onClick={() => correct(null)}><Plus aria-hidden />Ghi giờ đã học</Button>} />
      <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr] xl:gap-6">
        <Card ref={card} tabIndex={-1} aria-label="Đồng hồ" className="outline-none">
          {!query.data ? <LoadNote what="đồng hồ" query={query} />
            : session && clock ? <Running key={session.id} session={session} clock={clock} wanted={wanted} onEnded={settle} onAsk={(session) => setAsked({ session, open: true })} onCorrect={correct} />
            : <SetUp wanted={wanted} onStarted={settle} />}
        </Card>
        <DaySessions today={today} timezone={timezone} onCorrect={correct} />
      </div>
      {form && <SessionForm open={form.open} onOpenChange={(open) => setForm({ ...form, open })} session={form.session} minutes={form.minutes} date={form.date} />}
      {asked && <DoneQuestion session={asked.session} open={asked.open} onOpenChange={(open) => setAsked({ ...asked, open })} returnFocus={card} />}
    </>
  );
}
