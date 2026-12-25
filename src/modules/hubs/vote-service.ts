import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { VoteDTO, VoteOptionDTO, VoteState } from "./domain";
import type { NewVoteInput, VoteChoice } from "./schema";
import { command } from "./service";

// Luật nằm trong 0009_votes.sql: `app.settle_vote` kiểm phiếu, `app.vote_options` cho biết mở được gì. Ở đây chỉ đọc và gọi.

type VoteRow = Omit<VoteDTO, "createdAt" | "closesAt" | "decidedAt" | "myChoice" | "cannotVote" | "canCancel"> & {
  me: string; createdAt: Date; closesAt: Date; decidedAt: Date | null;
};

function toVote({ me, ...row }: VoteRow): VoteDTO {
  const open = row.state === "open";
  const mine = row.ballots.find((ballot) => ballot.userId === me && !ballot.voided);
  return {
    ...row,
    myChoice: mine?.choice ?? null,
    cannotVote: !open ? "closed" : row.target?.id === me ? "target" : mine ? null : "joined_later",
    canCancel: open && row.openedBy?.id === me && !!mine,
    createdAt: row.createdAt.toISOString(),
    closesAt: row.closesAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

/** Đang mở trước, rồi mới nhất trước. `id` để lấy đúng một cái. shortcut: chỉ 100 cái, chưa chia trang. */
async function readVotes(tx: Tx, hubId: string, id?: string): Promise<VoteDTO[]> {
  // Quá giờ là hết hạn, dù job chưa ghi lại.
  const rows = await tx<VoteRow[]>`
    with people as materialized (select user_id, name from app.hub_people(${hubId})),
    votes as (
      select *, state = 'open' and closes_at <= now() as late from app.hub_votes
      where hub_id = ${hubId} ${id ? tx`and id = ${id}` : tx``}
    )
    select v.id, v.action, app.actor_id() as me,
      case when late then 'expired' else v.state end as state, v.cancel_reason as "cancelReason",
      case when t.user_id is not null then json_build_object('id', t.user_id, 'name', t.name) end as target,
      case when o.user_id is not null then json_build_object('id', o.user_id, 'name', o.name) end as "openedBy",
      v.created_at as "createdAt", v.closes_at as "closesAt", case when late then v.closes_at else v.decided_at end as "decidedAt",
      b.needed, b.ballots
    from votes v
      left join people t on t.user_id = v.target_user_id
      left join people o on o.user_id = v.opened_by,
      lateral (
        select (count(*) filter (where voided_at is null))::int / 2 + 1 as needed,
          coalesce(json_agg(json_build_object('userId', user_id, 'name', name, 'choice', choice, 'voided', voided_at is not null)
            order by voted_at, name, user_id), '[]') as ballots
        from app.hub_vote_ballots join people using (user_id) where vote_id = v.id
      ) b
    order by v.state = 'open' and not late desc, v.created_at desc, v.id
    limit 100`;
  return rows.map(toVote);
}

export async function listVotes(tx: Tx, hubId: string): Promise<{ items: VoteDTO[]; options: VoteOptionDTO[] }> {
  const options = await tx`
    select action, target_user_id as "targetUserId", blocked, until from app.vote_options(${hubId})`;
  // Ai được xem biểu quyết thì luôn có ít nhất một việc trong danh sách, kể cả khi việc đó đang bị chặn.
  if (!options.length) throw new ApiError("NOT_FOUND", 404);
  return {
    items: await readVotes(tx, hubId),
    options: options.map((row) => ({ ...row, until: row.until?.toISOString() ?? null }) as VoteOptionDTO),
  };
}

export async function openVote(tx: Tx, hubId: string, input: NewVoteInput): Promise<VoteDTO> {
  const target = "targetUserId" in input ? input.targetUserId : null;
  const [{ id }] = await command(tx`select app.open_vote(${hubId}, ${input.action}, ${target}) as id`);
  return (await readVotes(tx, hubId, id))[0];
}

/** `vote` null khi phiếu này làm người gọi không còn xem được nó, như lúc Hub vừa bị xóa. */
export async function castBallot(tx: Tx, id: string, choice: VoteChoice): Promise<{ state: VoteState; vote: VoteDTO | null }> {
  // Hỏi trước, vì sau lệnh có thể không còn thấy.
  const [vote] = await tx`select hub_id as "hubId" from app.hub_votes where id = ${id}`;
  if (!vote) throw new ApiError("NOT_FOUND", 404);
  const [{ state }] = await command(tx`select app.cast_ballot(${id}, ${choice}) as state`);
  return { state, vote: (await readVotes(tx, vote.hubId, id))[0] ?? null };
}

export async function cancelVote(tx: Tx, id: string): Promise<VoteDTO> {
  await command(tx`select app.cancel_vote(${id})`);
  const [vote] = await tx`select hub_id as "hubId" from app.hub_votes where id = ${id}`;
  return (await readVotes(tx, vote.hubId, id))[0];
}
