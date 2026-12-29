import { showMinutes } from "@/modules/calendar/plan";

/** Các mốc để chọn, cùng giá trị đang có nếu nó nằm ngoài các mốc. */
export const minuteChoices = (marks: number[], current: number) => [...new Set([...marks, current])].sort((a, b) => a - b).map((one) => ({ value: String(one), label: showMinutes(one) }));
export const choices = (marks: number[], current: number, text: (one: number) => string) => [...new Set([...marks, current])].sort((a, b) => a - b).map((one) => ({ value: String(one), label: text(one) }));
