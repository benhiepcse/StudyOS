import type postgres from "postgres";
import type { Interval } from "@/modules/calendar/domain";
import { myHubTasks } from "@/modules/calendar/hub";
import { command } from "@/modules/hubs/service";
import { taskStatus } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { beginWrite, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { dayRange } from "@/shared/time/range";
import { profileZone } from "@/shared/time/zone";
import { breaksRules, namedGroups, rebalance } from "@/modules/study-plan/rebalance";
import { planOfTask } from "@/modules/study-plan/running";
import { readRules } from "./availability";
import type { AppliedDTO, HistoryItem, PlanDTO, PlanGroup, PlanState, WarningsDTO } from "./dto";
import { applyGroups } from "./groups";
import { clock, dayOf, hashOf, itemsOf, loadState } from "./load";
import { optionInput } from "./options";
import { planSchedule } from "./plan";
import type { ApplyInput, NewPlanInput } from "./schema";
import {
  ALGORITHM_VERSION, type AvailabilityException, type Change, type ChangeGroup, LOOKAHEAD_DAYS, type OptionKind, type SchedulingInput, type SchedulingResult, type Trigger,
} from "./types";
import { validate } from "./validate";
import { scheduleWarnings } from "./warnings";

// Đề xuất, xem, áp dụng và bỏ qua. Hoàn tác nằm ở undo.ts. Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người
// đang đăng nhập. Lệnh ghi khóa user_state trước (beginWrite), nên hai thiết bị cùng áp dụng thì chạy lần lượt.

const HISTORY_SIZE = 30;
/** Đề xuất chưa áp dụng giữ lại được: đủ cho vài tab đang mở. */
const MAX_UNAPPLIED = 5;
/** Lịch lặp được tính từng buổi từ hôm nay tới khoảng đang xem, nên khoảng đó không được ở quá xa. */
const MAX_DAYS_AHEAD = 366;

type PlanRow = {
  id: string;
  trigger: NewPlanInput["trigger"];
  params: { trigger: Trigger | StudyTrigger; now: string };
  baseRev: number;
  inputHash: string;
  windowStart: Date;
  windowEnd: Date;
  algorithm: string;
  state: PlanState;
  result: SchedulingResult;
  choice: PlanDTO["choice"];
  createdAt: Date;
  expiresAt: Date;
};

async function planRow(tx: Tx, id: string): Promise<PlanRow> {
  const [row] = await tx<PlanRow[]>`
    select id, trigger, params, base_plan_rev::int as "baseRev", input_hash as "inputHash", window_start as "windowStart",
      window_end as "windowEnd", algorithm_ver as algorithm, state, result, choice, created_at as "createdAt", expires_at as "expiresAt"
    from app.schedule_plans where id = ${id}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

const revisions = async (tx: Tx) =>
  (await tx<{ plan: number; sync: number }[]>`
    select plan_rev::int as plan, sync_rev::int as sync from app.user_state where user_id = app.actor_id()`)[0]!;

// Tạo đề xuất ---------------------------------------------------------------------

/**
 * Chỉ lưu đề xuất, chưa đổi phiên nào, nên `plan_rev` đứng yên. Trả mã thôi: câu trả lời của `run` nằm lại trong
 * `idempotency_keys`, còn tên task nhóm thì phải mất khi rời nhóm. Route đọc đề xuất bằng `getPlan` sau khi đã lưu.
 */
export async function createPlan(tx: Tx, request: NewPlanInput): Promise<{ id: string }> {
  const locked = await beginWrite(tx, { plan: false });
  const now = await clock(tx);
  if (request.trigger === "rebalance_study") {
    const { groups, missing, state, endAt, hash } = await rebalance(tx, request.studyPlanId, now);
    const result: SchedulingResult = {
      algorithm: ALGORITHM_VERSION, groups: namedGroups(groups, request.studyPlanId), conflicts: [], options: [], limited: { droppedItems: 0, windowEndsAt: null, moreToBalance: false },
      unscheduled: missing.map(({ itemId, minutes }) => ({ itemId, reason: "NO_FREE_TIME", missingMin: minutes, blockedBy: [] })),
    };
    return savePlan(tx, { kind: request.trigger, studyPlanId: request.studyPlanId }, now, { startAt: state.window.startAt, endAt }, hash, result);
  }
  const trigger = await triggerOf(locked, request);
  const window = windowOf(request, now, await profileZone(tx));
  const input: SchedulingInput = { ...(await loadState(tx, now, window.endAt)), window, trigger };
  const result = planSchedule(input);
  check(input, result.groups);
  for (const option of result.options) check(optionInput(input, option), option.groups);
  return savePlan(tx, trigger, now, window, hashOf(input), result);
}

type StudyTrigger = { kind: "rebalance_study"; studyPlanId: string };
async function savePlan(tx: Tx, trigger: Trigger | StudyTrigger, now: string, window: Interval, hash: string, result: SchedulingResult): Promise<{ id: string }> {
  await tx`
    delete from app.schedule_plans where id in (
      select id from app.schedule_plans where state in ('proposed', 'rejected') order by created_at desc, id offset ${MAX_UNAPPLIED - 1})`;
  await tx`
    delete from app.schedule_plans where id in (
      select id from app.schedule_plans where state in ('applied', 'undone') order by applied_rev desc offset ${HISTORY_SIZE})`;
  const [{ id }] = await tx`
    insert into app.schedule_plans (user_id, trigger, params, base_plan_rev, input_hash, window_start, window_end, algorithm_ver, result)
    values (app.actor_id(), ${trigger.kind}, ${tx.json({ trigger, now } as postgres.JSONValue)}, ${(await revisions(tx)).plan}, ${hash},
      ${window.startAt}, ${window.endAt}, ${result.algorithm}, ${tx.json(result as unknown as postgres.JSONValue)})
    returning id`;
  return { id };
}

/** Đổi lệnh của người dùng thành nút của engine, và kiểm rằng task hay nhóm đó là của họ. */
type OwnInput = Exclude<NewPlanInput, { trigger: "rebalance_study" }>;

async function triggerOf(tx: WriteTx, request: OwnInput): Promise<Trigger> {
  switch (request.trigger) {
    case "optimize_today":
    case "optimize_range":
    case "balance_overdue": return { kind: request.trigger };
    case "balance_hub_workload": {
      const [hub] = await tx`
        select 1 from app.hubs h join app.hub_members m on m.hub_id = h.id
        where h.id = ${request.hubId} and h.deleted_at is null and m.user_id = app.actor_id() and m.status = 'active'`;
      if (!hub) throw invalid({ hubId: ["Không tìm thấy nhóm này."] });
      return { kind: request.trigger, hubId: request.hubId };
    }
    case "prioritize_task": {
      const { taskId, hubTaskId, target } = request;
      const [part] = hubTaskId ? await tx<{ done: boolean }[]>`select h.done from ${myHubTasks(tx)} where h.id = ${hubTaskId}` : [];
      const status = taskId ? await taskStatus(tx, taskId) : part && (part.done ? "completed" : "todo");
      if (!status) throw invalid({ [taskId ? "taskId" : "hubTaskId"]: ["Không tìm thấy task này. Hãy chọn task khác."] });
      if (status === "completed") throw new ApiError("TASK_COMPLETED", 409);
      const study = taskId && await planOfTask(tx, taskId);
      if (study) throw invalid({ taskId: [`Task này nằm trong kế hoạch học “${study.title}”. Hãy bấm Xếp lại ở trang kế hoạch.`] });
      return { kind: request.trigger, itemId: (taskId ?? hubTaskId)!, target };
    }
  }
}

function windowOf(request: OwnInput, now: string, zone: string): SchedulingInput["window"] {
  const today = dayOf(now, zone);
  const span = (first: Temporal.PlainDate, last: Temporal.PlainDate) => {
    const from = dayRange(first, zone).from.epochMilliseconds;
    return {
      startAt: new Date(Math.max(from, Date.parse(now))).toISOString(),
      endAt: new Date(dayRange(last, zone).to.epochMilliseconds).toISOString(),
    };
  };
  if (request.trigger === "optimize_range") {
    const [from, to] = [Temporal.PlainDate.from(request.from), Temporal.PlainDate.from(request.to)];
    if (Temporal.PlainDate.compare(to, today) < 0) throw invalid({ to: ["Khoảng này đã qua. Hãy chọn tuần này hoặc tuần sau."] });
    if (today.until(to).days > MAX_DAYS_AHEAD) throw invalid({ to: ["Chỉ xếp được lịch trong một năm tới."] });
    return span(from, to);
  }
  const target = request.trigger === "prioritize_task" ? request.target : null;
  if (request.trigger === "optimize_today" || target === "today") return span(today, today);
  if (target === "tomorrow") return span(today.add({ days: 1 }), today.add({ days: 1 }));
  return span(today, today.add({ days: LOOKAHEAD_DAYS - 1 }));
}

/** Lịch phạm luật là lỗi của engine: trả 500, và nhật ký ghi tên các luật cùng nơi gọi. Không có tên task hay giờ nào trong đó. */
function check(input: SchedulingInput, groups: ChangeGroup[]): void {
  const violations = validate(input, applyGroups(input.blocks, groups));
  if (!violations.length) return;
  const rules = [...new Set(violations.map(({ rule }) => rule))].join(",");
  throw Object.assign(new Error("Lịch đề xuất phạm luật."), { name: "InvalidPlan", code: `${input.trigger.kind}:${rules}` });
}

// Đọc ---------------------------------------------------------------------------

const changesIn = (groups: ChangeGroup[]) => groups.flatMap(({ changes }) => changes);

/** Thuật toán mới có thể không còn coi kết quả cũ là hợp lệ, nên đề xuất của bản cũ phải tạo lại. */
const isOutdated = (row: PlanRow, now: string, planRev: number) =>
  row.state !== "proposed" || row.expiresAt <= new Date(now) || row.baseRev !== planRev || row.algorithm !== ALGORITHM_VERSION;

/** Thay đổi đụng tới một phiên đã bắt đầu, hoặc xếp vào giờ đã qua. Chỉ xét những nhóm được chọn. */
const hasBegun = (changes: Change[], now: string) =>
  changes.some(({ before, after }) => [before, after].some((time) => time && Date.parse(time.startAt) < Date.parse(now)));

export async function getPlan(tx: Tx, id: string): Promise<PlanDTO> {
  const row = await planRow(tx, id);
  const { result, state } = row;
  const now = await clock(tx);
  const mark = (list: ChangeGroup[]): PlanGroup[] => list.map((group) => ({ ...group, stale: hasBegun(group.changes, now) }));
  const groups = mark(result.groups), options = result.options.map((option) => ({ ...option, groups: mark(option.groups) }));
  const choices = [...groups, ...options.flatMap((option) => option.groups)];
  const stale = isOutdated(row, now, (await revisions(tx)).plan) || (choices.length > 0 && choices.every((group) => group.stale));
  const mentioned = [
    ...changesIn(choices).map(({ itemId }) => itemId),
    ...result.unscheduled.flatMap(({ itemId, blockedBy }) => [itemId, ...blockedBy]),
    ...result.conflicts.map(({ itemId }) => itemId),
    ...(row.params.trigger.kind === "prioritize_task" ? [row.params.trigger.itemId] : []),
  ];
  return {
    ...result, groups, options,
    id, trigger: row.trigger, state, stale,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    window: { startAt: row.windowStart.toISOString(), endAt: row.windowEnd.toISOString() },
    usesDefaultHours: (await readRules(tx)).usesDefault,
    items: await itemsOf(tx, mentioned),
    choice: row.choice,
  };
}

export async function listHistory(tx: Tx): Promise<HistoryItem[]> {
  const rows = await tx<(Omit<HistoryItem, "appliedAt" | "undoneAt" | "undoable"> & { appliedAt: Date; undoneAt: Date | null })[]>`
    select id, trigger, state, applied_at as "appliedAt", undone_at as "undoneAt",
      (select count(*)::int from app.plan_applications a where a.plan_id = p.id) as changes
    from app.schedule_plans p where state in ('applied', 'undone')
    order by applied_rev desc limit ${HISTORY_SIZE}`;
  return rows.map((row, i) => ({
    ...row, appliedAt: row.appliedAt.toISOString(), undoneAt: row.undoneAt?.toISOString() ?? null, undoable: i === 0 && row.state === "applied",
  }));
}

export async function getWarnings(tx: Tx): Promise<WarningsDTO> {
  const warnings = scheduleWarnings(await loadState(tx, await clock(tx)));
  const mentioned = [...warnings.clashes, ...warnings.atRisk].map(({ itemId }) => itemId);
  return { ...warnings, usesDefaultHours: (await readRules(tx)).usesDefault, items: await itemsOf(tx, mentioned) };
}

// Bỏ qua và áp dụng -----------------------------------------------------------------

export async function rejectPlan(tx: Tx, id: string): Promise<{ id: string; state: "rejected" }> {
  await beginWrite(tx, { plan: false });
  const { state } = await planRow(tx, id);
  if (state === "applied" || state === "undone") throw new ApiError("INVALID_TRANSITION", 409);
  await tx`update app.schedule_plans set state = 'rejected' where id = ${id}`;
  return { id, state: "rejected" };
}

/**
 * Chỉ áp dụng khi mọi dữ liệu mà đề xuất dựa vào còn y nguyên. Khi đó dựng lại đúng dữ liệu vào lúc tạo (cùng `now`) và kiểm
 * phần đã chọn; giờ thật chỉ dùng để biết có phiên nào đã bắt đầu.
 */
export async function applyPlan(tx: Tx, id: string, { option: kind, groupIds }: ApplyInput): Promise<AppliedDTO> {
  await beginWrite(tx, { plan: true });
  const row = await planRow(tx, id);
  const now = await clock(tx);
  const rev = await revisions(tx);
  const stale = () => new ApiError("STALE_PLAN", 409);
  // beginWrite vừa tăng plan_rev lên một.
  if (isOutdated(row, now, rev.plan - 1)) throw stale();

  if (row.params.trigger.kind === "rebalance_study") {
    const made = await rebalance(tx, row.params.trigger.studyPlanId, row.params.now), { studyPlanId } = row.params.trigger;
    if (made.hash !== row.inputHash) throw stale();
    const wanted = new Set(groupIds ?? made.groups.map((group) => group.id)), chosen = made.groups.filter((group) => wanted.has(group.id));
    if (kind) throw invalid({ option: ["Đề xuất này không có phương án để chọn."] });
    if (!chosen.length || chosen.length !== wanted.size) throw invalid({ groupIds: ["Có thay đổi không nằm trong đề xuất này."] });
    if (hasBegun(changesIn(chosen), now)) throw stale();
    if (breaksRules(made, chosen)) throw invalid({ groupIds: ["Các thay đổi này phải đi cùng nhau. Hãy chọn thêm thay đổi của cùng bài."] });
    return finishPlan(tx, id, now, rev.sync, null, namedGroups(chosen, studyPlanId), made.state.fixed, null);
  }
  const window = { startAt: row.windowStart.toISOString(), endAt: row.windowEnd.toISOString() };
  const input: SchedulingInput = { ...(await loadState(tx, row.params.now, window.endAt)), window, trigger: row.params.trigger };
  if (hashOf(input) !== row.inputHash) throw stale();

  const { groups, extra, used } = choose(row.result, input, kind, groupIds);
  if (hasBegun(changesIn(groups), now)) throw stale();
  check(used, groups);

  for (const { startAt, endAt, kind: type } of extra) {
    await tx`
      insert into app.availability_exceptions (user_id, start_at, end_at, kind, plan_id)
      values (app.actor_id(), ${startAt}, ${endAt}, ${type}, ${id})`;
  }
  return finishPlan(tx, id, now, rev.sync, kind ?? null, groups, input.fixed, new Set(input.items.filter(({ hubId }) => hubId === null).map(({ id }) => id)));
}

/** `personal`: các task cá nhân. null: mọi task đều là của riêng mình. */
async function finishPlan(tx: Tx, id: string, now: string, sync: number, option: OptionKind | null, groups: ChangeGroup[], fixed: Interval[], personal: Set<string> | null): Promise<AppliedDTO> {
  const changes = changesIn(groups);
  await writeChanges(tx, id, fixed, personal, changes);
  await tx`
    update app.schedule_plans set state = 'applied', applied_at = ${now}, applied_rev = ${sync},
      choice = ${tx.json({ option, groupIds: groups.map((group) => group.id) })}
    where id = ${id}`;
  return { id, state: "applied", changes: changes.length };
}

function choose(result: SchedulingResult, input: SchedulingInput, kind: OptionKind | undefined, groupIds: string[] | undefined) {
  const option = result.options.find((one) => one.kind === kind);
  if (result.options.length ? !option : kind) throw invalid({ option: ["Chọn một phương án có trong đề xuất."] });
  const offered = option?.groups ?? result.groups;
  const wanted = new Set(groupIds ?? offered.map(({ id }) => id));
  const groups = offered.filter(({ id }) => wanted.has(id));
  if (groups.length !== wanted.size) throw invalid({ groupIds: ["Có thay đổi không nằm trong đề xuất này."] });
  if (!groups.length) throw invalid({ groupIds: ["Đề xuất này không có thay đổi nào để áp dụng."] });
  const extra = usedPart(option?.addAvailability ?? [], groups);
  return { groups, extra, used: option ? optionInput(input, { ...option, addAvailability: extra }) : input };
}

/** Mỗi khoảng rảnh thêm được thu lại vừa đủ cho các phiên đã chọn; khoảng không phiên nào dùng thì bỏ. */
function usedPart(extra: AvailabilityException[], groups: ChangeGroup[]): AvailabilityException[] {
  return extra.flatMap((span) => {
    const inside = changesIn(groups).flatMap(({ after }) => (after && after.startAt < span.endAt && span.startAt < after.endAt ? [after] : []));
    if (!inside.length) return [];
    // Mọi giờ ở đây do engine ghi, cùng một dạng ISO theo UTC, nên so chữ là so thời điểm.
    const startAt = inside.map((one) => one.startAt).sort()[0]!, endAt = inside.map((one) => one.endAt).sort().at(-1)!;
    return [{ ...span, startAt: startAt > span.startAt ? startAt : span.startAt, endAt: endAt < span.endAt ? endAt : span.endAt }];
  });
}

/**
 * Database xét chồng giờ sau từng dòng, nên các phiên đổi chỗ cho nhau phải cùng rời chỗ cũ rồi mới vào chỗ mới. Trạng thái
 * `hidden` ở giữa không ai thấy, vì cả hai bước nằm trong một transaction.
 */
async function writeChanges(tx: Tx, planId: string, fixed: Interval[], personal: Set<string> | null, changes: Change[]): Promise<void> {
  const ids = changes.flatMap(({ blockId }) => blockId ?? []);
  const rows = await tx<{ id: string; origin: string; planId: string | null }[]>`
    select id, origin, plan_id as "planId" from app.time_blocks where id = any (${ids}::uuid[])`;
  const old = new Map(rows.map(({ id, ...rest }) => [id, rest]));
  await tx`update app.time_blocks set placement = 'hidden' where id = any (${ids}::uuid[])`;

  const clashed = ({ startAt, endAt }: Interval) =>
    fixed.some((item) => Date.parse(item.startAt) < Date.parse(endAt) && Date.parse(startAt) < Date.parse(item.endAt));

  for (const { kind, blockId, itemId, before, after, study } of changes) {
    const id = blockId ?? (await addBlock(itemId, after!, study)), origin = study ? "study" : "schedule";
    const [{ version }] = await tx<{ version: number }[]>`
      update app.time_blocks set ${!blockId ? tx`origin = ${origin}, plan_id = ${planId}`
        : after ? tx`start_at = ${after.startAt}, end_at = ${after.endAt}, placement = 'placed', plan_id = ${planId},
            origin = ${kind === "move" ? origin : tx`origin`}, version = version + 1, updated_at = now()`
          : tx`placement = 'placed', deleted_at = now(), version = version + 1, updated_at = now()`}
      where id = ${id} returning version`;
    const was = before && { startAt: before.startAt, endAt: before.endAt, clashed: clashed(before), ...old.get(id)! };
    await tx`
      insert into app.plan_applications (plan_id, block_id, user_id, before, after, after_version)
      values (${planId}, ${id}, app.actor_id(), ${was && tx.json(was)}, ${after && tx.json({ startAt: after.startAt, endAt: after.endAt })}, ${version})`;
  }

  async function addBlock(itemId: string, { startAt, endAt }: Interval, study: Change["study"]): Promise<string> {
    const [{ id }] = await command(!personal || personal.has(itemId)
      ? tx`insert into app.time_blocks (user_id, task_id, start_at, end_at, study_plan_id, study_kind)
          values (app.actor_id(), ${itemId}, ${startAt}, ${endAt}, ${study?.planId ?? null}, ${study?.kind ?? null}) returning id`
      : tx`select app.add_hub_block(${itemId}, ${startAt}, ${endAt}) as id`);
    return id;
  }
}
