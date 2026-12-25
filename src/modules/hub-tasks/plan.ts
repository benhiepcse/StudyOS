import type { MemberDTO } from "@/modules/hubs/domain";
import { TASK_PRIORITIES, type TaskPriority } from "@/modules/tasks/domain";
import { addDays, localParts, showDate } from "@/shared/time/local";
import { HUB_TASK_STATUSES, type HubTaskDTO, type HubTaskStatus, type LabelDTO, type SprintDTO } from "./domain";

// Phần tính toán của Board và Kế hoạch, không đụng tới React hay mạng.

export const STATUS_NAMES: Record<HubTaskStatus, string> = { todo: "Cần làm", in_progress: "Đang làm", review: "Chờ xem lại", done: "Xong" };

// Bộ lọc -------------------------------------------------------------------------

export const ALL = "all", BACKLOG = "backlog", NOBODY = "none";
/** `sprint`: ALL, BACKLOG hoặc mã của Sprint. Danh sách rỗng là không lọc. */
export interface Filters { sprint: string; who: string[]; priority: TaskPriority[]; label: string[] }
/** Đang chọn bao nhiêu thứ để lọc, không kể Sprint. */
export const chosenCount = ({ who, priority, label }: Filters) => who.length + priority.length + label.length;
/** Phần của địa chỉ khi bỏ lọc. */
export const NO_FILTERS = { who: null, priority: null, label: null };

/** Đọc bộ lọc từ địa chỉ. Không ghi Sprint, hoặc Sprint không còn, thì là Sprint đang chạy, không có thì mọi task.
 * Nhãn đã xóa bị bỏ qua, nếu không thì link cũ ẩn hết task mà không chỗ nào cho thấy vì sao. */
export function readFilters(params: Pick<URLSearchParams, "get">, sprints: SprintDTO[], labels: LabelDTO[] = []): Filters {
  const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean);
  const asked = params.get("sprint");
  const known = asked === ALL || asked === BACKLOG || sprints.some(({ id }) => id === asked);
  return { sprint: known ? asked! : defaultSprint(sprints), who: list("who"), priority: TASK_PRIORITIES.filter((one) => list("priority").includes(one)), label: labels.map(({ id }) => id).filter((id) => list("label").includes(id)) };
}
export const defaultSprint = (sprints: SprintDTO[]) => sprints.find(({ state }) => state === "active")?.id ?? ALL;

export const shows = ({ sprint, who, priority, label }: Filters) => (task: HubTaskDTO): boolean =>
  (sprint === ALL || (task.sprintId ?? BACKLOG) === sprint)
  && (!priority.length || priority.includes(task.priority))
  && (!label.length || task.labelIds.some((id) => label.includes(id)))
  && (!who.length || task.assignees.some(({ userId }) => who.includes(userId)) || (who.includes(NOBODY) && !task.assignees.length));

// Di chuyển ----------------------------------------------------------------------

/** Lệnh gửi tới `/move`. `before` null là cuối. */
export interface Move { id: string; status?: HubTaskStatus; sprintId?: string | null; before: string | null }

/** Danh sách sau lệnh, theo đúng luật của server: `before` không còn ở nơi đích thì task đứng cuối. */
export function applyMove(tasks: HubTaskDTO[], { id, status, sprintId, before }: Move): HubTaskDTO[] {
  const task = tasks.find((one) => one.id === id);
  if (!task) return tasks;
  const moved = { ...task, status: status ?? task.status, sprintId: sprintId === undefined ? task.sprintId : sprintId };
  if (moved.status === "done") Object.assign(moved, { blockedReason: null, needsReassignment: false });
  const rest = tasks.filter((one) => one !== task);
  const at = rest.findIndex((one) => one.id === before && (!status || one.status === status) && (sprintId === undefined || one.sprintId === sprintId));
  return at < 0 ? [...rest, moved] : rest.toSpliced(at, 0, moved);
}

/** Một cột, hay một Sprint, mà thẻ có thể thả vào. */
export interface Group { key: string; name: string; tasks: HubTaskDTO[] }
/** Chỗ thả: đứng trước `before`, hoặc cuối nhóm. */
export interface Slot { group: string; before: string | null }

/** Chỗ hiện tại của một thẻ. */
export function slotOf(groups: Group[], id: string): Slot | null {
  for (const { key, tasks } of groups) {
    const at = tasks.findIndex((task) => task.id === id);
    if (at >= 0) return { group: key, before: tasks[at + 1]?.id ?? null };
  }
  return null;
}
export const sameSlot = (a: Slot | null, b: Slot | null) => a?.group === b?.group && a?.before === b?.before;

/** Vị trí trong nhóm, đếm từ 1, khi không tính thẻ đang nhấc. */
export function placeIn(groups: Group[], id: string, slot: Slot) {
  const group = groups.find(({ key }) => key === slot.group)!;
  const others = group.tasks.filter((task) => task.id !== id), at = others.findIndex((task) => task.id === slot.before);
  return { group, others, index: at < 0 ? others.length : at };
}

/** Phím mũi tên khi đang nhấc thẻ. `stacked`: các nhóm xếp dọc, nên đi hết nhóm này thì sang nhóm kế; nếu không, chúng là các cột. */
export function stepSlot(groups: Group[], id: string, slot: Slot, key: string, stacked: boolean): Slot {
  const { others, index } = placeIn(groups, id, slot), at = groups.findIndex((group) => group.key === slot.group);
  const to = (group: Group | undefined, place: number): Slot => {
    if (!group) return slot;
    return { group: group.key, before: group.tasks.filter((task) => task.id !== id)[place]?.id ?? null };
  };
  const here = groups[at], last = Number.POSITIVE_INFINITY;
  switch (key) {
    case "ArrowUp": return index > 0 ? to(here, index - 1) : stacked ? to(groups[at - 1], last) : slot;
    case "ArrowDown": return index < others.length ? to(here, index + 1) : stacked ? to(groups[at + 1], 0) : slot;
    case "ArrowLeft": return to(groups[at - 1], stacked ? 0 : index);
    case "ArrowRight": return to(groups[at + 1], stacked ? 0 : index);
    default: return slot;
  }
}

// Người làm ----------------------------------------------------------------------

/** Người làm còn ở trong nhóm. Người đã rời mà phần đã xong thì không giữ task lại. */
export const activeAssignees = (task: HubTaskDTO, members: MemberDTO[]) =>
  task.assignees.filter(({ userId }) => members.some((one) => one.userId === userId && one.status === "active"));
/** Cùng luật với `moves_hub_task`: người đang làm, hoặc ai cũng được khi không còn ai làm. */
export function mayProgress(task: HubTaskDTO, me: string, members: MemberDTO[]): boolean {
  const active = activeAssignees(task, members);
  return !active.length || active.some(({ userId }) => userId === me);
}

// Ngày giờ và Sprint ---------------------------------------------------------------

export const isLate = (task: HubTaskDTO, now: number) => task.status !== "done" && task.dueAt !== null && Date.parse(task.dueAt) < now;

/** Hạn ngắn trên thẻ: "Hôm nay", "27/12". Chỉ ghi năm khi cách hơn nửa năm, vì gần hơn thì không nhầm được. */
export function shortDue(dueAt: string, now: number, timezone: string): string {
  const { date } = localParts(dueAt, timezone), today = localParts(now, timezone).date;
  if (date === today) return "Hôm nay";
  return showDate(date).slice(0, Math.abs(daysBetween(today, date)) < 180 ? 5 : 10);
}
/** Hạn rơi ra ngoài các ngày của Sprint. */
export function outsideSprint(task: HubTaskDTO, sprint: SprintDTO | undefined, timezone: string): boolean {
  if (!sprint || !task.dueAt || task.status === "done") return false;
  const { date } = localParts(task.dueAt, timezone);
  return date < sprint.startOn || date > sprint.endOn;
}

export function spanText({ startOn, endOn }: Pick<SprintDTO, "startOn" | "endOn">, today: string): string {
  const [from, to] = [showDate(startOn), showDate(endOn)], year = today.slice(0, 4);
  if (startOn.slice(0, 4) !== endOn.slice(0, 4)) return `${from} – ${to}`;
  return `${from.slice(0, 5)} – ${endOn.slice(0, 4) === year ? to.slice(0, 5) : to}`;
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** Còn bao lâu tới ngày cuối của Sprint đang chạy. */
export function timeLeft(endOn: string, today: string): { text: string; late: boolean } {
  const days = daysBetween(today, endOn);
  return days > 0 ? { text: `Còn ${days} ngày`, late: false } : days === 0 ? { text: "Ngày cuối", late: false } : { text: `Quá ${-days} ngày`, late: true };
}

/** Số liệu của một Sprint: số đã chốt nếu đã xong, còn không thì đếm từ các task đang ở trong đó. */
export function sprintCounts(sprint: SprintDTO, tasks: HubTaskDTO[]) {
  if (sprint.summary) return sprint.summary;
  const own = tasks.filter(({ sprintId }) => sprintId === sprint.id), done = own.filter(({ status }) => status === "done");
  const points = (list: HubTaskDTO[]) => list.reduce((sum, task) => sum + (task.points ?? 0), 0);
  return { total: own.length, done: done.length, points: points(own), donePoints: points(done) };
}

/** Sprint đang chạy trước, rồi các Sprint sắp tới theo ngày; Sprint đã xong riêng, mới nhất trước. */
export function sprintOrder(sprints: SprintDTO[]) {
  const of = (state: SprintDTO["state"]) => sprints.filter((one) => one.state === state);
  return { open: [...of("active"), ...of("upcoming")], completed: of("completed").reverse() };
}

/** Giá trị ban đầu của Sprint mới: nối tiếp Sprint cuối, dài hai tuần. */
export function nextSprint(sprints: SprintDTO[], today: string) {
  const last = sprints.reduce((max, { endOn }) => (endOn > max ? endOn : max), ""), after = last && addDays(last, 1);
  const startOn = after > today ? after : today;
  return { name: `Sprint ${sprints.length + 1}`, startOn, endOn: addDays(startOn, 13) };
}

export const byStatus = (tasks: HubTaskDTO[]): Group[] =>
  HUB_TASK_STATUSES.map((status) => ({ key: status, name: STATUS_NAMES[status], tasks: tasks.filter((task) => task.status === status) }));
