import { minutesText } from "@/shared/time/local";
import { COLORS } from "@/modules/academic/colors";
import { dayLabel, localParts, showDate } from "@/shared/time/local";
import { type ActivityDTO, HUB_ICONS } from "./domain";

// Câu chữ của màn hình Hub. Không có React, để test được bằng Vitest.

/** "14:30 hôm nay", "09:00 T6, 25/12". */
export function whenText(instant: string, timezone: string, now: number): string {
  const { date, time } = localParts(instant, timezone);
  return `${time} ${dayLabel(date, localParts(now, timezone).date).replace(/^(Hôm|Ngày)/, (word) => word.toLowerCase())}`;
}

/** "5 phút trước"; từ một tuần thì là ngày giờ. Giờ của máy có thể chậm hơn server, nên không bao giờ nói về tương lai. */
export function agoText(instant: string, timezone: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(instant)) / 60_000);
  if (minutes < 1) return "Vừa nãy";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  if (minutes < 7 * 1440) return `${Math.floor(minutes / 1440)} ngày trước`;
  return whenText(instant, timezone, now);
}

/** Tối đa hai đơn vị, làm tròn xuống: không bao giờ hứa nhiều hơn thời gian thật sự còn lại. */
export function timeLeft(until: string, now: number): string {
  const minutes = Math.floor((Date.parse(until) - now) / 60_000);
  if (minutes < 1) return "chưa đầy 1 phút";
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
  if (days) return hours ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  return minutesText(minutes);
}

/** Tên của việc được biểu quyết. `person` null khi tài khoản đó không còn. */
export function voteTitle(action: unknown, person: string | null): string {
  const name = person ?? "một thành viên";
  if (action === "remove_member") return `Đưa ${name} ra khỏi nhóm`;
  if (action === "readmit_member") return `Nhận ${name} trở lại nhóm`;
  if (action === "delete_hub") return "Xóa nhóm";
  if (action === "restore_hub") return "Khôi phục nhóm";
  return "Một việc của nhóm";
}

/** Vì sao một biểu quyết dừng mà không theo số phiếu. */
export function cancelText(reason: unknown, person: string | null): string {
  if (reason === "withdrawn") return "Người mở đã rút biểu quyết.";
  if (reason === "hub_deleted") return "Dừng lại vì nhóm bị xóa.";
  if (reason === "too_few_voters") return "Dừng lại vì không còn đủ người có quyền bỏ phiếu.";
  if (reason === "hub_full") return "Đủ phiếu đồng ý, nhưng nhóm đã có 50 người nên chưa nhận lại được.";
  if (reason === "target_hub_limit") return `Đủ phiếu đồng ý, nhưng ${person ?? "người này"} đã ở trong 50 nhóm nên chưa nhận lại được.`;
  return "Biểu quyết đã dừng.";
}

const FIELDS: Record<string, string> = {
  name: "Tên", description: "Mô tả", color: "Màu", title: "Tên", priority: "Ưu tiên", dueAt: "Hạn", estimatedMin: "Ước lượng", points: "Điểm",
  blockedReason: "Bị chặn", status: "Trạng thái", sprint: "Sprint", part: "Phần của mình", primary: "Người chính",
  goal: "Mục tiêu", startOn: "Bắt đầu", endOn: "Kết thúc", icon: "Biểu tượng", dueOn: "Ngày", done: "Trạng thái",
  plannedStartAt: "Dự kiến bắt đầu", plannedEndAt: "Dự kiến kết thúc", startAt: "Bắt đầu", endAt: "Kết thúc", location: "Địa điểm", link: "Link",
};
const VALUES: Record<string, Record<string, string>> = {
  priority: { low: "Thấp", medium: "Vừa", high: "Cao" },
  status: { todo: "Cần làm", in_progress: "Đang làm", review: "Chờ xem lại", done: "Xong" },
  part: { true: "Đã xong", false: "Chưa xong" },
  done: { true: "Đã xong", false: "Chưa xong" },
  link: { true: "Có", false: "Không có" },
  color: Object.fromEntries(COLORS),
  icon: Object.fromEntries(HUB_ICONS),
};
const CHOICES: Record<string, string> = { yes: "Đồng ý", no: "Không đồng ý" };

export interface Change { label: string; from: string; to: string }
export interface ActivityText { text: string; changes: Change[] }

/** Một dòng nhật ký thành câu. `diff` đến từ database và có thể có dạng mà bản này chưa biết, nên không tin vào kiểu nào. */
export function activityText({ actor, action, resourceType, resourceName, diff }: Pick<ActivityDTO, "actor" | "action" | "resourceName" | "diff"> & Partial<Pick<ActivityDTO, "resourceType">>, me: string, timezone = "Asia/Ho_Chi_Minh"): ActivityText {
  const who = !actor ? "Thành viên đã rời" : actor.id === me ? "Bạn" : actor.name;
  const person = resourceName ?? "Một thành viên";
  const say = (text: string, changes: Change[] = []) => ({ text, changes });
  const label = typeof diff.label === "string" ? ` “${diff.label}”` : "";
  const task = `task${label}`, sprint = `Sprint${label}`, place = resourceType === "hub" ? "nhóm" : task;
  const changed = () => workChanges(diff, timezone);
  const item = typeof diff.item === "string" ? ` “${diff.item}”` : "", milestone = `mốc${label}`;
  const names = (value: unknown, lead: string) => (Array.isArray(value) && value.length ? ` ${lead} ${value.join(", ")}.` : "");
  const vote = `“${voteTitle(diff.action, resourceName)}”`;
  switch (action) {
    case "hub_created": return say(`${who} đã tạo nhóm.`);
    case "hub_edited": return say(`${who} đã sửa thông tin nhóm.`, Object.entries(diff).map(([field, value]) => ({
      label: FIELDS[field] ?? field, ...bothSides(value, (text) => VALUES[field]?.[text] ?? quoted(text)),
    })));
    case "hub_deleted": return say(diff.reason === "vote" ? "Nhóm đã bị xóa theo kết quả biểu quyết." : "Nhóm đã vào thùng rác vì người cuối cùng rời đi.");
    // Với kết quả biểu quyết, `actor` chỉ là người bỏ phiếu cuối, nên không nêu tên như thể họ quyết định.
    case "hub_restored": return say("Nhóm đã được khôi phục.");
    case "member_joined": return say(`${who} đã vào nhóm.`);
    case "member_left": return say(`${who} đã rời nhóm.`);
    case "member_removed": return say(`${person} đã bị đưa ra khỏi nhóm theo kết quả biểu quyết.`);
    case "member_readmitted": return say(`${person} đã được nhận trở lại theo kết quả biểu quyết.`);
    case "invite_created": return say(typeof diff.days === "number" ? `${who} đã tạo một lời mời có hạn ${diff.days} ngày.` : `${who} đã tạo một lời mời.`);
    case "invite_revoked": return say(`${who} đã thu hồi một lời mời.`);
    case "vote_opened": return say(`${who} đã mở biểu quyết ${vote}.`);
    case "ballot_cast": {
      const choice = bothSides(diff.choice, (text) => CHOICES[text] ?? text, "Chưa bỏ phiếu");
      return choice.from === "Chưa bỏ phiếu" ? say(`${who} đã bỏ phiếu ${choice.to} cho ${vote}.`) : say(`${who} đã đổi phiếu cho ${vote}.`, [{ label: "Phiếu", ...choice }]);
    }
    case "vote_closed":
      if (diff.state === "passed") return say(`Biểu quyết ${vote} đã thông qua.`);
      if (diff.state === "rejected") return say(`Biểu quyết ${vote} không thông qua.`);
      if (diff.state === "expired") return say(`Biểu quyết ${vote} hết giờ mà chưa đủ phiếu, nên giữ nguyên.`);
      return say(`Biểu quyết ${vote} đã dừng. ${cancelText(diff.reason, resourceName)}`);
    case "task_created": return say(`${who} đã tạo ${task}.`);
    case "task_edited": return say(`${who} đã sửa ${task}.`, changed());
    case "task_moved": return say(`${who} đã chuyển ${task}.`, changed());
    case "task_deleted": return say(`${who} đã bỏ ${task} vào thùng rác.`);
    case "task_restored": return say(`${who} đã khôi phục ${task}.`);
    case "task_assigned": return say(`${who} đã đổi người làm ${task}.${names(diff.added, "Giao cho")}${names(diff.removed, "Bỏ")}`, changed());
    // Người rời là `person`; `actor` có khi chỉ là người bỏ phiếu cuối.
    case "tasks_unassigned": {
      const lost = Array.isArray(diff.tasks) ? diff.tasks.map((title) => quoted(String(title))) : [];
      const more = typeof diff.count === "number" ? diff.count - lost.length : 0;
      return say(`${person} không còn làm ${lost.length ? lost.join(", ") : "một số task"}${more > 0 ? ` và ${more} task khác` : ""}. Cần giao lại.`);
    }
    case "task_labeled": return say(`${who} đã đổi nhãn của ${task}.${names(diff.added, "Thêm")}${names(diff.removed, "Bỏ")}`);
    case "comment_added": return say(`${who} đã bình luận về ${task}.`);
    case "comment_edited": return say(`${who} đã sửa một bình luận về ${task}.`);
    case "comment_deleted": return say(`${who} đã xóa một bình luận về ${task}.`);
    case "link_added": return say(`${who} đã thêm link${item} vào ${place}.`);
    case "link_removed": return say(`${who} đã bỏ link${item} khỏi ${place}.`);
    case "file_added": return say(`${who} đã thêm file${item} vào ${place}.`);
    case "file_removed": return say(`${who} đã xóa file${item} khỏi ${place}.`);
    case "item_added": return say(`${who} đã thêm việc nhỏ${item} vào ${task}.`);
    case "item_edited": return say(`${who} đã sửa việc nhỏ${item} của ${task}.`, changed());
    case "item_removed": return say(`${who} đã xóa việc nhỏ${item} khỏi ${task}.`);
    case "dependency_added": return say(`${who} đã đặt ${task} chờ${item}.`);
    case "dependency_removed": return say(`${who} đã bỏ việc ${task} phải chờ${item}.`);
    case "label_created": return say(`${who} đã tạo nhãn${label}.`);
    case "label_edited": return say(`${who} đã sửa nhãn${label}.`, changed());
    case "label_deleted": return say(`${who} đã xóa nhãn${label}.`);
    case "milestone_created": return say(`${who} đã tạo ${milestone}.`);
    case "milestone_edited": return say(`${who} đã sửa ${milestone}.`, changed());
    case "milestone_deleted": return say(`${who} đã xóa ${milestone}.`);
    case "meeting_created": return say(`${who} đã thêm lịch họp${label}.`);
    case "meeting_edited": return say(`${who} đã sửa lịch họp${label}.`, changed());
    case "meeting_deleted": return say(`${who} đã xóa lịch họp${label}.`);
    case "avatar_changed": return say(`${who} đã đổi ảnh của nhóm.`);
    case "avatar_removed": return say(`${who} đã bỏ ảnh của nhóm.`);
    case "sprint_created": return say(`${who} đã tạo ${sprint}.`);
    case "sprint_edited": return say(`${who} đã sửa ${sprint}.`, changed());
    case "sprint_started": return say(`${who} đã bắt đầu ${sprint}.`);
    case "sprint_completed": {
      const { total, done, movedTo } = diff;
      if (typeof total !== "number" || typeof done !== "number") return say(`${who} đã kết thúc ${sprint}.`);
      const rest = done < total ? `, việc chưa xong ${typeof movedTo === "string" ? `sang ${quoted(movedTo)}` : "về Backlog"}` : "";
      return say(`${who} đã kết thúc ${sprint}: xong ${done}/${total} task${rest}.`);
    }
    case "sprint_retro": return say(`${who} đã ghi phần nhìn lại ${sprint}.`);
    case "sprint_reopened": return say(`${who} đã mở lại ${sprint}.`);
    case "sprint_deleted": return say(`${who} đã xóa ${sprint}.`);
    // Đợt sau thêm việc mới, và trang đang mở có thể cũ hơn server.
    default: return say(actor ? `${who} đã thực hiện một thay đổi trong nhóm.` : "Có một thay đổi trong nhóm.");
  }
}

/** Các trường `{from, to}` của một dòng về task, Sprint, mốc hay lịch họp. */
function workChanges(diff: Record<string, unknown>, timezone: string): Change[] {
  const show = (field: string) => (text: string) => {
    if (VALUES[field]) return VALUES[field][text] ?? text;
    if (["startOn", "endOn", "dueOn"].includes(field)) return showDate(text);
    if (["dueAt", "plannedStartAt", "plannedEndAt", "startAt", "endAt"].includes(field) && !Number.isNaN(Date.parse(text))) {
      const { date, time } = localParts(text, timezone);
      return `${time} ${showDate(date)}`;
    }
    if (field === "estimatedMin") return `${text} phút`;
    return field === "points" || field === "primary" ? text : quoted(text);
  };
  return Object.entries(diff).filter(([field, value]) => FIELDS[field] && value && typeof value === "object").map(([field, value]) => ({
    label: FIELDS[field], ...bothSides(value, show(field), field === "sprint" ? "Backlog" : undefined),
    // Nhật ký chỉ biết có link hay không. Trước và sau đều có thì là đã đổi sang địa chỉ khác.
    ...(field === "link" && (value as { from?: unknown }).from === true && (value as { to?: unknown }).to === true && { from: "Địa chỉ cũ", to: "Địa chỉ mới" }),
  }));
}

const quoted = (text: string) => `“${text}”`;
function bothSides(value: unknown, show: (text: string) => string, none = "(trống)"): Omit<Change, "label"> {
  const { from, to } = (value && typeof value === "object" ? value : {}) as { from?: unknown; to?: unknown };
  const side = (x: unknown) => (x === null || x === undefined || x === "" ? none : show(String(x)));
  return { from: side(from), to: side(to) };
}
