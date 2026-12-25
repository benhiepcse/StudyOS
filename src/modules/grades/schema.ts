import { z } from "zod";
import { MAX_BANDS, MAX_PARTS } from "./domain";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

const name = (max: number, message: string) =>
  z.string(message).normalize().trim().min(1, message).max(max, `Tên dài tối đa ${max} ký tự.`);

/** Tối đa hai chữ số lẻ, để database lưu đúng số đã nhận thay vì làm tròn. */
const decimal = (min: number, max: number, message: string) =>
  z.number(message).min(min, message).max(max, message).refine((value) => Math.round(value * 100) / 100 === value, message);
const score = decimal(0, 10, "Điểm phải từ 0 đến 10, tối đa hai chữ số lẻ.");

/** Báo lỗi ở phần tử thứ hai trở đi có cùng `field`. */
const unique = <T>(field: keyof T & string, message: string) => (rows: T[], ctx: z.RefinementCtx) => {
  const seen = new Set<unknown>();
  rows.forEach((row, index) => {
    if (row[field] !== undefined && seen.has(row[field])) ctx.addIssue({ code: "custom", path: [index, field], message });
    seen.add(row[field]);
  });
};

const part = z.strictObject({
  /** Phần đã có thì gửi lại mã của nó; phần mới thì không gửi. */
  id: z.guid("Phần điểm không hợp lệ.").toLowerCase().optional(),
  name: name(80, "Nhập tên phần điểm."),
  weight: decimal(0.01, 100, "Phần trăm phải từ 0,01 đến 100, tối đa hai chữ số lẻ."),
  score: score.nullable(),
});

/**
 * Cả bảng điểm của một môn: phần không có trong `parts` bị bỏ, thứ tự là thứ tự gửi lên.
 * `drop`: khi đổi cách nhập, nói rõ thứ sẽ bị bỏ. Thiếu nó thì server từ chối, không âm thầm xóa điểm.
 */
export const gradesInput = z.discriminatedUnion(
  "mode",
  [
    z.strictObject({
      mode: z.literal("parts"),
      parts: z.array(part, "Nhập các phần điểm.").max(MAX_PARTS, `Mỗi môn có tối đa ${MAX_PARTS} phần.`)
        .superRefine(unique("id", "Phần này bị gửi hai lần.")),
      drop: z.literal("final").optional(),
    }),
    z.strictObject({ mode: z.literal("final"), finalScore: score.nullable(), drop: z.literal("parts").optional() }),
  ],
  "Chọn cách nhập điểm: chia phần hoặc nhập điểm cuối.",
);

export const bandsInput = z.strictObject({
  bands: z
    .array(z.strictObject({ label: name(20, "Nhập tên mức."), min: score }), "Nhập các mức.")
    .min(1, "Cần ít nhất một mức.")
    .max(MAX_BANDS, `Tối đa ${MAX_BANDS} mức.`)
    .superRefine(unique("label", "Tên mức bị trùng."))
    .superRefine(unique("min", "Hai mức không được cùng một mốc điểm.")),
});

export type GradesInput = z.output<typeof gradesInput>;
export type BandsInput = z.output<typeof bandsInput>;
