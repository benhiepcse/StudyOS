"use client";

import { Ellipsis, UserCheck, UserMinus } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type RefObject } from "react";
import { Avatar } from "@/shared/ui/Avatar";
import { localParts, showDate } from "@/shared/time/local";
import { IconButton } from "@/shared/ui/IconButton";
import { LinkedText } from "@/shared/ui/LinkedText";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import type { HubDTO, MemberDTO, VoteOptionDTO } from "../domain";
import { useMembers, useVotes } from "../queries";
import { HubIcon } from "./HubIcon";
import { OpenVote } from "./OpenVote";
import { QueryState } from "./QueryState";
import { useClock } from "./useClock";

/** What the hub is, who is in it, and who was. Next to a person is what can be put to the vote about them. */
export function Members({ hub }: { hub: HubDTO }) {
  const members = useMembers(hub.id), votes = useVotes(hub.id), box = useRef<HTMLDivElement>(null), { timezone, me } = useClock();
  if (!members.data) return <QueryState what="thành viên" error={members.error} retry={members.refetch} />;
  const day = (instant: string) => showDate(localParts(instant, timezone).date);
  const active = members.data.filter(({ status }) => status === "active"), former = members.data.filter(({ status }) => status !== "active");
  const creator = members.data.find(({ userId }) => userId === hub.createdBy);
  const row = (member: MemberDTO, note: string) => (
    <Row key={member.userId} member={member} me={me} note={note} hub={hub} box={box} option={votes.data?.options.find(({ targetUserId }) => targetUserId === member.userId)} />
  );
  return (
    <div ref={box} className="grid max-w-4xl gap-6 outline-none">
      <div className="flex gap-3">
        <HubIcon hub={hub} />
        <div className="min-w-0 text-sm">
          <p className="font-semibold wrap-anywhere">{hub.name}</p>
          <p className="text-[0.8125rem] text-(--text-2)">{creator ? `${creator.userId === me ? "Bạn" : creator.name} tạo ngày ${day(hub.createdAt)}` : `Tạo ngày ${day(hub.createdAt)}`}</p>
          {hub.description && <LinkedText className="mt-1.5">{hub.description}</LinkedText>}
        </div>
      </div>
      <section aria-labelledby="active-members">
        <h2 id="active-members" className="text-base font-bold">{active.length} thành viên</h2>
        <p className="text-[0.8125rem] text-(--text-2)">{active.length === 1 ? "Bạn đang ở đây một mình. Bấm Mời để lấy mã gửi cho mọi người." : "Mọi người có quyền như nhau."}</p>
        {active.length === 2 && <p className="mt-1 text-[0.8125rem] text-(--text-2)">Nhóm hai người thì không ai đưa người kia ra được, vì chỉ còn một người bỏ phiếu. Nếu không muốn ở chung nữa, bạn có thể rời nhóm ở Tùy chọn khác.</p>}
        {votes.error && !votes.data && <p className="mt-1 text-[0.8125rem] text-(--text-2)">Chưa tải được phần biểu quyết, nên chưa đề nghị được việc nào.</p>}
        <ul className="mt-1">{active.map((member) => row(member, `Vào ngày ${day(member.joinedAt)}`))}</ul>
      </section>
      {former.length > 0 && (
        <section aria-labelledby="former-members">
          <h2 id="former-members" className="text-base font-bold">Không còn trong nhóm</h2>
          <ul className="mt-1">
            {former.map((member) => row(member, `${member.status === "removed" ? "Bị đưa ra" : "Rời"} ngày ${day(member.leftAt ?? member.joinedAt)}`))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ member, me, note, hub, box, option }:
  { member: MemberDTO; me: string; note: string; hub: HubDTO; box: RefObject<HTMLElement | null>; option?: VoteOptionDTO }) {
  const { when } = useClock(), removing = option?.action === "remove_member";
  // Kept apart from `option`, which changes as soon as the vote is open.
  const [asking, setAsking] = useState<{ action: VoteOptionDTO["action"]; open: boolean } | null>(null);
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-(--separator) py-2 last:border-0">
      <Avatar name={member.name} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium wrap-anywhere">{member.name}{member.userId === me && <span className="font-normal text-(--text-2)"> (bạn)</span>}</p>
        <p className="text-[0.8125rem] text-(--text-2)">
          {note}
          {option?.blocked === "wait" && option.until && `. Đề nghị ${removing ? "đưa ra" : "nhận lại"} được sau ${when(option.until)}`}
          {option?.blocked === "hub_full" && ". Nhóm đã đủ 50 người nên chưa nhận lại được"}
        </p>
      </div>
      {option?.blocked === "open" && <Link href={`/hubs/${hub.id}?tab=votes`} className="flex shrink-0 items-center rounded text-[0.8125rem] font-semibold text-(--glass-accent-ink) underline underline-offset-2 pointer-coarse:min-h-11">Đang biểu quyết</Link>}
      {option?.blocked === null && (
        <Menu align="end" trigger={<IconButton label={`Tùy chọn cho ${member.name}`}><Ellipsis aria-hidden /></IconButton>}>
          <MenuItem icon={removing ? <UserMinus aria-hidden /> : <UserCheck aria-hidden />} danger={removing} onSelect={() => setAsking({ action: option.action, open: true })}>
            {removing ? "Đề nghị đưa ra khỏi nhóm" : "Đề nghị nhận lại"}
          </MenuItem>
        </Menu>
      )}
      {asking && (
        <OpenVote open={asking.open} onOpenChange={(open) => setAsking({ ...asking, open })} returnFocus={box} hubId={hub.id} action={asking.action}
          target={{ id: member.userId, name: member.name }} voters={asking.action === "remove_member" ? hub.memberCount - 1 : hub.memberCount} />
      )}
    </li>
  );
}
