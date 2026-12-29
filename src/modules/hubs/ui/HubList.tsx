"use client";

import { CircleAlert, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { messageOf } from "@/shared/http/problems";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import type { DeletedHubDTO } from "../domain";
import { useHubs } from "../queries";
import { CodeDialog } from "./CodeDialog";
import { HubCard } from "./HubCard";
import { HubIcon } from "./HubIcon";
import { HubSheet } from "./HubSheet";
import { RestoreHub } from "./RestoreHub";
import { useClock } from "./useClock";

/** /hubs: the hubs of this person, and the deleted ones that can still come back. */
export function HubList() {
  const hubs = useHubs(), router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(false), [entering, setEntering] = useState(false);
  const { items, deleted } = hubs.data ?? {};
  return (
    <>
      <PageHeader title="Nhóm" actions={<>
        <Button data-guide-id="hub-code" onClick={() => setEntering(true)}>Nhập mã mời</Button>
        <Button data-guide-id="hub-create" variant="primary" disabled={!items} onClick={() => setCreating(true)}><Plus aria-hidden />Tạo nhóm</Button>
      </>} />
      <ScrollPanel ref={panel} below="actions" label="Danh sách nhóm">
        {!items ? (hubs.error ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được danh sách nhóm" description={messageOf(hubs.error)} action={<Button onClick={() => void hubs.refetch()}>Thử lại</Button>} />
        ) : (
          <div role="status" aria-busy="true" aria-label="Đang tải nhóm" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[76px] rounded-2xl" />)}</div>
        )) : (
          <div className="grid gap-7">
            {items.length ? (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((hub) => <li key={hub.id}><HubCard hub={hub} /></li>)}</ul>
            ) : (
              <EmptyState icon={<Users />} title="Bạn chưa ở trong nhóm nào" description="Tạo nhóm rồi gửi mã cho bạn học, hoặc nhập mã mà nhóm đã gửi cho bạn."
                action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setEntering(true)}>Nhập mã mời</Button><Button variant="primary" onClick={() => setCreating(true)}>Tạo nhóm đầu tiên</Button></div>} />
            )}
            {!!deleted?.length && (
              <section aria-labelledby="deleted-hubs">
                <h2 id="deleted-hubs" className="text-base font-bold">Trong thùng rác</h2>
                <ul className="mt-2 grid gap-3">{deleted.map((hub) => <Deleted key={hub.id} hub={hub} returnFocus={panel} />)}</ul>
              </section>
            )}
          </div>
        )}
      </ScrollPanel>
      {items && <HubSheet open={creating} onOpenChange={setCreating} hub={null} used={items.map(({ color }) => color)} onSaved={(hub) => {
        router.push(`/hubs/${hub.id}`);
        toast({ title: `Đã tạo nhóm “${hub.name}”`, description: "Bấm Mời để lấy mã hoặc link gửi cho mọi người.", tone: "success" });
      }} />}
      <CodeDialog open={entering} onOpenChange={setEntering} />
    </>
  );
}

function Deleted({ hub, returnFocus }: { hub: DeletedHubDTO; returnFocus: React.RefObject<HTMLElement | null> }) {
  const { when } = useClock();
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-2xl bg-(--flat-chip) p-3">
      <HubIcon hub={hub} />
      <div className="min-w-[180px] flex-1">
        <p className="text-[0.9375rem] font-semibold wrap-anywhere">{hub.name}</p>
        <p className="text-[0.8125rem] text-(--text-2)">
          {hub.reason === "vote" ? "Bị xóa bằng biểu quyết, nên cần biểu quyết để khôi phục." : "Vào thùng rác khi bạn, người cuối cùng, rời đi."} Bị xóa hẳn lúc {when(hub.purgeAfter)}.
        </p>
      </div>
      {hub.reason === "vote" ? <ButtonLink href={`/hubs/${hub.id}?tab=votes`}>Xem biểu quyết</ButtonLink> : <RestoreHub hub={hub} returnFocus={returnFocus} />}
    </li>
  );
}
