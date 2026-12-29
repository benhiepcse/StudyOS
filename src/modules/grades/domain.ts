import type { SubjectColor } from "@/modules/academic/schema";

// Chạy ở cả server và trình duyệt, để bảng dự đoán tính lại ngay khi gõ. Không import gì của server.

/** Số phần điểm của một môn, và số mức chữ. */
export const MAX_PARTS = 20, MAX_BANDS = 12;

export type GradePart = { weight: number; score: number | null };
/** Đạt mức này khi điểm từ `min` trở lên. */
export type Band = { label: string; min: number };

export const DEFAULT_BANDS: Band[] = [{ label: "A", min: 8.5 }, { label: "B+", min: 8 }, { label: "B", min: 7 }];

/** `reached`: đã chắc chắn đạt. `impossible`: các phần còn lại đều 10 cũng không đủ. */
export type Need = number | "reached" | "impossible";
export type Prediction =
  /** Tổng phần trăm chưa đúng 100. `missing` âm là đang thừa. */
  | { state: "incomplete"; missing: number }
  /** `band` là null khi dưới mọi mức. */
  | { state: "final"; score: number; band: string | null }
  /** Mỗi mức, cao trước: các phần chưa có điểm cần trung bình bao nhiêu. */
  | { state: "open"; needs: { band: string; need: Need }[] };

export type PartDTO = GradePart & { id: string; name: string };
/** Môn có `parts` thì `finalScore` là null, và ngược lại. `version` là của môn, dùng cho `If-Match`. */
export type SubjectGradesDTO = { subjectId: string; finalScore: number | null; parts: PartDTO[]; version: number };
export type GradeSummaryDTO = {
  subjectId: string;
  semesterId: string;
  name: string;
  color: SubjectColor;
  archivedAt: string | null;
  /** Cách nhập điểm; null là môn chưa có điểm gì. */
  mode: "final" | "parts" | null;
  result: Prediction | null;
  version: number;
};
export type BandsDTO = { bands: Band[]; version: number };

// Điểm và phần trăm có tối đa hai chữ số lẻ. Nhân 100 là thành số nguyên, và mọi phép tính bên dưới chỉ dùng số nguyên
// nhỏ hơn 2^53, nên không có sai số.
const cents = (value: number) => Math.round(value * 100);
const FULL = 100_00;

export const byMinDesc = (bands: Band[]) => [...bands].sort((a, b) => b.min - a.min);

/** `earned` là tổng điểm × trọng số, cả hai đã nhân 100. */
function final(earned: number, bands: Band[]): Prediction {
  const band = byMinDesc(bands).find(({ min }) => earned >= cents(min) * FULL);
  // Cắt xuống 0,01, không làm tròn lên: 8,4999 hiện 8,49 cùng mức B+, chứ không hiện 8,50 mà lại không phải A.
  return { state: "final", score: Math.floor(earned / FULL) / 100, band: band?.label ?? null };
}

/** Điểm cuối nhập thẳng. */
export const gradeOf = (score: number, bands: Band[]): Prediction => final(cents(score) * FULL, bands);

/** Trung bình có trọng số của những phần ĐÃ có điểm, cắt xuống 0,01; `graded` là các phần đó chiếm bao nhiêu phần trăm. */
export function soFar(parts: GradePart[]): { score: number; graded: number } | null {
  let graded = 0, earned = 0;
  for (const { weight, score } of parts) if (score !== null) {
    graded += cents(weight);
    earned += cents(weight) * cents(score);
  }
  return graded ? { score: Math.floor(earned / graded) / 100, graded: graded / 100 } : null;
}

export function predict(parts: GradePart[], bands: Band[]): Prediction {
  let total = 0, open = 0, earned = 0;
  for (const { weight, score } of parts) {
    total += cents(weight);
    if (score === null) open += cents(weight);
    else earned += cents(weight) * cents(score);
  }
  if (total !== FULL) return { state: "incomplete", missing: (FULL - total) / 100 };
  if (!open) return final(earned, bands);
  return {
    state: "open",
    needs: byMinDesc(bands).map(({ label, min }) => {
      const lacking = cents(min) * FULL - earned;
      // Làm tròn LÊN 0,1 để đạt đúng số đó là chắc chắn đủ. Thương của hai số nguyên chia hết thì chính xác, nên 8,5 giữ là 8,5.
      const need = lacking <= 0 ? "reached" : lacking > 10_00 * open ? "impossible" : Math.ceil(lacking / (open * 10)) / 10;
      return { band: label, need };
    }),
  };
}
