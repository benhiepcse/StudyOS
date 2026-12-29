import { dayLabel, localParts } from "@/shared/time/local";
import type { NotificationDTO } from "./service";

const ABOUT: Record<string, string> = {
  remove_member: "đưa một người ra khỏi", readmit_member: "nhận lại một người vào", delete_hub: "xóa", restore_hub: "khôi phục",
};
const RESULT: Record<string, string> = {
  passed: "đã thông qua", rejected: "không thông qua", expired: "đã hết hạn mà chưa đủ phiếu", cancelled: "đã bị hủy",
};

/** " lúc 23:59, ngày mai", tính theo lúc xem, nên lời nhắc đọc muộn vẫn đúng. Rỗng khi thông báo không còn giờ. */
function moment(dueAt: unknown, { timezone, now }: { timezone: string; now: number }): string {
  if (typeof dueAt !== "string") return "";
  const { date, time } = localParts(dueAt, timezone);
  return ` lúc ${time}, ${dayLabel(date, localParts(now, timezone).date).replace(/^[HN]/, (first) => first.toLowerCase())}`;
}

/**
 * Nội dung và nơi để mở. `href` null khi không còn gì để xem: người nhận không còn trong nhóm, hoặc nhóm đã bị xóa.
 * `viewer`: múi giờ hồ sơ và giờ hiện tại, cho giờ trong lời nhắc.
 */
export function notificationText(
  { kind, hubId, data }: Pick<NotificationDTO, "kind" | "hubId" | "data">, viewer: { timezone: string; now: number },
): { text: string; href: string | null } {
  const hub = `“${data.hubName}”`, person = typeof data.personName === "string" ? data.personName : null;
  const to = (tab: string) => (hubId ? `/hubs/${hubId}?tab=${tab}` : null);
  const task = typeof data.title === "string" ? `“${data.title}”` : "một task";
  const meeting = typeof data.title === "string" ? ` “${data.title}”` : "";
  const at = moment(data.dueAt, viewer);
  const action = String(data.action);
  const about = person && action === "remove_member" ? `đưa ${person} ra khỏi`
    : person && action === "readmit_member" ? `nhận lại ${person} vào` : ABOUT[action];
  switch (kind) {
    case "member_joined": return { text: `${person ?? "Một người"} đã vào nhóm ${hub}.`, href: to("members") };
    case "vote_opened":
      return { text: about ? `Biểu quyết mới: ${about} nhóm ${hub}.` : `Nhóm ${hub} có biểu quyết mới.`, href: to("votes") };
    case "vote_closed":
      return {
        text: about ? `Biểu quyết ${about} nhóm ${hub} ${RESULT[String(data.state)] ?? "đã kết thúc"}.` : `Một biểu quyết của nhóm ${hub} đã kết thúc.`,
        href: to("votes"),
      };
    case "member_removed": return { text: `Nhóm ${hub} đã biểu quyết đưa bạn ra.`, href: null };
    case "member_readmitted": return { text: `Nhóm ${hub} đã biểu quyết nhận lại bạn.`, href: to("members") };
    case "hub_deleted": return { text: `Nhóm ${hub} đã bị xóa.`, href: "/hubs" };
    case "hub_restored": return { text: `Nhóm ${hub} đã được khôi phục.`, href: to("members") };
    case "task_assigned": return { text: `${person ?? "Một thành viên"} đã giao cho bạn ${task} trong nhóm ${hub}.`, href: to("board") };
    case "task_due_changed": return { text: `${person ?? "Một thành viên"} đã đổi hạn của ${task} trong nhóm ${hub}.`, href: to("board") };
    case "task_commented": return { text: `${person ?? "Một thành viên"} đã bình luận về ${task} trong nhóm ${hub}.`, href: to("board") };
    case "meeting_created": return { text: `${person ?? "Một thành viên"} đã thêm lịch họp${meeting} trong nhóm ${hub}.`, href: to("calendar") };
    case "meeting_edited": return { text: `${person ?? "Một thành viên"} đã sửa lịch họp${meeting} trong nhóm ${hub}.`, href: to("calendar") };
    case "meeting_deleted": return { text: `${person ?? "Một thành viên"} đã xóa lịch họp${meeting} trong nhóm ${hub}.`, href: to("calendar") };
    case "task_due_soon":
      return data.hubName
        ? { text: `Sắp tới hạn: ${task} trong nhóm ${hub}${at && `, hạn${at}`}.`, href: hubId && `/hubs/${hubId}?tab=board&task=${data.taskId}` }
        : { text: `Sắp tới hạn: ${task}${at && `, hạn${at}`}.`, href: "/tasks" };
    case "exam_soon": return { text: `Sắp thi${meeting}${at}.`, href: "/exams" };
    case "meeting_soon": return { text: `Sắp họp${meeting}${at} trong nhóm ${hub}.`, href: to("calendar") };
    case "session_soon":
      return { text: `Sắp tới giờ học${meeting}${at}${data.hubName ? ` trong nhóm ${hub}` : ""}.`, href: data.hubName && !hubId ? null : "/today" };
    case "day_end": {
      const day = String(data.day), label = dayLabel(day, localParts(viewer.now, viewer.timezone).date);
      return { text: `${/^[HN]/.test(label) ? label : `Ngày ${label}`} còn ${data.count} việc đến hạn chưa xong. Mở để xếp lại việc trễ.`, href: "/today?plan=overdue" };
    }
    default: return { text: `Nhóm ${hub} có thay đổi.`, href: to("activity") }; // loại mới, mà trang này còn là bản cũ
  }
}
