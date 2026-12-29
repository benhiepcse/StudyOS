import { ArrowRight, MoveHorizontal, Plus, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { showMinutes } from "@/modules/calendar/plan";
import { Badge } from "@/shared/ui/Badge";
import { Checkbox } from "@/shared/ui/Checkbox";
import type { PlanGroup } from "../dto";
import type { Change } from "../types";
import { groupText, minutesOf, changeName, type PlanView, spanText, whyText } from "../view";

export const STATES: Record<Change["kind"], { word: string; Icon: LucideIcon; tone: "completed" | "progress" | "overdue" }> = {
  create: { word: "Mới", Icon: Plus, tone: "completed" }, move: { word: "Dời", Icon: ArrowRight, tone: "progress" },
  resize: { word: "Đổi độ dài", Icon: MoveHorizontal, tone: "progress" }, remove: { word: "Bỏ", Icon: X, tone: "overdue" },
};

/** The changes with a tick each. Those that need each other are one group with one tick. */
export function ChangeList({ groups, chosen, off, dead, view, onOff }: {
  groups: PlanGroup[]; chosen: Set<string>; off: ReadonlySet<string>; dead: boolean; view: PlanView; onOff: (off: ReadonlySet<string>) => void;
}) {
  const open = groups.filter(({ stale }) => !stale);
  const tick = (id: string, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(id);
    else next.add(id);
    onOff(next);
  };
  return (
    <section aria-labelledby="plan-changes" className="grid min-w-0 gap-2">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 id="plan-changes" className="text-[0.9375rem] font-bold">Thay đổi</h3>
        {open.length > 1 && (
          <Checkbox label="Chọn tất cả" disabled={dead} checked={chosen.size === open.length ? true : chosen.size ? "indeterminate" : false}
            onCheckedChange={() => onOff(new Set(chosen.size === open.length ? open.map(({ id }) => id) : []))} />
        )}
      </div>
      <ul className="grid gap-2">
        {groups.map((group) => (
          <li key={group.id} className="rounded-2xl bg-(--flat-chip) px-3 py-2">
            <Checkbox className="items-start! [&>button]:mt-1.5" disabled={dead || group.stale} checked={chosen.has(group.id)} onCheckedChange={(on) => tick(group.id, on === true)}
              label={group.changes.length === 1 ? <One change={group.changes[0]!} view={view} /> : (
                <span className="grid gap-2.5">
                  <span><span className="block font-semibold">{groupText(group)}</span><span className="block text-[0.8125rem] text-(--text-2)">Các thay đổi này cần nhau nên đi cùng nhau.</span></span>
                  {group.changes.map((change, i) => <One key={i} change={change} view={view} />)}
                </span>
              )} />
            {group.stale && <p className="pb-1 pl-7 text-[0.8125rem] font-medium text-(--glass-danger-ink)">Một phiên ở đây đã bắt đầu, nên không chọn được nữa.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function One({ change, view }: { change: Change; view: PlanView }) {
  const { word, Icon, tone } = STATES[change.kind], { plan, viewer } = view, hub = plan.items[change.itemId]?.hub;
  const time = (text: ReactNode) => <span className="tabular-nums">{text}</span>;
  return (
    <span className="grid gap-1">
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 font-semibold wrap-anywhere">{changeName(plan.items, change)}{hub && <span className="font-normal text-(--text-2)">, nhóm {hub.name}</span>}</span>
        <span className="flex shrink-0 flex-wrap justify-end gap-1">
          <Badge tone={tone} icon={Icon}>{word}</Badge>
          {change.late && <Badge tone="overdue">Trễ</Badge>}
        </span>
      </span>
      <span>
        {change.before && time(spanText(change.before, viewer))}
        {change.before && change.after && <> <span aria-hidden>→</span><span className="sr-only">sang</span> </>}
        {change.after && time(<b className="font-semibold">{spanText(change.after, viewer)}</b>)}
        {change.after && <> <span className="whitespace-nowrap text-(--text-2)">({showMinutes(minutesOf(change.after))})</span></>}
      </span>
      <span className="text-[0.8125rem] text-(--text-2)">{whyText(change, view)}</span>
    </span>
  );
}
