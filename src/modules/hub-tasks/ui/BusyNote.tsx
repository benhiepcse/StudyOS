import { CalendarOff } from "lucide-react";
import type { MemberDTO } from "@/modules/hubs/domain";

/** Says who blocked the day of the deadline. A warning only: the deadline can stay. `choosing`: in the form, where it can still be changed. */
export function BusyNote({ who, members, me, choosing }: { who: string[]; members: MemberDTO[]; me: string; choosing?: boolean }) {
  if (!who.length) return null;
  const names = who.map((id) => (id === me ? "Bạn" : members.find(({ userId }) => userId === id)?.name ?? "Một người")).sort((a, b) => Number(b === "Bạn") - Number(a === "Bạn"));
  return (
    <p className="flex gap-2 rounded-2xl bg-(--flat-chip) p-3 text-sm">
      <CalendarOff aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />
      <span className="min-w-0 wrap-anywhere"><b className="font-semibold">{names.join(", ")}</b> bận đúng ngày hạn này. {choosing ? "Bạn vẫn lưu được, hoặc chọn ngày khác." : "Nên đổi hạn, hoặc làm xong sớm hơn."}</span>
    </p>
  );
}
