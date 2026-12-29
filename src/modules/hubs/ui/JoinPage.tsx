"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert, TicketX, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/shared/http/client";
import { isCode, messageOf } from "@/shared/http/problems";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import type { HubDTO, InvitePreviewDTO } from "../domain";
import { CodeDialog } from "./CodeDialog";
import { HubIcon } from "./HubIcon";
import { useHubCommand } from "./useHubCommand";

const ToHubs = () => <ButtonLink href="/hubs">Về trang Nhóm</ButtonLink>;

/** /join/:code: what the hub is, and only then the button that joins it. */
export function JoinPage({ code }: { code: string }) {
  const router = useRouter(), join = useHubCommand();
  const [entering, setEntering] = useState(false);
  // Once inside, the invitation is loaded again and says "already a member" while the page of the hub opens.
  const [joined, setJoined] = useState(false);
  // Not under HUBS: a command loads those again, and this page must not change under the button.
  const preview = useQuery({ queryKey: ["invitation", code], queryFn: () => api<InvitePreviewDTO>("POST", "/hubs/join/preview", { code }) });
  const { data: hub, error } = preview;

  async function enter() {
    const done = await join.run<HubDTO>("POST", "/hubs/join", { code });
    if (!done) return void preview.refetch(); // revoked meanwhile, or removed: then the page says so
    setJoined(true);
    router.replace(`/hubs/${done.data.id}`); // the code does not stay behind the Back button
    toast({ title: `Bạn đã vào nhóm “${done.data.name}”`, tone: "success" });
  }

  return (
    <>
      <PageHeader title="Vào nhóm" />
      <Card className="mx-auto max-w-lg">
        {isCode(error, "INVITE_INVALID") ? (
          <EmptyState icon={<TicketX />} title="Mã mời này không dùng được" description="Mã có thể bị chép thiếu, đã hết hạn, đã bị thu hồi, hoặc nhóm không còn nữa. Hãy xin nhóm một mã mới."
            action={<div className="flex flex-wrap justify-center gap-2"><ToHubs /><Button variant="primary" onClick={() => setEntering(true)}>Nhập mã khác</Button></div>} />
        ) : isCode(error, "HUB_REMOVED") ? (
          <EmptyState icon={<UserX />} title="Bạn chưa vào lại nhóm này được" description="Nhóm đã biểu quyết đưa bạn ra, nên mã mời không dùng được với bạn. Nhờ một thành viên mở biểu quyết nhận bạn trở lại." action={<ToHubs />} />
        ) : !hub ? (error ? (
          <EmptyState icon={<CircleAlert />} title="Chưa xem được lời mời" description={messageOf(error)} action={<Button onClick={() => void preview.refetch()}>Thử lại</Button>} />
        ) : <div role="status" aria-busy="true" aria-label="Đang xem lời mời" className="grid justify-items-center gap-3 py-6"><Skeleton className="size-16 rounded-2xl" /><Skeleton className="h-6 w-1/2" /><Skeleton className="w-1/3" /></div>
        ) : (
          <div className="grid justify-items-center px-2 py-4 text-center">
            <HubIcon hub={hub} className="size-16 rounded-[20px]" />
            <h2 className="mt-3 text-xl font-bold wrap-anywhere">{hub.name}</h2>
            <p className="text-sm text-(--text-2)">{hub.memberCount} thành viên</p>
            {hub.hubId && !joined && !join.busy ? (
              <>
                <p className="mt-4 text-sm">Bạn đã ở trong nhóm này.</p>
                <ButtonLink variant="primary" href={`/hubs/${hub.hubId}`} className="mt-4">Mở nhóm</ButtonLink>
              </>
            ) : (
              <>
                <p className="mt-4 max-w-sm text-sm">Vào nhóm thì mọi thành viên thấy tên bạn, và bạn có quyền như họ. Task, lịch và môn học riêng của bạn vẫn chỉ mình bạn thấy.</p>
                <p role="alert" className="mt-3 text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{join.failure}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <ButtonLink href="/hubs">Để sau</ButtonLink>
                  <Button variant="primary" loading={join.busy || joined} onClick={enter}>Vào nhóm</Button>
                </div>
              </>
            )}
          </div>
        )}
      </Card>
      <CodeDialog open={entering} onOpenChange={setEntering} />
    </>
  );
}
