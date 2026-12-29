"use client";

import { CircleCheck, CircleDashed, CircleX, UserX } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/shared/ui/Badge";
import { Progress } from "@/shared/ui/Progress";
import type { VoteDTO } from "../domain";
import { cancelText, timeLeft, voteTitle } from "../text";
import { countBallots, effectText, isOpen } from "../votes";
import { useClock } from "./useClock";

/** One vote: what it does, how far it is and who chose what. Flat, for on a glass panel. `children` are the buttons.
    Its small print is in the full text colour: on a chip at the clear end of the glass the paler one is just below 4.5:1. */
export function VoteCard({ vote, children }: { vote: VoteDTO; children?: ReactNode }) {
  const { me, now, when } = useClock(), count = countBallots(vote);
  const open = isOpen(vote, now), person = vote.target && (vote.target.id === me ? "bạn" : vote.target.name);
  const opener = !vote.openedBy ? "Thành viên đã rời" : vote.openedBy.id === me ? "Bạn" : vote.openedBy.name;
  const names = (list: VoteDTO["ballots"]) => list.map(({ userId, name }) => (userId === me ? "Bạn" : name)).join(", ");
  const ballots = (
    <ul className="grid gap-1 text-[0.8125rem]">
      <Voters icon={<CircleCheck className="text-(--glass-success-ink)" />} label={`Đồng ý (${count.yes.length})`} names={names(count.yes)} />
      <Voters icon={<CircleX className="text-(--glass-danger-ink)" />} label={`Không đồng ý (${count.no.length})`} names={names(count.no)} />
      <Voters icon={<CircleDashed className="text-(--text-2)" />} label={`Chưa bỏ phiếu (${count.waiting.length})`} names={names(count.waiting)} />
      {count.voided.length > 0 && <Voters icon={<UserX className="text-(--text-2)" />} label="Đã rời nhóm, phiếu không còn tính" names={names(count.voided)} />}
    </ul>
  );
  const outcome = open ? null
    : vote.state === "passed" ? { tone: "completed" as const, word: "Thông qua", text: "Đã đủ phiếu đồng ý và đã có hiệu lực." }
    : vote.state === "rejected" ? { tone: "overdue" as const, word: "Không thông qua", text: "Không còn đủ phiếu đồng ý, nên giữ nguyên như cũ." }
    : vote.state === "cancelled" ? { tone: "warning" as const, word: "Đã dừng", text: cancelText(vote.cancelReason, person) }
    : { tone: "warning" as const, word: "Hết hạn", text: "Hết giờ mà chưa đủ phiếu đồng ý, nên giữ nguyên như cũ." };
  return (
    <article data-row="" aria-labelledby={`vote-${vote.id}`} className="grid gap-3 rounded-2xl bg-(--flat-chip) p-4 [--text-2:var(--text)]">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
          <h3 id={`vote-${vote.id}`} className="min-w-0 text-[0.9375rem] leading-6 font-semibold wrap-anywhere">{voteTitle(vote.action, person)}</h3>
          {outcome ? <Badge tone={outcome.tone}>{outcome.word}</Badge> : <Badge tone="progress">Còn {timeLeft(vote.closesAt, now)}</Badge>}
        </div>
        <p className="mt-1 text-[0.8125rem] text-(--text-2)">{opener} mở lúc {when(vote.createdAt)}. {open ? `Kết thúc lúc ${when(vote.closesAt)}.` : `Kết thúc lúc ${when(vote.decidedAt ?? vote.closesAt)}.`}</p>
      </div>
      {outcome ? (
        <>
          <p className="text-sm">{outcome.text}</p>
          <details className="text-[0.8125rem]">
            <summary className="w-fit cursor-pointer rounded font-semibold pointer-coarse:py-2.5">Xem các phiếu ({count.yes.length} đồng ý, cần {vote.needed})</summary>
            <div className="mt-2">{ballots}</div>
          </details>
        </>
      ) : (
        <>
          <p className="text-sm">{effectText(vote.action, person)}</p>
          <Progress label="Phiếu đồng ý" value={count.yes.length} max={vote.needed} valueText={`${count.yes.length}/${vote.needed} phiếu cần có`} />
          <p className="text-[0.8125rem] text-(--text-2)">Cần {vote.needed} trong {count.voters} người có quyền bỏ phiếu đồng ý. Không đủ thì giữ nguyên, và 24 giờ sau mới đề nghị lại được.</p>
          {ballots}
          {children}
        </>
      )}
    </article>
  );
}

function Voters({ icon, label, names }: { icon: ReactNode; label: string; names: string }) {
  return (
    <li className="flex gap-2 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
      <span aria-hidden className="contents">{icon}</span>
      <span className="min-w-0 wrap-anywhere"><b className="font-semibold">{label}</b>{names && `: ${names}`}</span>
    </li>
  );
}
