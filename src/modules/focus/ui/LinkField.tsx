"use client";

import { useSubjects } from "@/modules/academic/queries";
import { useOpenTasks } from "@/modules/calendar/queries";
import { Button } from "@/shared/ui/Button";
import { Combobox, type ComboboxOption } from "@/shared/ui/Combobox";
import { LOST, NO_LINK } from "../clock";
import type { FocusDTO } from "../domain";
import { useHubChoices } from "../queries";

/** Everything that a session can be for. `current` keeps what an old session is for, also when that is finished or gone. */
export function useLinks(enabled: boolean, current?: { link: string; session: FocusDTO }) {
  const tasks = useOpenTasks(enabled), hub = useHubChoices(enabled), subjects = useSubjects();
  const lists = [tasks, hub, subjects], loaded = lists.every(({ data }) => data);
  const options: ComboboxOption[] = [
    { value: NO_LINK, label: "Không gắn với việc nào" },
    ...(tasks.data ?? []).map(({ id, title, subjectId }) => ({ value: `task:${id}`, label: title, note: subjects.data?.find((one) => one.id === subjectId)?.name })),
    ...(hub.data ?? []).map(({ id, title, hub }) => ({ value: `hub:${id}`, label: title, note: hub })),
    ...(subjects.data ?? []).filter(({ id, archivedAt }) => !archivedAt || current?.link === `subject:${id}`).map(({ id, name }) => ({ value: `subject:${id}`, label: name, note: "Môn học" })),
  ];
  if (current && !options.some(({ value }) => value === current.link)) {
    options.splice(1, 0, { value: current.link, label: current.session.title ?? LOST[current.session.lostTask ?? "own"] });
  }
  const failed = !loaded && lists.some(({ error }) => error);
  return { options, loaded, failed, retry: () => lists.forEach((list) => { if (list.error) void list.refetch(); }) };
}

export function LinkField({ links, value, error, onValueChange }: { links: ReturnType<typeof useLinks>; value: string; error?: string; onValueChange: (link: string) => void }) {
  const { options, loaded, failed, retry } = links;
  return (
    <div className="grid justify-items-start gap-2">
      <Combobox className="w-full" label="Học gì" options={options} value={options.some((o) => o.value === value) ? value : NO_LINK} onValueChange={onValueChange}
        error={error ?? (failed ? "Chưa tải được danh sách task và môn." : undefined)} hint={loaded ? "Gõ để tìm trong task và môn học." : "Đang tải danh sách…"} />
      {failed && <Button onClick={retry}>Thử lại</Button>}
    </div>
  );
}
