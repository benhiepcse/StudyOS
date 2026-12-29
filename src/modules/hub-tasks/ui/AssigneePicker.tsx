"use client";

import { useId } from "react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { Avatar } from "@/shared/ui/Avatar";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Select } from "@/shared/ui/Select";
import type { HubTaskValues } from "../form";
import { NOBODY } from "../plan";

type Chosen = HubTaskValues["assignees"];

/** Who does the task, and who of them leads. Somebody who has left can be taken off, but not added. */
export function AssigneePicker({ members, me, value, error, onValueChange }: { members: MemberDTO[]; me: string; value: Chosen; error?: string; onValueChange: (value: Chosen) => void }) {
  const id = useId(), chosen = (userId: string) => value.some((one) => one.userId === userId);
  const listed = members.filter(({ userId, status }) => status === "active" || value.some((one) => one.userId === userId));
  const leads = members.filter(({ userId, status }) => status === "active" && chosen(userId));
  const toggle = (userId: string, on: boolean) => onValueChange(on ? [...value, { userId, isPrimary: false }] : value.filter((one) => one.userId !== userId));
  return (
    <div className="grid gap-3">
      <fieldset aria-describedby={error ? `${id}-error` : undefined}>
        <legend className="mb-1.5 text-[0.8125rem] font-semibold">Người làm</legend>
        <div className="max-h-52 overflow-y-auto rounded-2xl bg-(--flat-trough) px-3 py-1.5">
          {listed.map(({ userId, name, status }) => (
            <Checkbox key={userId} checked={chosen(userId)} onCheckedChange={(on) => toggle(userId, on === true)}
              label={<span className="flex min-w-0 items-center gap-2"><Avatar name={name} className="size-6 text-xs" /><span className="min-w-0 wrap-anywhere">{name}{userId === me && " (bạn)"}{status !== "active" && " (đã rời nhóm)"}</span></span>} />
          ))}
        </div>
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{error}</p>
      </fieldset>
      {leads.length > 1 && (
        <Select label="Người chính" value={value.find(({ isPrimary }) => isPrimary)?.userId ?? NOBODY}
          onValueChange={(lead) => onValueChange(value.map(({ userId }) => ({ userId, isPrimary: userId === lead })))}
          options={[{ value: NOBODY, label: "Không chọn" }, ...leads.map(({ userId, name }) => ({ value: userId, label: name }))]} />
      )}
    </div>
  );
}
