"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/shared/ui/Toast";
import type { HubDTO, VoteDTO } from "../domain";
import { isOpen } from "../votes";
import { ConfirmCommand } from "./ConfirmCommand";
import { useClock } from "./useClock";

/** Says what leaving costs, votes included, before the button. `votes` is undefined until they are loaded. */
export function LeaveHub({ open, onOpenChange, hub, votes, onLeft }: { open: boolean; onOpenChange: (open: boolean) => void; hub: HubDTO; votes: VoteDTO[] | undefined; onLeft: () => void }) {
  const router = useRouter(), last = hub.memberCount === 1, { now } = useClock();
  const running = (votes ?? []).filter((vote) => isOpen(vote, now));
  return (
    <ConfirmCommand open={open} onOpenChange={onOpenChange} danger title={`Rời nhóm “${hub.name}”?`} action={last ? "Rời và xóa nhóm" : "Rời nhóm"}
      description={last
        ? "Bạn là người cuối cùng, nên rời đi thì nhóm vào thùng rác và bị xóa hẳn sau 30 ngày. Trong 30 ngày đó, chỉ bạn khôi phục được, ở trang Nhóm."
        : "Bạn sẽ không xem được nhóm này nữa, ngay từ lúc rời. Muốn vào lại thì cần một mã mời còn hạn."}
      request={{ method: "POST", path: `/hubs/${hub.id}/leave` }}
      onDone={() => {
        onLeft();
        router.push("/hubs");
        toast({ title: `Bạn đã rời nhóm “${hub.name}”`, description: last ? "Nhóm đang ở trong thùng rác." : undefined, tone: "success" });
      }}>
      {!last && !votes && <p className="text-sm">Chưa xem được các biểu quyết đang mở. Nếu có, phiếu của bạn trong đó sẽ không còn được tính.</p>}
      {!last && running.length > 0 && (
        <ul className="grid list-disc gap-1.5 pl-5 text-sm">
          {running.some(({ cannotVote }) => cannotVote === null) && <li>Phiếu của bạn trong các biểu quyết đang mở không còn được tính, nên kết quả có thể ngã ngũ ngay.</li>}
          {running.some(({ action, cannotVote }) => action === "remove_member" && cannotVote === "target") && <li>Biểu quyết đưa bạn ra vẫn tiếp tục. Nếu thông qua, mã mời cũng không dùng được với bạn nữa.</li>}
        </ul>
      )}
    </ConfirmCommand>
  );
}
