import type { VoteAction, VoteDTO } from "./domain";

// Cách trình duyệt đọc một biểu quyết. Luật thật nằm ở 0009_votes.sql; ở đây chỉ để nói trước điều sắp xảy ra.

/** Quá giờ là hết hạn, dù server chưa kịp báo. */
export const isOpen = (vote: VoteDTO, now: number) => vote.state === "open" && Date.parse(vote.closesAt) > now;

/** Số phiếu đồng ý phải có khi `voters` người có quyền: quá nửa. */
export const majority = (voters: number) => Math.floor(voters / 2) + 1;

/** Phiếu còn được tính, chia theo lựa chọn. */
export function countBallots({ ballots }: VoteDTO) {
  const counted = ballots.filter(({ voided }) => !voided);
  return {
    voters: counted.length,
    yes: counted.filter(({ choice }) => choice === "yes"),
    no: counted.filter(({ choice }) => choice === "no"),
    waiting: counted.filter(({ choice }) => choice === null),
    voided: ballots.filter(({ voided }) => voided),
  };
}

/** Người này đồng ý là đủ phiếu, và việc được làm ngay. */
export const yesDecides = (vote: VoteDTO) => vote.myChoice !== "yes" && countBallots(vote).yes.length + 1 >= vote.needed;

/** Biểu quyết đang chờ phiếu của người đang xem. */
export const waitsForMe = (vote: VoteDTO, now: number) => isOpen(vote, now) && vote.cannotVote === null && vote.myChoice === null;

/** Điều sẽ xảy ra khi thông qua. */
export function effectText(action: VoteAction, person: string | null): string {
  const name = person ?? "người này";
  if (action === "remove_member") return `Nếu thông qua, ${name} mất quyền vào nhóm ngay và không vào lại được bằng mã mời. Mọi mã mời đang mở của nhóm cũng bị thu hồi.`;
  if (action === "readmit_member") return `Nếu thông qua, ${name} trở lại nhóm ngay, với quyền như mọi người.`;
  if (action === "delete_hub") return "Nếu thông qua, nhóm đóng lại ngay với tất cả mọi người và vào thùng rác. Sau 30 ngày nhóm bị xóa hẳn; trước lúc đó, nhóm có thể biểu quyết để khôi phục.";
  return "Nếu thông qua, nhóm mở lại ngay cho mọi người là thành viên lúc nhóm bị xóa. Mã mời cũ không dùng lại được.";
}
