import { type Band, type BandsDTO, type GradePart, gradeOf, predict, type Prediction, type SubjectGradesDTO } from "./domain";

// Hàm thuần của bảng điểm và bảng mức điểm. Các ô giữ chữ như người dùng gõ.

type Problems = Record<string, string | undefined>;
export interface PartValues { id?: string; name: string; weight: string; score: string }
export interface GradeValues { mode: "parts" | "final"; parts: PartValues[]; finalScore: string }

/** "8,5", "8.5" và "8," đang gõ dở. Null khi không phải số, hoặc có hơn hai chữ số lẻ. */
export function decimal(text: string): number | null {
  const match = /^\d{1,3}(?:[.,]\d{0,2})?$/.exec(text.trim());
  return match && Number(match[0].replace(",", "."));
}
export const showNumber = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");
const typed = (value: number | null) => (value === null ? "" : showNumber(value));

export const EMPTY_PART: PartValues = { name: "", weight: "", score: "" };
/** Cách chia hay gặp, để bắt đầu nhanh. */
export const SAMPLE: PartValues[] = [["Điểm trong lớp", "10"], ["Giữa kỳ", "40"], ["Cuối kỳ", "50"]].map(([name, weight]) => ({ name: name!, weight: weight!, score: "" }));

/** Môn đã học xong mà chưa có điểm thì mở sẵn ô điểm tổng kết. */
export const readGrades = (grades: SubjectGradesDTO | null, finished: boolean): GradeValues => ({
  mode: grades && grades.finalScore === null && (grades.parts.length || !finished) ? "parts" : "final",
  parts: grades?.parts.map(({ id, name, weight, score }) => ({ id, name, weight: typed(weight), score: typed(score) })) ?? [],
  finalScore: typed(grades?.finalScore ?? null),
});

/** Phần trăm có thể gõ kèm dấu %. */
const weightOf = (text: string) => decimal(text.replace("%", ""));
/** Lỗi thấy được ngay khi gõ; ô trống thì chưa phải là lỗi. */
export const scoreProblem = (text: string) => {
  const score = decimal(text);
  return !text.trim() || (score !== null && score <= 10) ? undefined : "Nhập số từ 0 đến 10, ví dụ 8,5.";
};
export const weightProblem = (text: string) => {
  const weight = weightOf(text);
  return !text.trim() || (weight !== null && weight > 0 && weight <= 100) ? undefined : "Nhập số từ 0,01 đến 100.";
};

export function gradeProblems({ mode, parts, finalScore }: GradeValues): Problems {
  if (mode === "final") return { finalScore: scoreProblem(finalScore) };
  return Object.fromEntries(parts.flatMap(({ name, weight, score }, i) => [
    [`parts.${i}.name`, name.trim() ? undefined : "Nhập tên phần."],
    [`parts.${i}.weight`, weight.trim() ? weightProblem(weight) : "Nhập phần trăm."],
    [`parts.${i}.score`, scoreProblem(score)],
  ]));
}

const scoreOf = (text: string) => (text.trim() ? decimal(text) : null);
/** `known`: các phần còn ở máy chủ. Phần đã bị xóa ở máy khác mà người dùng muốn giữ thì được thêm lại như phần mới. */
export const gradeInput = ({ mode, parts, finalScore }: GradeValues, known: { id: string }[]) => mode === "final"
  ? { mode, finalScore: scoreOf(finalScore) }
  : { mode, parts: parts.map(({ id, name, weight, score }) => ({ ...(known.some((part) => part.id === id) && { id }), name, weight: weightOf(weight), score: scoreOf(score) })) };

/** Điểm sẽ mất khi lưu, vì mỗi môn chỉ có một cách nhập. */
export const lostBy = ({ mode }: GradeValues, saved: SubjectGradesDTO): "final" | "parts" | undefined =>
  mode === "final" ? (saved.parts.length ? "parts" : undefined) : saved.finalScore !== null ? "final" : undefined;

/** Kết quả của những gì đang gõ, chưa cần lưu. Null khi chưa có gì để tính, "wrong" khi có ô chưa đúng. */
export function liveResult(values: GradeValues, bands: Band[]): Prediction | null | "wrong" {
  if (values.mode === "final") {
    if (scoreProblem(values.finalScore)) return "wrong";
    const score = scoreOf(values.finalScore);
    return score === null ? null : gradeOf(score, bands);
  }
  if (!values.parts.length) return null;
  const parts = typedParts(values.parts);
  return parts ? predict(parts, bands) : "wrong";
}

/** Các phần đang gõ, thành số. Null khi có ô chưa đúng. */
export const typedParts = (parts: PartValues[]): GradePart[] | null =>
  parts.some(({ weight, score }) => weightProblem(weight) || scoreProblem(score)) ? null
    : parts.map(({ weight, score }) => ({ weight: weightOf(weight) ?? 0, score: scoreOf(score) }));

/** Phần này góp bao nhiêu vào điểm tổng kết, hai chữ số lẻ. Null khi chưa đủ số. */
export function shareOf(part: PartValues): string | null {
  const one = typedParts([part])?.[0];
  return one && one.score !== null && one.weight ? showNumber((one.weight * one.score) / 100) : null;
}

/** Tổng phần trăm đang có, và nói gì về nó. */
export const totalOf = (missing: number) => Math.round((100 - missing) * 100) / 100;
export const totalText = (missing: number) => missing === 0 ? "Đủ 100%" : missing > 0 ? `Còn thiếu ${showNumber(missing)}%` : `Thừa ${showNumber(-missing)}%`;

/** Một dòng về môn, cho danh sách. */
export function brief(result: Prediction | null): string {
  if (!result) return "Chưa có điểm";
  if (result.state === "incomplete") return `Phần trăm: ${totalText(result.missing).toLowerCase()}`;
  if (result.state === "final") return "Đã có đủ điểm";
  const next = [...result.needs].reverse().find(({ need }) => typeof need === "number"), best = result.needs.find(({ need }) => need === "reached");
  if (next) return `Cần trung bình ${showNumber(next.need as number)} để đạt ${next.band}`;
  return best ? `Đã chắc chắn đạt ${best.band}` : "Không còn đạt được mức nào";
}

// Mức điểm --------------------------------------------------------------------------

export interface BandValues { bands: { label: string; min: string }[] }
export const readBands = (record: BandsDTO | null): BandValues => ({ bands: record?.bands.map(({ label, min }) => ({ label, min: typed(min) })) ?? [] });
export const bandProblems = ({ bands }: BandValues): Problems => Object.fromEntries(bands.flatMap(({ label, min }, i) => [
  [`bands.${i}.label`, label.trim() ? undefined : "Nhập tên mức."],
  [`bands.${i}.min`, min.trim() ? scoreProblem(min) : "Nhập mốc điểm."],
]));
export const bandInput = ({ bands }: BandValues) => ({ bands: bands.map(({ label, min }) => ({ label, min: decimal(min) })) });
