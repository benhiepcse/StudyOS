import { daysBetween } from "@/shared/time/local";

/** Sprint còn bao lâu. Ngày kết thúc vẫn là một ngày làm. */
export function sprintLeft(endOn: string, today: string): { text: string; late: boolean } {
  const days = daysBetween(today, endOn);
  if (days < 0) return { text: `Quá ${-days} ngày`, late: true };
  return { text: days ? `Còn ${days} ngày` : "Ngày cuối", late: false };
}

/** Phần được nhận của một người trong nhóm. */
export const loadText = (done: number, assigned: number) => (assigned ? `${done}/${assigned} task` : "Chưa nhận task");
