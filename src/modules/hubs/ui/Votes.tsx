"use client";

import { Check, Vote as VoteIcon } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import type { VoteDTO, VoteState } from "../domain";
import { useVotes } from "../queries";
import type { VoteChoice } from "../schema";
import { voteTitle } from "../text";
import { effectText, isOpen, yesDecides } from "../votes";
import { ConfirmCommand } from "./ConfirmCommand";
import { QueryState } from "./QueryState";
import { useClock } from "./useClock";
import { useHubCommand } from "./useHubCommand";
import { VoteCard } from "./VoteCard";

/** The votes of a hub: the open ones first, then what came of the others. `empty` is said when there are none.
    Also for a deleted hub, whose only votes are about restoring it. */
export function Votes({ hubId, empty }: { hubId: string; empty?: string }) {
  const votes = useVotes(hubId);
  if (!votes.data) return <QueryState what="biểu quyết" error={votes.error} retry={votes.refetch} />;
  if (!votes.data.items.length) return empty && <EmptyState icon={<VoteIcon />} title="Chưa có biểu quyết nào" description={empty} />;
  return <VoteList items={votes.data.items} />;
}

function VoteList({ items }: { items: VoteDTO[] }) {
  const { now } = useClock(), box = useRef<HTMLDivElement>(null);
  useRowFocus(box); // a ballot can end its vote, and then the card with the focus moves down
  const open = items.filter((vote) => isOpen(vote, now)), ended = items.filter((vote) => !isOpen(vote, now));
  return (
    <div ref={box} tabIndex={-1} className="grid max-w-4xl gap-6 outline-none">
      <section aria-labelledby="open-votes">
        <h2 id="open-votes" className="text-base font-bold">Đang mở</h2>
        {open.length ? <div className="mt-2 grid gap-3">{open.map((vote) => <VoteCard key={vote.id} vote={vote}><Ballot vote={vote} box={box} /></VoteCard>)}</div>
          : <p className="text-sm text-(--text-2)">Không có biểu quyết nào đang chờ phiếu.</p>}
      </section>
      {ended.length > 0 && (
        <section aria-labelledby="ended-votes">
          <h2 id="ended-votes" className="text-base font-bold">Đã kết thúc</h2>
          <div className="mt-2 grid gap-3">{ended.map((vote) => <VoteCard key={vote.id} vote={vote} />)}</div>
        </section>
      )}
    </div>
  );
}

/** What this person can do about an open vote, or why not. */
function Ballot({ vote, box }: { vote: VoteDTO; box: RefObject<HTMLElement | null> }) {
  const command = useHubCommand();
  const [pressed, setPressed] = useState<VoteChoice | null>(null);
  const [deciding, setDeciding] = useState(false), [withdrawing, setWithdrawing] = useState(false);
  const person = vote.target?.name ?? null, title = voteTitle(vote.action, person);
  const path = `/votes/${vote.id}/ballot`, decides = yesDecides(vote);
  /** The vote may have ended with this ballot, and then its card is somewhere else, or the whole hub is gone. */
  function told({ state }: { state: VoteState }) {
    if (state === "open") return;
    toast(state === "passed" ? { title: `Đã thông qua: ${title}`, tone: "success" } : { title: `Đã kết thúc: ${title}`, description: "Xem kết quả ở mục Đã kết thúc." });
  }
  /** Somebody can take a yes back while the question is open. Then it was not decided, and that has to be said. */
  function decided({ state }: { state: VoteState }) {
    if (state === "open") toast({ title: "Đã ghi phiếu đồng ý của bạn", description: "Chưa đủ phiếu, vì có người vừa đổi phiếu. Biểu quyết vẫn tiếp tục." });
    else told({ state });
  }
  async function choose(choice: VoteChoice) {
    if (choice === vote.myChoice) return;
    // One press must not remove somebody or close the hub without a word.
    if (choice === "yes" && decides && (vote.action === "remove_member" || vote.action === "delete_hub")) return setDeciding(true);
    setPressed(choice);
    const done = await command.run<{ state: VoteState }>("PUT", path, { choice });
    if (done) told(done.data);
  }
  return (
    <div className="grid gap-2.5">
      {vote.cannotVote === null ? (
        <>
          <p className="text-sm">
            {vote.myChoice ? <>Phiếu của bạn: <b className="font-semibold">{vote.myChoice === "yes" ? "Đồng ý" : "Không đồng ý"}</b>. Bạn đổi được cho đến khi kết thúc.</> : "Bạn chưa bỏ phiếu."}
            {decides && " Nếu bạn đồng ý thì vừa đủ phiếu, và việc này có hiệu lực ngay."}
          </p>
          <div role="group" aria-label="Phiếu của bạn" className="flex flex-wrap gap-2">
            {(["yes", "no"] as const).map((choice) => (
              <Button key={choice} variant={vote.myChoice === choice ? "primary" : "glass"} aria-pressed={vote.myChoice === choice} loading={command.busy && pressed === choice} onClick={() => choose(choice)}>
                {vote.myChoice === choice && <Check aria-hidden />}{choice === "yes" ? "Đồng ý" : "Không đồng ý"}
              </Button>
            ))}
          </div>
        </>
      ) : <p className="text-sm">{vote.cannotVote === "target" ? "Bạn không được bỏ phiếu, vì biểu quyết này là về bạn." : "Bạn không có phiếu, vì bạn vào nhóm sau khi biểu quyết này mở."}</p>}
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{command.failure}</p>
      {vote.canCancel && <div><Button onClick={() => setWithdrawing(true)}>Rút biểu quyết</Button></div>}
      <ConfirmCommand<{ state: VoteState }> open={deciding} onOpenChange={setDeciding} returnFocus={box} danger title={`${title} ngay bây giờ?`} action="Đồng ý, làm ngay"
        description={`${decides ? "Phiếu của bạn là phiếu quyết định." : "Có người vừa đổi phiếu, nên phiếu của bạn chưa đủ để thông qua."} ${effectText(vote.action, person)}`} request={{ method: "PUT", path, body: { choice: "yes" } }} onDone={decided} />
      <ConfirmCommand open={withdrawing} onOpenChange={setWithdrawing} returnFocus={box} title="Rút biểu quyết này?" action="Rút biểu quyết"
        description="Biểu quyết kết thúc ngay và mọi thứ giữ nguyên. Bạn phải chờ 24 giờ mới mở lại được việc này; người khác thì mở được ngay."
        request={{ method: "POST", path: `/votes/${vote.id}/cancel` }} onDone={() => toast({ title: "Đã rút biểu quyết", tone: "success" })} />
    </div>
  );
}
