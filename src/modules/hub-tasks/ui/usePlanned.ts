"use client";

import { useState } from "react";
import { useClock } from "@/modules/hubs/ui/useClock";
import { api } from "@/shared/http/client";
import { toast } from "@/shared/ui/Toast";
import type { HubTaskDTO } from "../domain";
import { clip, twice, type HubWork } from "../queries";
import { momentsFor, momentsOf, plannedSpan, type Moments, type Span } from "../timeline";

/** Changes the planned days of a task at once, with a way back. Until the answer is here `shown` gives the new days. */
export function usePlanned(work: HubWork) {
  const { timezone } = useClock();
  const [pending, setPending] = useState<Record<string, Span>>({});

  async function send(task: HubTaskDTO, planned: Moments, shown: Span, undo: boolean) {
    setPending((all) => ({ ...all, [task.id]: shown }));
    const idempotencyKey = crypto.randomUUID(), before = momentsOf(task, timezone), old = plannedSpan(task, timezone);
    try {
      const saved = await twice(() => api<HubTaskDTO>("PATCH", `/hub-tasks/${task.id}`, { planned }, { version: task.version, idempotencyKey }));
      work.put(saved);
      if (undo && before && old) toast({ title: `Đã đổi ngày dự kiến của “${clip(task.title)}”`, tone: "success", action: { label: "Hoàn tác", onClick: () => void send(saved, before, old, false) } });
    } catch (error) {
      toast({ title: `Chưa đổi được ngày của “${clip(task.title)}”`, description: work.reason(error, task), tone: "error" });
      await work.refresh().catch(() => {});
    }
    setPending(({ [task.id]: _, ...rest }) => rest);
  }
  return { shown: (id: string): Span | undefined => pending[id], change: (task: HubTaskDTO, to: Span) => send(task, momentsFor(to, task, timezone), to, true) };
}
