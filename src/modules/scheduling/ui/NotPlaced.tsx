import { CircleHelp, Clock4 } from "lucide-react";
import { showMinutes } from "@/modules/calendar/plan";
import { Button, ButtonLink } from "@/shared/ui/Button";
import type { PlanDTO, PlanItem } from "../dto";
import { nameOf, taskHref, unscheduledText } from "../view";

const MARKS = [15, 30, 60, 120];

/** Sets how many minutes are left of a task, and with that makes a new proposal. The estimate of the hub is only a hint. */
export function RemainingButtons({ item, fits = 0, disabled, onPick }: { item: PlanItem; /** What has room now. */ fits?: number; disabled: boolean; onPick: (minutes: number) => void }) {
  const marks = [...new Set([...(fits ? [fits] : []), ...MARKS.filter((mark) => !fits || (item.remainingMin ?? Infinity) > mark)])].sort((a, b) => a - b);
  return (
    <div className="grid gap-1.5">
      <div role="group" aria-label={`Số phút còn lại của ${item.title}`} className="flex flex-wrap gap-2">
        {marks.map((minutes) => <Button key={minutes} disabled={disabled} onClick={() => onPick(minutes)}>{showMinutes(minutes)}</Button>)}
        {item.suggestedMin !== null && !marks.includes(item.suggestedMin) && <Button disabled={disabled} onClick={() => onPick(item.suggestedMin!)}>{showMinutes(item.suggestedMin)}</Button>}
      </div>
      {item.suggestedMin !== null && <p className="text-[0.8125rem] text-(--text-2)">Gợi ý {showMinutes(item.suggestedMin)}: ước lượng chung chia cho số người làm.</p>}
      {item.kind === "hub_task" && <p className="text-[0.8125rem] text-(--text-2)">Chỉ mình bạn thấy số bạn chọn.</p>}
    </div>
  );
}

/** What does not fit, why, and what to do about it. */
export function NotPlaced({ plan, dead, close, onRemaining }: { plan: PlanDTO; dead: boolean; close: () => void; onRemaining: (itemId: string, minutes: number) => void }) {
  return (
    <section aria-labelledby="plan-left" className="grid min-w-0 gap-2">
      <h3 id="plan-left" className="text-[0.9375rem] font-bold">Chưa xếp được <span className="text-sm font-semibold text-(--text-2) tabular-nums">{plan.unscheduled.length}</span></h3>
      <ul className="grid items-start gap-2 lg:grid-cols-2">
        {plan.unscheduled.map((one) => {
          const item = plan.items[one.itemId], href = item && taskHref(item), estimate = one.reason === "NEEDS_ESTIMATE", Icon = estimate ? CircleHelp : Clock4;
          const hours = one.reason === "NO_FREE_TIME" || one.reason === "DAILY_CAP" || one.reason === "SESSION_TOO_SHORT";
          return (
            <li key={one.itemId} className="flex min-w-0 gap-2.5 rounded-2xl bg-(--flat-chip) p-3">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />
              <div className="grid min-w-0 flex-1 gap-2">
                <div>
                  <p className="font-semibold wrap-anywhere">{nameOf(plan.items, one.itemId)}{item?.hub && <span className="font-normal text-(--text-2)">, nhóm {item.hub.name}</span>}</p>
                  <p className="text-[0.8125rem] wrap-anywhere">{unscheduledText(one, plan.items)}</p>
                </div>
                {item && estimate && <RemainingButtons item={item} disabled={dead} onPick={(minutes) => onRemaining(item.id, minutes)} />}
                {item && !estimate && (
                  <div className="flex flex-wrap gap-2">
                    {hours && <ButtonLink href="/settings#gio-hoc" onClick={close}>Sửa giờ học</ButtonLink>}
                    {href && <ButtonLink href={href} onClick={close}>{one.reason === "AFTER_DEADLINE" ? "Sửa hạn" : "Mở task"}</ButtonLink>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
