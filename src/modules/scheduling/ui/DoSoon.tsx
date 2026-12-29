"use client";

import { CalendarClock } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { TARGET_NAMES } from "../view";
import { usePlanner } from "./Planner";

/** Finds room for one task: today, tomorrow, or as soon as there is any. Shows the proposal first. */
export function DoSoon({ task }: { task: { taskId: string } | { hubTaskId: string } }) {
  const plan = usePlanner();
  return (
    <Menu align="end" trigger={<Button data-guide-id="task-soon"><CalendarClock aria-hidden />Xếp giờ làm</Button>}>
      {(["today", "tomorrow", "asap"] as const).map((target) => (
        <MenuItem key={target} onSelect={() => plan({ trigger: "prioritize_task", target, ...task })}>{TARGET_NAMES[target]}</MenuItem>
      ))}
    </Menu>
  );
}
