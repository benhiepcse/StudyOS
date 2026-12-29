"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { Sheet } from "@/shared/ui/Sheet";
import type { HubDTO, InviteDTO } from "../domain";
import { useInvites, useMembers } from "../queries";
import { INVITE_DAYS } from "../schema";
import { timeLeft } from "../text";
import { ConfirmCommand } from "./ConfirmCommand";
import { QueryState } from "./QueryState";
import { useClock } from "./useClock";
import { useHubCommand } from "./useHubCommand";

type Days = `${(typeof INVITE_DAYS)[number]}`;

/** Makes invitations, and shows the ones that still work with their code and link. */
export function InviteSheet({ open, onOpenChange, hub }: { open: boolean; onOpenChange: (open: boolean) => void; hub: HubDTO }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Mời vào nhóm" description="Ai có mã hoặc link đều vào được nhóm và có quyền như bạn. Chỉ gửi cho người bạn muốn mời.">
      <Invites hub={hub} />
    </Sheet>
  );
}

function Invites({ hub }: { hub: HubDTO }) {
  const invites = useInvites(hub.id), create = useHubCommand();
  const [days, setDays] = useState<Days>("7");
  const [said, setSaid] = useState("");
  const list = useRef<HTMLUListElement>(null);
  async function add() {
    setSaid("");
    const make = () => create.run<InviteDTO>("POST", `/hubs/${hub.id}/invites`, { days: Number(days) });
    let done = await make();
    // The answer to an earlier press, that got lost: that invitation has been revoked since, so this is a new one.
    if (done && done.data.code === null) done = await make();
    if (done?.data.code) setSaid("Đã tạo lời mời. Chép mã hoặc link rồi gửi đi.");
  }
  const { now } = useClock();
  // A code is null for somebody who has just lost access; the page is about to say so.
  const usable = invites.data?.filter((invite): invite is InviteDTO & { code: string } => invite.code !== null && Date.parse(invite.expiresAt) > now);
  return (
    <>
      <div className="grid gap-3">
        <div>
          <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Lời mời dùng được trong</p>
          <Segmented<Days> label="Lời mời dùng được trong" value={days} onValueChange={setDays} options={INVITE_DAYS.map((n) => ({ value: `${n}` as Days, label: `${n} ngày` }))} />
        </div>
        <Button variant="primary" loading={create.busy} onClick={add}>Tạo lời mời</Button>
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{create.failure}</p>
        <p role="status" className="text-[0.8125rem] font-medium empty:hidden">{said}</p>
      </div>
      {!usable ? <QueryState what="lời mời" error={invites.error} retry={invites.refetch} /> : (
        <section aria-labelledby="open-invites">
          <h3 id="open-invites" className="text-sm font-bold">Lời mời còn dùng được</h3>
          {usable.length === 0 && <p className="mt-1 text-[0.8125rem] text-(--text-2)">Chưa có lời mời nào.</p>}
          <ul ref={list} className="mt-2 grid gap-3 outline-none">
            {usable.map((invite) => <Invite key={invite.id} hubId={hub.id} invite={invite} list={list} onRevoked={() => setSaid("Đã thu hồi. Mã và link đó không dùng được nữa.")} />)}
          </ul>
        </section>
      )}
    </>
  );
}

function Invite({ hubId, invite, list, onRevoked }: { hubId: string; invite: InviteDTO & { code: string }; list: React.RefObject<HTMLElement | null>; onRevoked: () => void }) {
  const { me, now, when } = useClock(), members = useMembers(hubId).data;
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [byHand, setByHand] = useState<"code" | "link" | null>(null);
  const [revoking, setRevoking] = useState(false);
  const texts = { code: invite.code, link: `${location.origin}/join/${invite.code}` };
  async function copy(what: "code" | "link") {
    try {
      await navigator.clipboard.writeText(texts[what]); // missing without https, refused by some browsers
      setCopied(what);
      setByHand(null);
    } catch {
      setCopied(null);
      setByHand(what);
    }
  }
  const author = invite.createdBy === me ? "Bạn" : members?.find(({ userId }) => userId === invite.createdBy)?.name;
  return (
    <li className="grid gap-2 rounded-2xl bg-(--flat-chip) p-3">
      <p className="font-mono text-sm break-all select-all">{invite.code}</p>
      <p id={`invite-${invite.id}`} className="text-[0.8125rem] text-(--text-2)">{author && `${author} tạo. `}Còn {timeLeft(invite.expiresAt, now)}, đến {when(invite.expiresAt)}.</p>
      <div className="flex flex-wrap gap-2">
        {(["link", "code"] as const).map((what) => (
          <Button key={what} aria-describedby={`invite-${invite.id}`} onClick={() => copy(what)}>
            {copied === what ? <Check aria-hidden /> : what === "link" ? <Link2 aria-hidden /> : <Copy aria-hidden />}
            {copied === what ? "Đã chép" : "Chép"} {what === "link" ? "link" : "mã"}
          </Button>
        ))}
        {/* Not red: on a chip in a panel that is too pale to read. The question that follows is. */}
        <Button aria-describedby={`invite-${invite.id}`} onClick={() => setRevoking(true)}>Thu hồi</Button>
      </div>
      <p role="status" className="sr-only">{copied && `Đã chép ${copied === "link" ? "link" : "mã"} mời.`}</p>
      {byHand && (
        // Mounted anew for each text, so that the focus and the selection go to it.
        <Field key={byHand} autoFocus readOnly label={byHand === "link" ? "Link mời" : "Mã mời"} value={texts[byHand]} onFocus={(e) => e.target.select()}
          hint="Trình duyệt không cho app chép giúp. Chữ đã được chọn sẵn: nhấn Ctrl+C, hoặc nhấn giữ rồi chọn Sao chép." />
      )}
      <ConfirmCommand open={revoking} onOpenChange={setRevoking} returnFocus={list} danger title="Thu hồi lời mời này?" action="Thu hồi"
        description="Ai chưa dùng mã hoặc link này sẽ không vào nhóm bằng nó được nữa. Người đã vào thì vẫn ở lại."
        request={{ method: "DELETE", path: `/hubs/${hubId}/invites/${invite.id}` }} onDone={onRevoked} />
    </li>
  );
}
