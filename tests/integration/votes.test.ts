import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as activityRoute from "@/app/api/v1/hubs/[id]/activity/route";
import * as votesRoute from "@/app/api/v1/hubs/[id]/votes/route";
import * as ballotRoute from "@/app/api/v1/votes/[id]/ballot/route";
import * as cancelRoute from "@/app/api/v1/votes/[id]/cancel/route";
import { JOBS } from "@/jobs";
import type { ActivityDTO, VoteAction, VoteDTO, VoteOptionDTO } from "@/modules/hubs/domain";
import { createHub, createInvite, getHub, joinHub, leaveHub, listHubs, withCode } from "@/modules/hubs/service";
import { listNotifications } from "@/modules/notifications/service";
import { type Tx, withActor } from "@/shared/db/client";
import { withWorker } from "@/shared/db/worker";
import { ApiError } from "@/shared/http/errors";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

let [a, b, c, d, e, f]: string[] = [];
beforeAll(async () => {
  [a, b, c, d, e, f] = await createProfiles(["An", "Bình", "Chi", "Dũng", "Em", "Phúc"]);
});
const hubs: string[] = [];
afterAll(async () => {
  // `cleanup` chỉ tìm được job của những Hub còn tồn tại; ở đây có Hub đã bị xóa hẳn.
  await admin`delete from app.jobs where job_type in ('purge_hub', 'close_vote') and payload ->> 'hubId' = any(${hubs}::text[])`;
  await cleanup();
});

/** Kết quả gọn: dữ liệu, hoặc mã lỗi. */
async function send(user: string, handler: RouteHandler, method: string, id: string, body?: unknown) {
  const request = new Request("http://studyos.test/api/v1/x", {
    method, headers: method === "GET" ? {} : { "idempotency-key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const { data, error } = await (await actor.run(user, () => handler(request, { params: Promise.resolve({ id }) }))).json();
  return { data, code: error?.code as string | undefined };
}
type List = { items: VoteDTO[]; options: VoteOptionDTO[] };
const list = async (user: string, hub: string): Promise<List> => (await send(user, votesRoute.GET, "GET", hub)).data;
const tryOpen = (user: string, hub: string, action: VoteAction, targetUserId?: string) =>
  send(user, votesRoute.POST, "POST", hub, { action, targetUserId });
async function open(user: string, hub: string, action: VoteAction, target?: string): Promise<VoteDTO> {
  const { data, code } = await tryOpen(user, hub, action, target);
  expect(code).toBeUndefined();
  return data;
}
const cast = (user: string, vote: { id: string }, choice: "yes" | "no") => send(user, ballotRoute.PUT, "PUT", vote.id, { choice });
/** Trạng thái sau phiếu này, hoặc mã lỗi. */
const says = async (user: string, vote: { id: string }, choice: "yes" | "no") => {
  const { data, code } = await cast(user, vote, choice);
  return code ?? data.state;
};
const cancel = async (user: string, vote: { id: string }) => {
  const { data, code } = await send(user, cancelRoute.POST, "POST", vote.id);
  return code ?? data.state;
};
const leave = (user: string, hub: string) => withActor(user, (tx) => leaveHub(tx, hub));

/** Người đầu tạo Hub; những người khác được thêm thẳng, để không có lời mời hay thông báo nào khác. */
async function hubOf(first: string, ...others: string[]): Promise<string> {
  const { id } = await withActor(first, (tx) => createHub(tx, { name: "Nhóm", color: "hub" }));
  hubs.push(id);
  await admin`insert into app.hub_members (hub_id, user_id) select ${id}, unnest(${others}::uuid[])`;
  return id;
}
async function inviteTo(user: string, hub: string): Promise<string> {
  return (await withCode(user, hub, await withActor(user, (tx) => createInvite(tx, hub, 7)))).code!;
}
const joinCode = (user: string, code: string) =>
  withActor(user, (tx) => joinHub(tx, code)).then(() => "ok", (error) => (error instanceof ApiError ? error.code : Promise.reject(error)));
const setRemoved = (hub: string, ...users: string[]) =>
  admin`update app.hub_members set status = 'removed', left_at = now() where hub_id = ${hub} and user_id = any(${users}::uuid[])`;
const members = async (hub: string) =>
  Object.fromEntries((await admin`select user_id, status from app.hub_members where hub_id = ${hub}`).map((row) => [row.user_id, row.status]));
const row = async (vote: { id: string }) =>
  (await admin`select state, cancel_reason as reason, closes_at = decided_at as on_time from app.hub_votes where id = ${vote.id}`)[0];
const stateOf = async (vote: { id: string }) => (await row(vote)).state;
const reasonOf = async (vote: { id: string }) => (await row(vote)).reason;
const deleted = async (hub: string) => (await admin`select deleted_at is not null as gone from app.hubs where id = ${hub}`)[0]?.gone;
const expire = (vote: { id: string }, ago = "0 hours") => admin`
  update app.hub_votes set created_at = now() - interval '72 hours' - ${ago}::interval, closes_at = now() - ${ago}::interval where id = ${vote.id}`;
const runClose = (vote: { id: string }) => JOBS.close_vote({ voteId: vote.id });
const optionOf = async (user: string, hub: string, action: VoteAction, target: string | null = null) =>
  (await list(user, hub)).options.find((option) => option.action === action && option.targetUserId === target);
/** Mọi thông báo về Hub của một người, cũ trước. */
const notices = async (user: string, hub: string) =>
  (await admin`select kind, data from app.notifications where user_id = ${user} and hub_id = ${hub} order by created_at, id`)
    .map(({ kind, data }) => [kind, data.action, data.state].filter(Boolean).join(" "));
const log = async (hub: string) =>
  (await admin`select action from app.activity_logs where hub_id = ${hub} order by id`).map(({ action }) => action);
async function bumps(users: string[], run: () => Promise<unknown>): Promise<number[]> {
  const read = async () => new Map((await admin`
    select user_id, sync_rev::int as rev from app.user_state where user_id = any(${users}::uuid[])`).map(({ user_id, rev }) => [user_id, rev]));
  const before = await read();
  await run();
  const after = await read();
  return users.map((user) => after.get(user) - before.get(user));
}

describe("kiểm phiếu (PRD 6.1)", () => {
  it("Hub 5 người, xóa một người: 4 cử tri, cần 3; kết thúc ngay ở phiếu đồng ý thứ ba", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "remove_member", c);
    expect(vote).toMatchObject({ needed: 3, state: "open", myChoice: "yes" });
    expect(vote.ballots.map(({ userId }) => userId).sort()).toEqual([a, b, d, e].sort());
    expect(await says(c, vote, "no")).toBe("VOTE_NOT_ALLOWED");
    expect(await says(b, vote, "yes")).toBe("open");
    expect((await members(hub))[c]).toBe("active");
    expect(await says(d, vote, "yes")).toBe("passed");
    expect((await members(hub))[c]).toBe("removed");
    expect(await says(e, vote, "no")).toBe("VOTE_CLOSED");
  });

  it("Hub 5 người, việc của cả Hub: cần 3; ba phiếu chống thì chắc chắn không đủ", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "delete_hub");
    expect(vote.needed).toBe(3);
    expect([await says(b, vote, "no"), await says(c, vote, "no"), await says(d, vote, "no")]).toEqual(["open", "open", "rejected"]);
    expect(await deleted(hub)).toBe(false);
  });

  it("4 cử tri: hai chống hai là không đủ quá nửa, nên bị bác ngay ở phiếu chống thứ hai", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "remove_member", e);
    expect([await says(b, vote, "yes"), await says(c, vote, "no"), await says(d, vote, "no")]).toEqual(["open", "open", "rejected"]);
    expect((await members(hub))[e]).toBe("active");
  });

  it("Hub 3 người, xóa một người: cần cả 2; một phiếu chống là đủ để bác", async () => {
    const hub = await hubOf(a, b, c);
    const first = await open(a, hub, "remove_member", b);
    expect(first.needed).toBe(2);
    expect(await says(c, first, "no")).toBe("rejected");
    const second = await open(a, hub, "remove_member", c);
    expect(await says(b, second, "yes")).toBe("passed");
  });

  it("Hub 2 người: không xóa nhau được; xóa Hub cần cả hai", async () => {
    const hub = await hubOf(a, b);
    expect(await optionOf(a, hub, "remove_member", b)).toMatchObject({ blocked: "too_few_members" });
    expect((await tryOpen(a, hub, "remove_member", b)).code).toBe("VOTE_NOT_ALLOWED");
    const vote = await open(a, hub, "delete_hub");
    expect([vote.state, vote.needed, await deleted(hub)]).toEqual(["open", 2, false]);
    expect(await says(b, vote, "yes")).toBe("passed");
    expect(await deleted(hub)).toBe(true);
  });

  it("Hub 1 người: không biểu quyết xóa Hub; nhận lại một người thì có hiệu lực ngay", async () => {
    const hub = await hubOf(a, b);
    await setRemoved(hub, b);
    expect((await tryOpen(a, hub, "delete_hub")).code).toBe("VOTE_NOT_ALLOWED");
    expect(await open(a, hub, "readmit_member", b)).toMatchObject({ state: "passed", needed: 1 });
    expect((await members(hub))[b]).toBe("active");
  });

  it("đổi phiếu được đến khi kết thúc; gửi lại phiếu cũ không đổi gì", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "delete_hub");
    await says(b, vote, "no");
    expect(await bumps([a, b], () => cast(b, vote, "no"))).toEqual([0, 0]);
    expect(await says(b, vote, "yes")).toBe("open");
    expect((await cast(a, vote, "no")).data.vote).toMatchObject({ state: "open", myChoice: "no" });
    expect((await log(hub)).filter((action) => action === "ballot_cast")).toHaveLength(3);
    expect([await says(c, vote, "yes"), await says(a, vote, "yes")]).toEqual(["open", "passed"]);
  });

  it("chỉ người mở rút được, và rút xong người khác mở lại được ngay", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "delete_hub");
    expect(await cancel(b, vote)).toBe("VOTE_NOT_ALLOWED");
    expect(await cancel(a, vote)).toBe("cancelled");
    expect(await reasonOf(vote)).toBe("withdrawn");
    expect([await cancel(a, vote), await says(b, vote, "yes")]).toEqual(["VOTE_CLOSED", "VOTE_CLOSED"]);
    await open(b, hub, "delete_hub");
  });
});

describe("mở biểu quyết", () => {
  it("mỗi việc chỉ có một cái đang mở; không tự đề nghị xóa mình, không nhắm vào người lạ hay sai trạng thái", async () => {
    const hub = await hubOf(a, b, c, d);
    await setRemoved(hub, d);
    await open(a, hub, "remove_member", c);
    expect((await tryOpen(b, hub, "remove_member", c)).code).toBe("VOTE_WAIT");
    expect(await optionOf(b, hub, "remove_member", c)).toEqual({ action: "remove_member", targetUserId: c, blocked: "open", until: null });
    for (const [action, target] of [["remove_member", a], ["remove_member", f], ["remove_member", d], ["readmit_member", b], ["restore_hub"]] as const) {
      expect((await tryOpen(a, hub, action, target)).code, `${action} ${target}`).toBe("VOTE_NOT_ALLOWED");
    }
    for (const body of [{ action: "remove_member" }, { action: "delete_hub", targetUserId: b }, { action: "x" }]) {
      expect((await send(a, votesRoute.POST, "POST", hub, body)).code).toBe("VALIDATION");
    }
    await open(b, hub, "remove_member", a); // việc khác thì mở song song được
  });

  it("bị bác thì 24 giờ sau mới mở lại được", async () => {
    const hub = await hubOf(a, b);
    const vote = await open(a, hub, "delete_hub");
    expect(await says(b, vote, "no")).toBe("rejected");
    expect((await tryOpen(b, hub, "delete_hub")).code).toBe("VOTE_WAIT");
    const option = await optionOf(b, hub, "delete_hub");
    expect(option?.blocked).toBe("wait");
    expect(Math.round((Date.parse(option!.until!) - Date.now()) / 3_600_000)).toBe(24);
    await admin`update app.hub_votes set decided_at = now() - interval '24 hours' where id = ${vote.id}`;
    expect((await optionOf(b, hub, "delete_hub"))?.blocked).toBeNull();
    await open(b, hub, "delete_hub");
  });
});

describe("hết giờ", () => {
  it("quá 72 giờ thì mọi nơi coi là hết hạn dù job chưa chạy; job chỉ ghi lại và báo một lần", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "delete_hub");
    expect(Math.round((Date.parse(vote.closesAt) - Date.now()) / 3_600_000)).toBe(72);
    const [job] = await admin`select payload, run_at from app.jobs where job_type = 'close_vote' and dedup_key = ${vote.id}`;
    expect([job.payload, job.run_at.toISOString()]).toEqual([{ voteId: vote.id, hubId: hub }, vote.closesAt]);
    await runClose(vote); // chưa đến giờ: không làm gì
    expect(await stateOf(vote)).toBe("open");

    await expire(vote);
    expect((await list(b, hub)).items[0]).toMatchObject({ state: "expired", cannotVote: "closed", canCancel: false, decidedAt: expect.any(String) });
    expect([await says(b, vote, "yes"), await cancel(a, vote)]).toEqual(["VOTE_CLOSED", "VOTE_CLOSED"]);
    expect((await tryOpen(b, hub, "delete_hub")).code).toBe("VOTE_WAIT");
    expect(await stateOf(vote)).toBe("open"); // job vẫn chưa chạy

    expect(await bumps([a, b, c], () => runClose(vote))).toEqual([1, 1, 1]);
    expect(await bumps([a, b, c], () => runClose(vote))).toEqual([0, 0, 0]);
    expect(await row(vote)).toEqual({ state: "expired", reason: null, on_time: true });
    expect(await notices(a, hub)).toEqual(["vote_closed delete_hub expired"]);
    expect(await deleted(hub)).toBe(false);
  });

  it("job muộn hơn 24 giờ: vẫn mở lại được, và cái cũ được ghi là hết hạn", async () => {
    const hub = await hubOf(a, b);
    const old = await open(a, hub, "delete_hub");
    await expire(old, "25 hours");
    await open(b, hub, "delete_hub");
    expect(await row(old)).toMatchObject({ state: "expired", on_time: true });
  });

  it("đã quá giờ thì việc cử tri rời hay Hub bị xóa không đổi được kết quả", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "remove_member", c);
    await expire(vote);
    await leave(b, hub); // còn một phiếu; nếu chưa hết giờ thì đã là 'cancelled'
    expect(await stateOf(vote)).toBe("expired");

    const other = await hubOf(a, b, c);
    const late = await open(a, other, "remove_member", c);
    await expire(late);
    const drop = await open(a, other, "delete_hub");
    expect(await says(b, drop, "yes")).toBe("passed");
    await runClose(late);
    expect(await row(late)).toMatchObject({ state: "expired", reason: null });
  });
});

describe("cử tri rời đi", () => {
  it("người vào sau không có phiếu; người rời rồi vào lại cũng không", async () => {
    const hub = await hubOf(a, b, c, d);
    const code = await inviteTo(a, hub);
    const vote = await open(a, hub, "delete_hub");
    await joinCode(e, code);
    expect(await says(e, vote, "yes")).toBe("VOTE_NOT_ALLOWED");
    await leave(b, hub);
    await joinCode(b, code);
    expect(await says(b, vote, "yes")).toBe("VOTE_NOT_ALLOWED");
    const { items: [seen] } = await list(b, hub);
    expect(seen).toMatchObject({ needed: 2, cannotVote: "joined_later", myChoice: null });
    expect(seen.ballots.find(({ userId }) => userId === b)).toMatchObject({ voided: true });
    expect((await list(e, hub)).items[0].cannotVote).toBe("joined_later");
  });

  it("rời làm đủ quá nửa thì biểu quyết có hiệu lực ngay trong lệnh rời", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "remove_member", e);
    await says(b, vote, "yes"); // 2 trên 4
    expect(await bumps([a, b, c, d, e, f], () => leave(c, hub))).toEqual([1, 1, 1, 1, 1, 0]); // 2 trên 3
    expect(await stateOf(vote)).toBe("passed");
    expect(await members(hub)).toEqual({ [a]: "active", [b]: "active", [c]: "left", [d]: "active", [e]: "removed" });
  });

  it("rời làm chắc chắn không đủ thì bị bác", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "delete_hub");
    await says(b, vote, "no");
    await says(c, vote, "no"); // 5 người, 2 chống: vẫn có thể đủ 3
    await leave(d, hub); // 4 người, 2 chống
    expect(await stateOf(vote)).toBe("rejected");
  });

  it("còn dưới 2 phiếu trong biểu quyết xóa người thì hủy, không để một người tự quyết", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "remove_member", c);
    await leave(b, hub);
    expect(await row(vote)).toMatchObject({ state: "cancelled", reason: "too_few_voters" });
    expect((await members(hub))[c]).toBe("active");
    expect(await notices(c, hub)).toEqual(["vote_opened remove_member", "vote_closed remove_member cancelled"]);
  });

  it("Hub 2 người đang biểu quyết xóa Hub mà một người rời: người còn lại đã đồng ý nên Hub bị xóa", async () => {
    const hub = await hubOf(a, b);
    const vote = await open(a, hub, "delete_hub");
    await leave(b, hub);
    expect([await stateOf(vote), await deleted(hub)]).toEqual(["passed", true]);
    expect((await withActor(a, listHubs)).deleted).toContainEqual(expect.objectContaining({ id: hub, reason: "vote" }));
    expect(await open(a, hub, "restore_hub")).toMatchObject({ state: "passed" });
    expect(await deleted(hub)).toBe(false);
  });

  it("còn một cử tri trong khi Hub có người vào sau: hủy, để một phiếu không quyết thay mọi người", async () => {
    const hub = await hubOf(a, b);
    const code = await inviteTo(a, hub);
    const vote = await open(a, hub, "delete_hub");
    await joinCode(c, code);
    await leave(b, hub); // An đã đồng ý, nhưng Chi không được hỏi
    expect(await row(vote)).toMatchObject({ state: "cancelled", reason: "too_few_voters" });
    expect(await deleted(hub)).toBe(false);
  });

  it("người cuối cùng rời: biểu quyết đang mở bị hủy cùng Hub", async () => {
    const hub = await hubOf(a, b);
    const vote = await open(a, hub, "delete_hub");
    await leave(a, hub);
    await leave(b, hub);
    expect(await row(vote)).toMatchObject({ state: "cancelled", reason: "hub_deleted" });
  });
});

describe("hiệu lực", () => {
  it("bị xóa: mất quyền ngay, mọi mã mời bị thu hồi, mã mới cũng không vào được; nhận lại thì vào được", async () => {
    const hub = await hubOf(a, b, c);
    const old = await inviteTo(c, hub);
    const vote = await open(a, hub, "remove_member", c);
    expect(await bumps([a, b, c, d], () => cast(b, vote, "yes"))).toEqual([1, 1, 1, 0]);
    await expect(withActor(c, (tx) => getHub(tx, hub))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await send(c, votesRoute.GET, "GET", hub)).code).toBe("NOT_FOUND");
    expect(await joinCode(c, old)).toBe("INVITE_INVALID");
    expect(await joinCode(d, old)).toBe("INVITE_INVALID");
    expect(await joinCode(c, await inviteTo(a, hub))).toBe("HUB_REMOVED");
    expect((await log(hub)).slice(-4)).toEqual(["ballot_cast", "vote_closed", "member_removed", "invite_created"]);

    const back = await open(b, hub, "readmit_member", c);
    expect(back).toMatchObject({ target: { id: c, name: "Chi" }, needed: 2 });
    expect(await bumps([a, b, c, d], () => cast(a, back, "yes"))).toEqual([1, 1, 1, 0]);
    expect((await withActor(c, (tx) => getHub(tx, hub))).memberCount).toBe(3);
    expect(await notices(c, hub)).toEqual(["vote_opened remove_member", "member_removed", "member_readmitted"]);
  });

  it("người bị đề nghị tự rời: biểu quyết vẫn tiếp tục, thông qua thì họ không vào lại bằng mã được", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "remove_member", c);
    await leave(c, hub);
    expect(await stateOf(vote)).toBe("open");
    expect(await says(b, vote, "yes")).toBe("passed");
    expect((await members(hub))[c]).toBe("removed");
    expect(await joinCode(c, await inviteTo(a, hub))).toBe("HUB_REMOVED");
  });

  it("nhận lại: Hub đầy thì không mở được; đầy sau khi mở, hoặc người đó đã ở 50 Hub, thì hủy và nói lý do", async () => {
    const [x, y] = await createProfiles(["X", "Y"]);
    const hub = await hubOf(a, b, x, y);
    await setRemoved(hub, x, y);
    const [forX, forY] = [await open(a, hub, "readmit_member", x), await open(a, hub, "readmit_member", y)];
    await admin`
      with made as (insert into app.hubs (name, color, created_by) select 'Đầy', 'hub', ${a} from generate_series(1, 50) returning id)
      insert into app.hub_members (hub_id, user_id) select id, ${y} from made`;
    expect(await says(b, forY, "yes")).toBe("cancelled");
    expect(await reasonOf(forY)).toBe("target_hub_limit");
    const fillers = await createProfiles(Array.from({ length: 48 }, (_, i) => `N${i}`));
    await admin`insert into app.hub_members (hub_id, user_id) select ${hub}, unnest(${fillers}::uuid[])`;
    expect(await says(b, forX, "yes")).toBe("cancelled");
    expect(await reasonOf(forX)).toBe("hub_full");
    expect((await members(hub))[x]).toBe("removed");
    expect((await tryOpen(a, hub, "readmit_member", x)).code).toBe("HUB_FULL");
  }, 20_000);

  it("xóa Hub: ai cũng mất Hub, chỉ thấy tên và biểu quyết khôi phục; khôi phục cần quá nửa thành viên lúc xóa", async () => {
    const hub = await hubOf(a, b, c, d);
    await leave(d, hub);
    const drop = await open(a, hub, "delete_hub");
    const { data } = await cast(b, drop, "yes");
    expect(data).toEqual({ state: "passed", vote: null }); // Hub đã xóa thì chính biểu quyết đó cũng không xem được nữa
    await expect(withActor(a, (tx) => getHub(tx, hub))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await list(c, hub)).toEqual({ items: [], options: [{ action: "restore_hub", targetUserId: null, blocked: null, until: null }] });
    expect((await tryOpen(d, hub, "restore_hub")).code).toBe("NOT_FOUND");
    expect((await tryOpen(a, hub, "delete_hub")).code).toBe("NOT_FOUND");

    const restore = await open(c, hub, "restore_hub");
    expect(restore).toMatchObject({ needed: 2, openedBy: { id: c, name: "Chi" } });
    expect(restore.ballots.map(({ name }) => name).sort()).toEqual(["An", "Bình", "Chi"]);
    expect((await send(d, votesRoute.GET, "GET", hub)).code).toBe("NOT_FOUND");
    expect(await says(d, restore, "yes")).toBe("NOT_FOUND");
    // Hub còn trong thùng rác, nhưng người được bỏ phiếu mở được biểu quyết từ thông báo.
    expect((await withActor(b, (tx) => listNotifications(tx))).items[0])
      .toMatchObject({ kind: "vote_opened", hubId: hub, data: { hubName: "Nhóm", action: "restore_hub" } });
    expect(await bumps([a, b, c, d], () => cast(a, restore, "yes"))).toEqual([1, 1, 1, 0]);
    expect((await withActor(b, (tx) => getHub(tx, hub))).memberCount).toBe(3);
    expect(await notices(b, hub)).toEqual([
      "vote_opened delete_hub", "vote_opened restore_hub", "hub_restored restore_hub passed"]);
    expect(await notices(c, hub)).toEqual(["vote_opened delete_hub", "hub_deleted delete_hub passed", "hub_restored restore_hub passed"]);
    expect((await optionOf(a, hub, "delete_hub"))?.blocked).toBeNull();
  });
});

describe("nhiều biểu quyết cùng lúc trong một Hub", () => {
  it("xóa Hub thì các biểu quyết khác bị hủy, không báo riêng từng cái", async () => {
    const hub = await hubOf(a, b, c);
    const [remove, drop] = [await open(a, hub, "remove_member", c), await open(b, hub, "delete_hub")];
    expect(await says(a, drop, "yes")).toBe("passed");
    expect(await row(remove)).toMatchObject({ state: "cancelled", reason: "hub_deleted" });
    expect(await notices(c, hub)).toEqual(["vote_opened remove_member", "vote_opened delete_hub", "hub_deleted delete_hub passed"]);
  });

  it("xóa một người làm biểu quyết khác ngã ngũ theo; người bỏ phiếu cuối cũng được báo về cái kia", async () => {
    // 5 người. "Xóa Dũng": An, Bình đồng ý (2/4). Chi bị xóa thì còn 3 cử tri, 2 phiếu là quá nửa.
    const hub = await hubOf(a, b, c, d, e);
    const removeD = await open(a, hub, "remove_member", d);
    await says(b, removeD, "yes");
    const removeC = await open(a, hub, "remove_member", c);
    await says(b, removeC, "yes");
    expect(await bumps([a, b, c, d, e], async () => expect(await says(e, removeC, "yes")).toBe("passed"))).toEqual([1, 1, 1, 1, 1]);
    expect(await stateOf(removeD)).toBe("passed");
    expect(await members(hub)).toEqual({ [a]: "active", [b]: "active", [c]: "removed", [d]: "removed", [e]: "active" });
    // Em đã thấy kết quả của "xóa Chi" trong câu trả lời, nhưng không biết về "xóa Dũng".
    expect(await notices(e, hub)).toEqual(["vote_opened remove_member", "vote_opened remove_member", "vote_closed remove_member passed"]);
    expect((await notices(a, hub)).filter((text) => text.startsWith("vote_closed"))).toHaveLength(2);
    expect((await notices(c, hub)).slice(-1)).toEqual(["member_removed"]);
    expect((await notices(d, hub)).slice(-1)).toEqual(["member_removed"]);
  });

  it("phiếu của chính mình kéo theo việc mình bị xóa: vẫn nhận được kết quả, và biết mình bị xóa", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const removeE = await open(a, hub, "remove_member", e);
    await says(b, removeE, "yes");
    const removeC = await open(a, hub, "remove_member", c);
    await says(b, removeC, "yes");
    const { data } = await cast(e, removeC, "yes");
    expect(data).toEqual({ state: "passed", vote: null });
    expect((await members(hub))[e]).toBe("removed");
    expect((await notices(e, hub)).slice(-1)).toEqual(["member_removed"]);
  });
});

describe("xem", () => {
  it("mọi thành viên thấy cùng một biểu quyết, kèm phần của riêng mình; cái đang mở đứng trước", async () => {
    const hub = await hubOf(a, b, c);
    const old = await open(b, hub, "remove_member", c);
    const vote = await open(b, hub, "delete_hub");
    await says(c, vote, "no");
    await cancel(b, old);
    const fresh = await open(a, hub, "remove_member", c);
    await expire(vote);
    const seen = (await list(c, hub)).items;
    expect(seen.map(({ id, state }) => [id, state])).toEqual([[fresh.id, "open"], [old.id, "cancelled"], [vote.id, "expired"]]);
    expect(seen[0]).toEqual({
      id: fresh.id, action: "remove_member", target: { id: c, name: "Chi" }, openedBy: { id: a, name: "An" }, state: "open", cancelReason: null,
      createdAt: expect.any(String), closesAt: expect.any(String), decidedAt: null, needed: 2,
      ballots: [{ userId: a, name: "An", choice: "yes", voided: false }, { userId: b, name: "Bình", choice: null, voided: false }],
      myChoice: null, cannotVote: "target", canCancel: false,
    });
    expect((await list(a, hub)).items[0]).toMatchObject({ myChoice: "yes", cannotVote: null, canCancel: true });
  });

  it("nhật ký nói tên người được biểu quyết; thông báo có đủ để viết câu và làm link", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "remove_member", c);
    await says(b, vote, "no");
    const { items } = (await send(a, activityRoute.GET, "GET", hub)).data as { items: ActivityDTO[] };
    expect(items.slice(0, 3).map(({ action, resourceName, diff }) => [action, resourceName, diff])).toEqual([
      ["vote_closed", "Chi", { action: "remove_member", targetId: c, state: "rejected" }],
      ["ballot_cast", "Chi", { action: "remove_member", targetId: c, choice: { from: null, to: "no" } }],
      ["vote_opened", "Chi", { action: "remove_member", targetId: c }],
    ]);
    const { items: [notice] } = await withActor(c, (tx) => listNotifications(tx));
    expect(notice).toMatchObject({
      kind: "vote_closed", hubId: hub,
      data: { hubName: "Nhóm", voteId: vote.id, action: "remove_member", personName: "Chi", state: "rejected" },
    });
  });

  it("app_runtime không ghi thẳng được phiếu hay kết quả, không gọi được hàm nội bộ và hàm của job", async () => {
    const hub = await hubOf(a, b, c);
    const vote = await open(a, hub, "remove_member", c);
    const writes: ((tx: Tx) => PromiseLike<unknown>)[] = [
      (tx) => tx`insert into app.hub_votes (hub_id, action, closes_at) values (${hub}, 'delete_hub', now())`,
      (tx) => tx`update app.hub_votes set state = 'passed', decided_at = now()`,
      (tx) => tx`delete from app.hub_votes`,
      (tx) => tx`insert into app.hub_vote_ballots (vote_id, user_id) values (${vote.id}, ${c})`,
      (tx) => tx`update app.hub_vote_ballots set choice = 'yes', voted_at = now()`,
      (tx) => tx`delete from app.hub_vote_ballots`,
      (tx) => tx`select app.settle_vote(${vote.id})`,
      (tx) => tx`select app.void_ballots(${hub}, ${b})`,
      (tx) => tx`select app.vote_lock(${vote.id})`,
      (tx) => tx`select app.end_vote(v, 'passed', null, null) from app.hub_votes v`,
      (tx) => tx`select app.close_vote(${vote.id})`,
      (tx) => tx`select app.purge_hub(${hub})`,
    ];
    for (const [i, write] of writes.entries()) {
      await expect(withActor(a, async (tx) => write(tx)), `lệnh ${i}`).rejects.toMatchObject({ code: "42501" });
    }
    await expect(withWorker((tx) => tx`select app.cast_ballot(${vote.id}, 'yes')`)).rejects.toMatchObject({ code: "42501" });
    const seen = await withActor(d, async (tx) =>
      (await tx`select 1 from app.hub_votes where hub_id = ${hub}`).count + (await tx`select 1 from app.hub_vote_ballots where vote_id = ${vote.id}`).count
        + (await tx`select * from app.vote_options(${hub})`).count);
    expect(seen).toBe(0);
  });
});

describe("chồng nhau", () => {
  const race = <T>(hub: string, ...runs: (() => Promise<T>)[]) =>
    queued((tx) => tx`select 1 from app.hubs where id = ${hub} for update`, runs);
  const closed = async (hub: string) => (await log(hub)).filter((action) => action === "vote_closed");

  it("hai phiếu quyết định cùng lúc: thực hiện đúng một lần", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(a, hub, "remove_member", e);
    await says(b, vote, "yes");
    expect(await race(hub, () => says(c, vote, "yes"), () => says(d, vote, "yes"))).toEqual(["passed", "VOTE_CLOSED"]);
    expect(await closed(hub)).toHaveLength(1);
    expect((await notices(e, hub)).filter((kind) => kind === "member_removed")).toHaveLength(1);
  });

  it("phiếu chờ khóa đến lúc hết giờ thì bị từ chối, dù được gửi trước giờ đó", async () => {
    const hub = await hubOf(a, b);
    const vote = await open(a, hub, "delete_hub");
    const [answer] = await queued(
      (tx) => tx`select 1 from app.hubs where id = ${hub} for update`,
      [() => says(b, vote, "yes")],
      (tx) => tx`update app.hub_votes set closes_at = clock_timestamp() where id = ${vote.id}`,
    );
    expect([answer, await deleted(hub)]).toEqual(["VOTE_CLOSED", false]);
  });

  it("job đóng và phiếu quyết định cùng lúc khi đã hết giờ: chỉ có hết hạn", async () => {
    const hub = await hubOf(a, b);
    for (const jobFirst of [true, false]) {
      await admin`delete from app.hub_votes where hub_id = ${hub}`;
      const vote = await open(a, hub, "delete_hub");
      await expire(vote);
      const runs = [() => runClose(vote).then(() => "job"), () => says(b, vote, "yes")];
      expect((await race(hub, ...(jobFirst ? runs : runs.reverse()))).sort()).toEqual(["VOTE_CLOSED", "job"]);
      expect([await stateOf(vote), await deleted(hub)]).toEqual(["expired", false]);
    }
  });

  it("phiếu quyết định và cử tri rời cùng lúc: thứ tự nào cũng chỉ một kết quả", async () => {
    for (const voteFirst of [true, false]) {
      const hub = await hubOf(a, b, c);
      const vote = await open(a, hub, "remove_member", c);
      const runs = [() => says(b, vote, "yes"), () => leave(b, hub).then(() => "left")];
      expect(await race(hub, ...(voteFirst ? runs : runs.reverse()))).toEqual(voteFirst ? ["passed", "left"] : ["left", "NOT_FOUND"]);
      expect(await row(vote)).toMatchObject(voteFirst ? { state: "passed" } : { state: "cancelled", reason: "too_few_voters" });
      expect(await closed(hub)).toHaveLength(1);
    }
  });

  it("hai người cùng mở một việc: chỉ một cái được mở", async () => {
    const hub = await hubOf(a, b, c);
    const answers = await race(hub, () => tryOpen(a, hub, "delete_hub"), () => tryOpen(b, hub, "delete_hub"));
    expect(answers.map(({ code }) => code)).toEqual([undefined, "VOTE_WAIT"]);
  });
});

describe("xóa hẳn", () => {
  const purge = (hub: string) => JOBS.purge_hub({ hubId: hub });
  const pastDue = (hub: string) => admin`update app.hubs set purge_after = now() where id = ${hub}`;
  async function trashed() {
    const hub = await hubOf(a, b);
    await says(b, await open(a, hub, "delete_hub"), "yes");
    return hub;
  }

  it("sau 30 ngày Hub mất hẳn, thành viên được báo tải lại, thông báo cũ còn tên Hub; chạy lại không lỗi", async () => {
    const hub = await trashed();
    await purge(hub); // chưa đến hạn
    expect(await deleted(hub)).toBe(true);
    await pastDue(hub);
    expect((await tryOpen(a, hub, "restore_hub")).code).toBe("NOT_FOUND");
    expect(await bumps([a, b, c], () => purge(hub))).toEqual([1, 1, 0]);
    expect(await admin`select 1 from app.hubs where id = ${hub}`).toHaveLength(0);
    expect(await admin`select 1 from app.hub_votes where hub_id = ${hub}`).toHaveLength(0);
    await purge(hub);
    const { items: [last] } = await withActor(a, (tx) => listNotifications(tx));
    expect(last).toMatchObject({ hubId: null, data: { hubName: "Nhóm" } });
  });

  it("Hub đã khôi phục thì job cũ không xóa nó", async () => {
    const hub = await trashed();
    await says(b, await open(a, hub, "restore_hub"), "yes");
    await purge(hub);
    expect(await deleted(hub)).toBe(false);
  });

  it("biểu quyết khôi phục không kéo dài quá hạn xóa hẳn", async () => {
    const hub = await trashed();
    await admin`update app.hubs set purge_after = now() + interval '1 hour' where id = ${hub}`;
    const vote = await open(a, hub, "restore_hub");
    expect(Math.round((Date.parse(vote.closesAt) - Date.now()) / 60_000)).toBe(60);
    await expire(vote);
    await pastDue(hub);
    expect(await says(b, vote, "yes")).toBe("NOT_FOUND");
    await purge(hub);
    expect(await says(b, vote, "yes")).toBe("NOT_FOUND");
    await runClose(vote); // Hub không còn: không làm gì
  });
});

describe("rút, ghi lại và gửi lại", () => {
  it("rút rồi thì chính người rút phải chờ 24 giờ, người khác mở lại được ngay", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const vote = await open(d, hub, "remove_member", c);
    await says(a, vote, "yes");
    expect(await bumps([a, b, c, d, e, f], () => cancel(d, vote))).toEqual([1, 1, 1, 1, 1, 0]);
    expect((await notices(b, hub)).at(-1)).toBe("vote_closed remove_member cancelled");
    expect(await optionOf(d, hub, "remove_member", c)).toMatchObject({ blocked: "wait", until: expect.any(String) });
    expect((await tryOpen(d, hub, "remove_member", c)).code).toBe("VOTE_WAIT");
    expect((await optionOf(a, hub, "remove_member", c))?.blocked).toBeNull();
    const again = await open(a, hub, "remove_member", c);
    expect((await optionOf(d, hub, "remove_member", c))?.blocked).toBe("open");
    await cancel(a, again);
    await admin`update app.hub_votes set decided_at = now() - interval '25 hours', created_at = now() - interval '26 hours' where id = ${vote.id}`;
    expect((await optionOf(d, hub, "remove_member", c))?.blocked).toBeNull();
  });

  it("người mở đã rời rồi vào lại thì không rút được nữa", async () => {
    const hub = await hubOf(a, b, c, d, e);
    const code = await inviteTo(b, hub);
    const vote = await open(a, hub, "delete_hub");
    await leave(a, hub);
    await joinCode(a, code);
    expect((await list(a, hub)).items[0]).toMatchObject({ state: "open", cannotVote: "joined_later", canCancel: false });
    expect(await cancel(a, vote)).toBe("VOTE_NOT_ALLOWED");
  });

  it("mở biểu quyết và phiếu chưa ngã ngũ cũng báo cho mọi máy của cả Hub, đúng một lần", async () => {
    const hub = await hubOf(a, b, c, d, e);
    let vote!: VoteDTO;
    expect(await bumps([a, b, e, f], async () => { vote = await open(a, hub, "delete_hub"); })).toEqual([1, 1, 1, 0]);
    expect(await bumps([a, b, e, f], () => cast(b, vote, "yes"))).toEqual([1, 1, 1, 0]);
  });

  it("Hub bị xóa: nhật ký ghi cả kết cục của biểu quyết đang mở", async () => {
    const hub = await hubOf(a, b, c);
    const [vote, drop] = [await open(a, hub, "remove_member", c), await open(b, hub, "delete_hub")];
    await says(a, drop, "yes");
    const ends = await admin`
      select resource_id as id, diff ->> 'reason' as reason from app.activity_logs
      where hub_id = ${hub} and action = 'vote_closed' order by activity_logs.id`;
    expect(ends).toEqual([{ id: drop.id, reason: null }, { id: vote.id, reason: "hub_deleted" }]);
  });

  it("gửi lại cùng Idempotency-Key trả về câu cũ, không mở, bỏ phiếu hay rút lần nữa", async () => {
    const hub = await hubOf(a, b, c);
    const twice = async (handler: RouteHandler, method: string, id: string, body?: unknown) => {
      const headers = { "idempotency-key": randomUUID() };
      const once = async () => (await (await actor.run(a, () => handler(
        new Request("http://studyos.test/api/v1/x", { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
        { params: Promise.resolve({ id }) }))).json()).data;
      const first = await once(), lines = await log(hub);
      expect(await once()).toEqual(first);
      expect(await log(hub)).toEqual(lines);
      return first;
    };
    const vote = await twice(votesRoute.POST, "POST", hub, { action: "delete_hub" });
    await twice(ballotRoute.PUT, "PUT", vote.id, { choice: "no" });
    await twice(cancelRoute.POST, "POST", vote.id);
  });

  it("Hub khôi phục rồi bị xóa lại: job của lần xóa trước không xóa hẳn nó", async () => {
    const hub = await hubOf(a, b);
    await says(b, await open(a, hub, "delete_hub"), "yes");
    await says(b, await open(a, hub, "restore_hub"), "yes");
    expect(await deleted(hub)).toBe(false);
    await leave(a, hub);
    await leave(b, hub);
    await JOBS.purge_hub({ hubId: hub });
    expect(await deleted(hub)).toBe(true); // vẫn trong thùng rác
  });
});
