import { draft, groupsOf } from "./draft";
import { applyGroups } from "./groups";
import { planOptions } from "./options";
import { isoOf, minuteOf } from "./spans";
import { ALGORITHM_VERSION, type SchedulingInput, type SchedulingResult, type Unscheduled } from "./types";
import { findClashesIn } from "./warnings";

/**
 * Đề xuất lịch mới. Hàm thuần: cùng dữ liệu vào thì cùng kết quả, và đưa kết quả vào chạy lại thì không đổi gì.
 * Nơi gọi phải chạy `validate(input, applyGroups(input.blocks, groups))` trước khi dùng.
 */
export function planSchedule(input: SchedulingInput): SchedulingResult {
  const { trigger } = input;
  const plan = draft(input);
  const { scope, outcomes } = plan;
  const target = trigger.kind === "prioritize_task" && !trigger.alsoMove && !trigger.spillUntil ? outcomes.get(trigger.itemId) : undefined;
  const need = scope.works[0]?.need ?? 0;
  const short = target !== undefined && target.placedMin < need;
  const groups = short ? [] : groupsOf(input, plan);

  const unscheduled = scope.works.flatMap(({ item }): Unscheduled[] => {
    const { missingMin, reason, blockedBy, placedMin } = outcomes.get(item.id)!;
    const missing = short ? need - placedMin : missingMin;
    if (reason === null || (missing === 0 && reason !== "NEEDS_ESTIMATE")) return [];
    return [{ itemId: item.id, reason, missingMin: reason === "NEEDS_ESTIMATE" ? null : missing, blockedBy }];
  });
  const fixable = short && target.reason !== "BLOCKED_BY_DEPENDENCY" && !scope.works[0]!.item.cannotPlace;
  return {
    algorithm: ALGORITHM_VERSION,
    groups,
    unscheduled,
    conflicts: findClashesIn(applyGroups(input.blocks, groups), input.fixed, minuteOf(input.now)),
    options: fixable ? planOptions(input, plan) : [],
    limited: { droppedItems: scope.droppedItems, windowEndsAt: scope.windowCut === null ? null : isoOf(scope.windowCut), moreToBalance: plan.moreToBalance },
  };
}
