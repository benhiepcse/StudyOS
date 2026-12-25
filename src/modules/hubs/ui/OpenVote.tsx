"use client";

import { useRouter } from "next/navigation";
import type { RefObject } from "react";
import { toast } from "@/shared/ui/Toast";
import type { VoteAction, VoteDTO } from "../domain";
import { voteTitle } from "../text";
import { effectText, majority } from "../votes";
import { ConfirmCommand } from "./ConfirmCommand";

export interface OpenVoteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hubId: string;
  action: VoteAction;
  target?: { id: string; name: string };
  /** How many people may vote, if the page knows. */
  voters?: number;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** Says what the vote would do and what it takes, and then opens it. */
export function OpenVote({ open, onOpenChange, hubId, action, target, voters, returnFocus }: OpenVoteProps) {
  const router = useRouter(), title = voteTitle(action, target?.name ?? null);
  const alone = voters === 1;
  return (
    <ConfirmCommand<VoteDTO> open={open} onOpenChange={onOpenChange} returnFocus={returnFocus} danger={action === "remove_member" || action === "delete_hub"}
      title={`${title}?`} action="Mở biểu quyết" description={effectText(action, target?.name ?? null)}
      request={{ method: "POST", path: `/hubs/${hubId}/votes`, body: target ? { action, targetUserId: target.id } : { action } }}
      onDone={(vote) => {
        toast(vote.state === "passed" ? { title: `Đã thông qua: ${title}`, tone: "success" } : { title: "Đã mở biểu quyết", description: `Đã có phiếu đồng ý của bạn. Cần ${vote.needed} phiếu.`, tone: "success" });
        router.push(`/hubs/${hubId}?tab=votes`);
      }}>
      <ul className="grid list-disc gap-1.5 pl-5 text-sm">
        {alone ? <li>Bạn là người duy nhất trong nhóm, nên việc này có hiệu lực ngay.</li> : (
          <>
            <li>{voters === undefined ? "Cần quá nửa số người là thành viên lúc nhóm bị xóa đồng ý" : `Cần ${majority(voters)} trong ${voters} người có quyền bỏ phiếu đồng ý`}, trong 72 giờ.{voters === undefined && " Nếu nhóm bị xóa hẳn trước đó thì biểu quyết cũng kết thúc. Nếu lúc đó chỉ có bạn trong nhóm thì có hiệu lực ngay."}</li>
            <li>Bạn được tính là đồng ý. Ai mở và ai bỏ phiếu gì, cả nhóm đều thấy.</li>
            {action === "remove_member" && <li>{target?.name} thấy biểu quyết này nhưng không được bỏ phiếu. Nếu {target?.name} tự rời nhóm, biểu quyết vẫn tiếp tục.</li>}
            <li>Không đủ phiếu thì giữ nguyên, và 24 giờ sau mới đề nghị lại được. Bạn có thể rút lại trước khi kết thúc.</li>
          </>
        )}
      </ul>
    </ConfirmCommand>
  );
}
