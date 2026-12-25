"use client";

import { useRouter } from "next/navigation";
import { useState, type RefObject } from "react";
import { Button } from "@/shared/ui/Button";
import { toast } from "@/shared/ui/Toast";
import type { DeletedHubDTO, HubDTO } from "../domain";
import { ConfirmCommand } from "./ConfirmCommand";

/** For the last person who left: brings the hub back without a vote. */
export function RestoreHub({ hub, returnFocus }: { hub: DeletedHubDTO; returnFocus?: RefObject<HTMLElement | null> }) {
  const [asking, setAsking] = useState(false), router = useRouter();
  return (
    <>
      <Button onClick={() => setAsking(true)}>Khôi phục</Button>
      <ConfirmCommand<HubDTO> open={asking} onOpenChange={setAsking} returnFocus={returnFocus} title={`Khôi phục nhóm “${hub.name}”?`} action="Khôi phục"
        description="Bạn sẽ là thành viên duy nhất. Mã mời cũ không dùng lại được, nên hãy tạo mã mới để mời mọi người."
        request={{ method: "POST", path: `/hubs/${hub.id}/restore` }}
        onDone={() => {
          router.push(`/hubs/${hub.id}`);
          toast({ title: `Đã khôi phục nhóm “${hub.name}”`, tone: "success" });
        }} />
    </>
  );
}
