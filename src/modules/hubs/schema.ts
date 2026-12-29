import { z } from "zod";
import { SUBJECT_COLORS } from "@/modules/academic/schema";
import { HUB_ICONS } from "./domain";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.
// Các giới hạn trùng CHECK và hàm trong 0008_hubs.sql và 0024_hub_docs.sql.

export const INVITE_DAYS = [1, 7, 30] as const;

const name = z
  .string("Nhập tên nhóm.")
  .normalize()
  .trim()
  .min(1, "Nhập tên nhóm.")
  .max(80, "Tên nhóm dài tối đa 80 ký tự.");
/** Rỗng hoặc null nghĩa là không có mô tả. */
const description = z
  .string("Mô tả phải là chữ.")
  .normalize()
  .trim()
  .max(2000, "Mô tả dài tối đa 2000 ký tự.")
  .transform((text) => text || null)
  .nullable()
  .optional();
const color = z.enum(SUBJECT_COLORS, "Chọn một màu trong bảng màu.");

/** null là bỏ biểu tượng. */
const icon = z.enum(HUB_ICONS.map(([key]) => key), "Chọn một biểu tượng trong danh sách.").nullable().optional();

export const newHubInput = z.strictObject({ name, description, color, icon });
/** Trường không gửi thì giữ nguyên. */
export const hubPatch = z
  .strictObject({ name: name.optional(), description, color: color.optional(), icon })
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Không có thay đổi nào để lưu.");

export const newInviteInput = z.strictObject({
  days: z.literal(INVITE_DAYS, "Chọn hạn 1, 7 hoặc 30 ngày.").default(7),
});
/** Sai dạng không phải lỗi 422: mọi mã không dùng được đều nhận cùng một câu trả lời. */
export const codeInput = z.strictObject({ code: z.string("Nhập mã mời.").max(200, "Mã mời quá dài.") });

const voteChoice = z.enum(["yes", "no"], "Chọn đồng ý hoặc không đồng ý.");
export const newVoteInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["remove_member", "readmit_member"]), targetUserId: z.guid("Chọn một người.") }),
  z.strictObject({ action: z.enum(["delete_hub", "restore_hub"]) }),
], "Việc này không biểu quyết được.");
export const ballotInput = z.strictObject({ choice: voteChoice });

export const activityQuery = z.strictObject({
  cursor: z.coerce.number("Vị trí trang không hợp lệ.").int("Vị trí trang không hợp lệ.").positive("Vị trí trang không hợp lệ.").optional(),
});

export type NewHubInput = z.output<typeof newHubInput>;
export type HubPatch = z.output<typeof hubPatch>;
export type NewVoteInput = z.output<typeof newVoteInput>;
export type VoteChoice = z.output<typeof voteChoice>;
export type InviteDays = (typeof INVITE_DAYS)[number];
