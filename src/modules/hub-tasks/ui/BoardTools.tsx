"use client";

import { ChevronsUpDown, List, ListFilter } from "lucide-react";
import type { MemberDTO } from "@/modules/hubs/domain";
import { TASK_PRIORITIES } from "@/modules/tasks/domain";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuCheckboxItem, MenuLabel } from "@/shared/ui/Menu";
import { Popover } from "@/shared/ui/Popover";
import type { LabelDTO, SprintDTO } from "../domain";
import { ALL, BACKLOG, chosenCount, NO_FILTERS, NOBODY, sprintOrder, type Filters } from "../plan";
import { setAddress } from "./address";
import { LabelName } from "./TaskCard";

const PRIORITY = { low: "Thấp", medium: "Vừa", high: "Cao" };
const toggled = <T,>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((old) => old !== value));
const write = (name: string, list: string[]) => setAddress({ [name]: list.join(",") || null });

/** Which tasks the board or the calendar shows, and how. All of it is in the address. `list` null: there is no list to choose. */
export function BoardTools({ filters, sprints, labels, members, list }: { filters: Filters; sprints: SprintDTO[]; labels: LabelDTO[]; members: MemberDTO[]; list: boolean | null }) {
  const { open, completed } = sprintOrder(sprints), { sprint, who, priority, label } = filters, count = chosenCount(filters);
  const pick = (value: string, label: string) => <MenuCheckboxItem key={value} checked={sprint === value} onCheckedChange={() => setAddress({ sprint: value })}><span className="block max-w-64 truncate">{label}</span></MenuCheckboxItem>;
  const shown = sprint === ALL ? "Mọi task" : sprint === BACKLOG ? "Backlog" : sprints.find(({ id }) => id === sprint)?.name;
  const people = members.filter(({ userId, status }) => status === "active" || who.includes(userId));
  return (
    <div role="group" aria-label={list === null ? "Chọn task trên Lịch" : "Chọn task trên Board"} className="flex min-w-0 items-center gap-2">
      <Menu align="end" trigger={<Button className="min-w-0 shrink"><span className="sr-only">Đang xem: </span><span className="max-w-[min(11rem,37vw)] truncate">{shown}</span><ChevronsUpDown aria-hidden /></Button>}>
        {pick(ALL, "Mọi task")}
        {pick(BACKLOG, "Backlog")}
        {open.length > 0 && <MenuLabel>Sprint</MenuLabel>}
        {open.map(({ id, name, state }) => pick(id, state === "active" ? `${name} (đang chạy)` : name))}
        {completed.length > 0 && <MenuLabel>Sprint đã xong</MenuLabel>}
        {completed.map(({ id, name }) => pick(id, name))}
      </Menu>
      <Popover title="Lọc task" description="Không chọn gì thì hiện tất cả." doneLabel="Xong" align="end"
        trigger={<Button aria-label={count ? `Lọc, đang chọn ${count}` : undefined}><ListFilter aria-hidden />Lọc{count > 0 && <span className="tabular-nums">({count})</span>}</Button>}>
        <fieldset>
          <legend className="mb-1 text-[0.8125rem] font-semibold">Người làm</legend>
          {people.map(({ userId, name }) => <Checkbox key={userId} label={<span className="wrap-anywhere">{name}</span>} checked={who.includes(userId)} onCheckedChange={(on) => write("who", toggled(who, userId, on === true))} />)}
          <Checkbox label="Chưa giao ai" checked={who.includes(NOBODY)} onCheckedChange={(on) => write("who", toggled(who, NOBODY, on === true))} />
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-[0.8125rem] font-semibold">Mức ưu tiên</legend>
          {[...TASK_PRIORITIES].reverse().map((one) => <Checkbox key={one} label={PRIORITY[one]} checked={priority.includes(one)} onCheckedChange={(on) => write("priority", toggled(priority, one, on === true))} />)}
        </fieldset>
        {labels.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-[0.8125rem] font-semibold">Nhãn</legend>
            {labels.map((one) => <Checkbox key={one.id} label={<LabelName label={one} />} checked={label.includes(one.id)} onCheckedChange={(on) => write("label", toggled(label, one.id, on === true))} />)}
          </fieldset>
        )}
        {count > 0 && <div><Button onClick={() => setAddress(NO_FILTERS)}>Bỏ lọc</Button></div>}
      </Popover>
      {list !== null && <IconButton label="Xem dạng danh sách" active={list} onClick={() => setAddress({ view: list ? null : "list" })}><List aria-hidden /></IconButton>}
    </div>
  );
}
