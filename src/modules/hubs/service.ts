import { randomUUID } from "node:crypto";
import { digestOf, readToken, tokenFor } from "@/shared/auth/token";
import { type Tx, withActor } from "@/shared/db/client";
import { staleOrMissing } from "@/shared/db/write";
import { ApiError, type ErrorCode, invalid } from "@/shared/http/errors";
import type { ActivityDTO, DeletedHubDTO, HubDTO, InviteDTO, InvitePreviewDTO, MemberDTO } from "./domain";
import type { HubPatch, InviteDays, NewHubInput } from "./schema";

// Mọi hàm nhận `tx` từ withActor. RLS chỉ cho thấy Hub mà người gọi đang là thành viên. Đổi thành viên, lời mời, xóa Hub,
// nhật ký và thông báo đều nằm trong hàm database (0008_hubs.sql); chúng tự khóa Hub và tăng sync_rev của mọi người
// liên quan, nên ở đây không gọi beginWrite.

const PAGE = 50;

/** Mã lỗi mà hàm database ném ra, và status của nó. Mã không có ở đây là 409. */
const STATUS: Partial<Record<ErrorCode, number>> = { NOT_FOUND: 404, INVITE_INVALID: 404, HUB_REMOVED: 403, NOT_ASSIGNEE: 403, NOT_AUTHOR: 403 };

/** Chạy một câu gọi hàm database, đổi lỗi nghiệp vụ thành ApiError. APP01: message là mã lỗi. APP02: message là tên trường sai, detail là câu báo. */
export async function command<T>(query: PromiseLike<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) throw error;
    if (error.code === "APP02" && "detail" in error) throw invalid({ [error.message]: [String(error.detail)] });
    if (error.code !== "APP01") throw error;
    const code = error.message as ErrorCode;
    throw new ApiError(code, STATUS[code] ?? 409);
  }
}

// Hub ---------------------------------------------------------------------------

type HubRow = Omit<HubDTO, "createdAt"> & { createdAt: Date };
const columns = (tx: Tx) => tx`
  h.id, h.name, h.description, h.color, h.icon, h.created_by as "createdBy", h.created_at as "createdAt", h.version,
  (select v.etag from app.hub_avatars v where v.hub_id = h.id) as "avatarTag",
  (select count(*)::int from app.hub_members c where c.hub_id = h.id and c.status = 'active') as "memberCount"`;
const toHub = (row: HubRow): HubDTO => ({ ...row, createdAt: row.createdAt.toISOString() });

/** Đi từ các dòng thành viên của người gọi, để RLS không phải xét từng Hub trong database. */
export async function listHubs(tx: Tx): Promise<{ items: HubDTO[]; deleted: DeletedHubDTO[] }> {
  const rows = await tx<HubRow[]>`
    select ${columns(tx)} from app.hub_members m join app.hubs h on h.id = m.hub_id
    where m.user_id = app.actor_id() and m.status = 'active'
    order by lower(h.name), h.id`;
  const deleted = await tx`
    select id, name, color, delete_reason as reason, deleted_at as "deletedAt", purge_after as "purgeAfter"
    from app.deleted_hubs() order by deleted_at desc, id`;
  return {
    items: rows.map(toHub),
    deleted: deleted.map((row) => ({
      ...row, deletedAt: row.deletedAt.toISOString(), purgeAfter: row.purgeAfter.toISOString(),
    }) as DeletedHubDTO),
  };
}

export async function getHub(tx: Tx, id: string): Promise<HubDTO> {
  const [row] = await tx<HubRow[]>`select ${columns(tx)} from app.hubs h where h.id = ${id}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return toHub(row);
}

/** Danh sách con rỗng không phân biệt được "chưa có gì" với "không có quyền", nên hỏi Hub trước. */
export async function visibleHub(tx: Tx, id: string): Promise<void> {
  const [row] = await tx`select 1 from app.hubs where id = ${id}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
}

export async function createHub(tx: Tx, { name, description = null, color, icon = null }: NewHubInput): Promise<HubDTO> {
  const [{ id }] = await command(tx`select app.create_hub(${name}, ${description}, ${color}, ${icon}) as id`);
  return getHub(tx, id);
}

/** Nhật ký và sync_rev do trigger `hub_edited` lo. */
export async function updateHub(tx: Tx, id: string, version: number, input: HubPatch): Promise<HubDTO> {
  // Khóa bằng một câu riêng: người vừa bị xóa khỏi Hub trong lúc chờ khóa bị câu UPDATE sau đó từ chối.
  await tx`select 1 from app.hubs where id = ${id} for update`;
  const { count } = await tx`
    update app.hubs set
      name = ${input.name ?? tx`name`},
      description = ${input.description === undefined ? tx`description` : input.description},
      color = ${input.color ?? tx`color`},
      icon = ${input.icon === undefined ? tx`icon` : input.icon},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version}`;
  if (!count) throw await staleOrMissing(tx, "hubs", id);
  return getHub(tx, id);
}

export async function leaveHub(tx: Tx, id: string): Promise<void> {
  await command(tx`select app.leave_hub(${id})`);
}

export async function restoreLeftHub(tx: Tx, id: string): Promise<HubDTO> {
  await command(tx`select app.restore_left_hub(${id})`);
  return getHub(tx, id);
}

/** Cả người đã rời và bị xóa, để nhật ký có tên và để mở được biểu quyết nhận lại. */
export async function listMembers(tx: Tx, hubId: string): Promise<MemberDTO[]> {
  await visibleHub(tx, hubId);
  const rows = await tx`
    select user_id as "userId", name, status, joined_at as "joinedAt", left_at as "leftAt"
    from app.hub_people(${hubId}) order by status <> 'active', joined_at, user_id`;
  return rows.map((row) => ({
    ...row, joinedAt: row.joinedAt.toISOString(), leftAt: row.leftAt?.toISOString() ?? null,
  }) as MemberDTO);
}

export async function listActivity(
  tx: Tx,
  hubId: string,
  cursor?: number,
): Promise<{ items: ActivityDTO[]; nextCursor: number | null }> {
  await visibleHub(tx, hubId);
  const items = await readActivity(tx, hubId, { cursor, limit: PAGE + 1 });
  return { items: items.slice(0, PAGE), nextCursor: items.length > PAGE ? items[PAGE - 1].id : null };
}

/** Các dòng nhật ký, mới nhất trước; `taskId` là lịch sử của một task. Chỉ gọi khi đã biết người gọi thấy Hub. */
export async function readActivity(
  tx: Tx, hubId: string, { cursor, taskId, limit }: { cursor?: number; taskId?: string; limit: number },
): Promise<ActivityDTO[]> {
  const rows = await tx`
    with people as materialized (select user_id, name from app.hub_people(${hubId}))
    select l.id, l.actor_id as "actorId", a.name as "actorName", l.action, l.resource_type as "resourceType",
      l.resource_id as "resourceId", r.name as "resourceName", l.diff, l.created_at as "createdAt"
    from app.activity_logs l
      left join people a on a.user_id = l.actor_id
      left join people r on r.user_id =
        case l.resource_type when 'member' then l.resource_id when 'vote' then (l.diff ->> 'targetId')::uuid end
    where l.hub_id = ${hubId} ${cursor ? tx`and l.id < ${cursor}` : tx``}
      ${taskId ? tx`and l.resource_type = 'task' and l.resource_id = ${taskId}` : tx``}
    order by l.id desc limit ${limit}`;
  return rows.map(({ actorId, actorName, createdAt, ...row }) => ({
    ...row, actor: actorId && { id: actorId, name: actorName }, createdAt: createdAt.toISOString(),
  }) as ActivityDTO);
}

// Lời mời -------------------------------------------------------------------------

type InviteRow = { id: string; createdBy: string | null; createdAt: Date; expiresAt: Date };

/** Lời mời còn dùng được; `id` để lấy đúng một cái. */
async function openInvites(tx: Tx, hubId: string, id?: string): Promise<InviteDTO[]> {
  const rows = await tx<InviteRow[]>`
    select id, created_by as "createdBy", created_at as "createdAt", expires_at as "expiresAt" from app.hub_invites
    where hub_id = ${hubId} and revoked_at is null and expires_at > now() ${id ? tx`and id = ${id}` : tx``}
    order by created_at desc, id`;
  return rows.map((row) => ({
    ...row, code: tokenFor("invite", row.id), createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(),
  }));
}

export async function listInvites(tx: Tx, hubId: string): Promise<InviteDTO[]> {
  await visibleHub(tx, hubId);
  return openInvites(tx, hubId);
}

/** Trả lời này được lưu trong `idempotency_keys` nên không có mã; `withCode` thêm mã sau khi đã lưu. */
export async function createInvite(tx: Tx, hubId: string, days: InviteDays): Promise<InviteDTO> {
  const id = randomUUID();
  await command(tx`select app.create_invite(${hubId}, ${id}, ${digestOf(tokenFor("invite", id))}, ${days})`);
  const [invite] = await openInvites(tx, hubId, id);
  return { ...invite, code: null };
}

/** Hỏi lại database, vì gửi lại cùng khóa thì `invite` là bản cũ và người gọi có thể đã rời Hub. */
export async function withCode(userId: string, hubId: string, invite: InviteDTO): Promise<InviteDTO> {
  const [open] = await withActor(userId, (tx) => openInvites(tx, hubId, invite.id));
  return open ?? invite;
}

export async function revokeInvite(tx: Tx, hubId: string, inviteId: string): Promise<void> {
  await command(tx`select app.revoke_invite(${hubId}, ${inviteId})`);
}

function digestOfCode(code: string): Buffer {
  const token = readToken(code);
  if (!token) throw new ApiError("INVITE_INVALID", 404);
  return digestOf(token);
}

export async function previewInvite(tx: Tx, code: string): Promise<InvitePreviewDTO> {
  const [row] = await command(tx<InvitePreviewDTO[]>`
    select hub_id as "hubId", name, color, member_count as "memberCount" from app.preview_invite(${digestOfCode(code)})`);
  return row;
}

/** Đã ở trong Hub thì không đổi gì và vẫn trả Hub. */
export async function joinHub(tx: Tx, code: string): Promise<HubDTO> {
  const [{ id }] = await command(tx`select app.join_hub(${digestOfCode(code)}) as id`);
  return getHub(tx, id);
}
