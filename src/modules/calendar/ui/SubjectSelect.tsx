"use client";

import { useSubjects } from "@/modules/academic/queries";
import { Select } from "@/shared/ui/Select";
import { NONE } from "../eventForm";

export function SubjectSelect({ value, error, onPick }: { value: string; error?: string; onPick: (id: string, name: string) => void }) {
  const subjects = (useSubjects().data ?? []).filter(({ id, archivedAt }) => !archivedAt || id === value);
  return (
    <Select label="Môn học" value={value} error={error} onValueChange={(id) => onPick(id, subjects.find((s) => s.id === id)?.name ?? "")}
      options={[{ value: NONE, label: "Không thuộc môn nào" }, ...subjects.map(({ id, name }) => ({ value: id, label: name }))]} />
  );
}
