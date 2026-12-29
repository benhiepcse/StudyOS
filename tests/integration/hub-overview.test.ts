import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as itemRoute from "@/app/api/v1/hub-checklist/[id]/route";
import * as commentRoute from "@/app/api/v1/hub-comments/[id]/route";
import * as labelRoute from "@/app/api/v1/hub-labels/[id]/route";
import * as linkRoute from "@/app/api/v1/hub-links/[id]/route";
import * as itemsRoute from "@/app/api/v1/hub-tasks/[id]/checklist/route";
import * as commentsRoute from "@/app/api/v1/hub-tasks/[id]/comments/route";
import * as taskLabelsRoute from "@/app/api/v1/hub-tasks/[id]/labels/route";
import * as linksRoute from "@/app/api/v1/hub-tasks/[id]/links/route";
import * as taskRoute from "@/app/api/v1/hub-tasks/[id]/route";
import * as labelsRoute from "@/app/api/v1/hubs/[id]/labels/route";
import * as milestonesRoute from "@/app/api/v1/hubs/[id]/milestones/route";
import * as overviewRoute from "@/app/api/v1/hubs/[id]/overview/route";
import * as workRoute from "@/app/api/v1/hubs/[id]/work/route";
import * as milestoneRoute from "@/app/api/v1/milestones/[id]/route";
import type { ChecklistItemDTO, CommentDTO, HubTaskDetailDTO, LabelDTO, LinkDTO, MilestoneDTO, OverviewDTO, WorkDTO } from "@/modules/hub-tasks/domain";
import { createHubTask, createSprint, deleteHubTask, moveHubTask, setPart, startSprint } from "@/modules/hub-tasks/service";
import { createHub, leaveHub } from "@/modules/hubs/service";
import { listNotifications } from "@/modules/notifications/service";
import { withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, CONFLICT, failure, invalidAt, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/hubs/:id/work": workRoute, "/hubs/:id/overview": overviewRoute, "/hubs/:id/labels": labelsRoute, "/hubs/:id/milestones": milestonesRoute,
  "/hub-tasks/:id": taskRoute, "/hub-tasks/:id/labels": taskLabelsRoute, "/hub-tasks/:id/comments": commentsRoute,
  "/hub-tasks/:id/links": linksRoute, "/hub-tasks/:id/checklist": itemsRoute,
  "/hub-labels/:id": labelRoute, "/hub-comments/:id": commentRoute, "/hub-links/:id": linkRoute, "/hub-checklist/:id": itemRoute,
  "/milestones/:id": milestoneRoute,
});

let [a, b, c, d]: string[] = [];
beforeAll(async () => {
  [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
});
afterAll(cleanup);

type Id = { id: string };
async function hubOf(first: string, ...others: string[]): Promise<string> {
  const { id } = await withActor(first, (tx) => createHub(tx, { name: "Nhóm", color: "hub" }));
  await admin`insert into app.hub_members (hub_id, user_id) select ${id}, unnest(${others}::uuid[])`;
  return id;
}
const people = (...users: string[]) => users.map((userId) => ({ userId }));
const newTask = (user: string, hub: string, fields: object = {}) => withActor(user, (tx) => createHubTask(tx, hub, { title: "Task", ...fields }));
const detail = (user: string, task: Id): Promise<HubTaskDetailDTO> => ok(user, "GET", `/hub-tasks/${task.id}`);
const work = (user: string, hub: string): Promise<WorkDTO> => ok(user, "GET", `/hubs/${hub}/work`);
const comment = (user: string, task: Id, body = "Chào"): Promise<CommentDTO> => ok(user, "POST", `/hub-tasks/${task.id}/comments`, { body });
const link = (user: string, task: Id, url = "https://drive.google.com/x"): Promise<LinkDTO> =>
  ok(user, "POST", `/hub-tasks/${task.id}/links`, { url, title: "Bản vẽ" });
const item = (user: string, task: Id, title: string): Promise<ChecklistItemDTO> => ok(user, "POST", `/hub-tasks/${task.id}/checklist`, { title });
const label = (user: string, hub: string, name: string): Promise<LabelDTO> => ok(user, "POST", `/hubs/${hub}/labels`, { name, color: "tasks" });
const milestone = (user: string, hub: string, title: string, dueOn: string): Promise<MilestoneDTO> =>
  ok(user, "POST", `/hubs/${hub}/milestones`, { title, dueOn });
const setLabels = (user: string, task: Id, version: number, ...labels: Id[]) =>
  call(user, "PUT", `/hub-tasks/${task.id}/labels`, { labelIds: labels.map(({ id }) => id) }, { version });
const notices = async (user: string, hub: string) =>
  (await admin`select kind from app.notifications where user_id = ${user} and hub_id = ${hub} order by created_at`).map(({ kind }) => kind);
const log = async (hub: string) =>
  (await admin`select action, diff from app.activity_logs where hub_id = ${hub} and action not in ('hub_created', 'task_created', 'task_assigned') order by id`)
    .map((row) => ({ ...row }));

/** sync_rev của An, Bình và Dũng (người ngoài) tăng bao nhiêu. */
async function bumps(run: () => Promise<unknown>): Promise<number[]> {
  const read = async () => new Map((await admin`
    select user_id, sync_rev::int as rev from app.user_state where user_id = any(${[a, b, d]}::uuid[])`).map(({ user_id, rev }) => [user_id, rev]));
  const before = await read();
  await run();
  const after = await read();
  return [a, b, d].map((user) => after.get(user) - before.get(user));
}

describe("chi tiết task", () => {
  it("gồm mọi phần; người tạo Hub và thành viên thường nhận kết quả giống hệt; /work có đúng các số đếm", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub);
    await newTask(a, hub, { title: "khác" });
    const [one, two] = [await item(a, task, "Bước 1"), await item(b, task, "Bước 2")];
    await ok(b, "PATCH", `/hub-checklist/${one.id}`, { done: true });
    const [shared, said, tag] = [await link(b, task), await comment(b, task, " Xem nhé "), await label(a, hub, "Backend")];
    expect((await setLabels(b, task, 1, tag)).status).toBe(200);
    const full = await detail(a, task);
    expect(full).toEqual({
      ...task, version: 2, labelIds: [tag.id], partsDone: 1, partsTotal: 2, linkCount: 1, commentCount: 1, hubId: hub,
      checklist: [{ id: one.id, title: "Bước 1", done: true }, { id: two.id, title: "Bước 2", done: false }],
      links: [shared], files: [], fileCount: 0, comments: [said], history: expect.any(Array),
    });
    expect(said).toEqual({ id: expect.any(String), authorId: b, body: "Xem nhé", createdAt: expect.any(String), editedAt: null, version: 1 });
    expect(full.history.map(({ action }) => action)).toEqual([
      "task_labeled", "comment_added", "link_added", "item_edited", "item_added", "item_added", "task_created"]);
    expect(full.history[0].actor).toEqual({ id: b, name: "Bình" });
    expect(await detail(b, task)).toEqual(full);
    const { tasks, labels } = await work(b, hub);
    expect(tasks[0]).toMatchObject({ labelIds: [tag.id], partsDone: 1, partsTotal: 2, linkCount: 1, commentCount: 1 });
    expect(tasks[1]).toMatchObject({ labelIds: [], partsDone: 0, partsTotal: 0, linkCount: 0, commentCount: 0 });
    expect(labels).toEqual([tag]);
  });

  it("người ngoài, người đã rời, mã lạ và task trong thùng rác đều là cùng một 404; SQL trả 0 dòng", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub);
    const [step, shared, said, tag, goal] = [await item(b, task, "x"), await link(b, task), await comment(b, task), await label(b, hub, "x"),
      await milestone(b, hub, "x", "2027-01-10")];
    await withActor(b, (tx) => leaveHub(tx, hub));
    const none = "00000000-0000-4000-8000-000000000000";
    const tries = (x: (id: string) => string): Parameters<typeof call>[] => [
      ["", "GET", `/hub-tasks/${x(task.id)}`], ["", "GET", `/hubs/${x(hub)}/overview`], ["", "GET", `/hubs/${x(hub)}/work`],
      ["", "POST", `/hub-tasks/${x(task.id)}/comments`, { body: "x" }], ["", "PATCH", `/hub-comments/${x(said.id)}`, { body: "y" }, { version: 1 }],
      ["", "DELETE", `/hub-comments/${x(said.id)}`, undefined, { version: 1 }],
      ["", "POST", `/hub-tasks/${x(task.id)}/links`, { url: "https://a.vn", title: "x" }], ["", "DELETE", `/hub-links/${x(shared.id)}`],
      ["", "POST", `/hub-tasks/${x(task.id)}/checklist`, { title: "x" }], ["", "PATCH", `/hub-checklist/${x(step.id)}`, { done: true }],
      ["", "DELETE", `/hub-checklist/${x(step.id)}`], ["", "PUT", `/hub-tasks/${x(task.id)}/labels`, { labelIds: [] }, { version: 1 }],
      ["", "POST", `/hubs/${x(hub)}/labels`, { name: "y", color: "hub" }], ["", "PATCH", `/hub-labels/${x(tag.id)}`, { name: "y" }, { version: 1 }],
      ["", "DELETE", `/hub-labels/${x(tag.id)}`, undefined, { version: 1 }], ["", "POST", `/hubs/${x(hub)}/milestones`, { title: "y", dueOn: "2027-01-01" }],
      ["", "PATCH", `/milestones/${x(goal.id)}`, { done: true }, { version: 1 }], ["", "DELETE", `/milestones/${x(goal.id)}`, undefined, { version: 1 }],
    ];
    for (const user of [b, d]) {
      const [real, fake] = [tries((id) => id), tries(() => none)];
      for (const i of real.keys()) {
        const [, ...args] = real[i], [, ...same] = fake[i];
        const answer = await call(user, ...args);
        expect(answer, args.slice(0, 2).join(" ")).toMatchObject(NOT_FOUND);
        expect(answer).toEqual(await call(user, ...same));
      }
      for (const table of ["hub_labels", "hub_task_labels", "hub_comments", "hub_task_links", "hub_checklist", "milestones"]) {
        expect(await withActor(user, (tx) => tx`select 1 from app.${tx(table)} where hub_id = ${hub}`)).toHaveLength(0);
      }
    }
    await withActor(a, (tx) => deleteHubTask(tx, task.id, 1));
    expect(await call(a, "GET", `/hub-tasks/${task.id}`)).toMatchObject(NOT_FOUND);
    expect(await call(a, "POST", `/hub-tasks/${task.id}/comments`, { body: "x" })).toMatchObject(NOT_FOUND);
    expect(await call(a, "PATCH", `/hub-checklist/${step.id}`, { done: true })).toMatchObject(NOT_FOUND);
  });
});

describe("bình luận", () => {
  it("chỉ người viết sửa và xóa; xóa thì chữ mất khỏi database; nhật ký không chứa nội dung", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub);
    const said = await comment(b, task, "bí mật một");
    expect(await call(a, "PATCH", `/hub-comments/${said.id}`, { body: "x" }, { version: 1 })).toMatchObject(failure(403, "NOT_AUTHOR"));
    expect(await call(a, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 1 })).toMatchObject(failure(403, "NOT_AUTHOR"));
    const edited: CommentDTO = await ok(b, "PATCH", `/hub-comments/${said.id}`, { body: "bí mật hai" }, { version: 1 });
    expect(edited).toEqual({ ...said, body: "bí mật hai", editedAt: expect.any(String), version: 2 });
    expect(await call(b, "PATCH", `/hub-comments/${said.id}`, { body: "x" }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await call(b, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 1 })).toMatchObject(CONFLICT);
    expect(await bumps(() => ok(b, "PATCH", `/hub-comments/${said.id}`, { body: "bí mật hai" }, { version: 2 }))).toEqual([0, 0, 0]);
    await ok(b, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 2 });
    expect(await call(b, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 3 })).toMatchObject(NOT_FOUND);
    expect(await detail(a, task)).toMatchObject({ comments: [], commentCount: 0, version: 1 });
    expect(await admin`select body, author_id from app.hub_comments where id = ${said.id}`).toEqual([{ body: null, author_id: b }]);
    expect(await withActor(b, (tx) => tx`select 1 from app.hub_comments where id = ${said.id}`)).toHaveLength(0);
    expect(await log(hub)).toEqual(["comment_added", "comment_edited", "comment_deleted"].map((action) => ({ action, diff: { label: "Task" } })));
  });

  it.each([[""], ["   "], ["x".repeat(2001)]])("từ chối nội dung sai", async (body) => {
    const task = await newTask(a, await hubOf(a));
    expect(await call(a, "POST", `/hub-tasks/${task.id}/comments`, { body })).toMatchObject(invalidAt("body"));
  });

  it("báo cho người được giao và người đã bình luận, mỗi người một tin; không báo người viết, người đã rời, người đã xóa bình luận", async () => {
    const hub = await hubOf(a, b, c);
    const task = await newTask(a, hub, { assignees: people(a) });
    await comment(a, task);
    expect([await notices(a, hub), await notices(b, hub)]).toEqual([[], []]);
    const said = await comment(b, task, "nội dung riêng");
    expect(await notices(a, hub)).toEqual(["task_commented"]);
    await comment(c, task);
    expect([await notices(a, hub), await notices(b, hub), await notices(c, hub)]).toEqual([["task_commented", "task_commented"], ["task_commented"], []]);
    const { items: [last] } = await withActor(b, (tx) => listNotifications(tx));
    expect(last).toMatchObject({ kind: "task_commented", hubId: hub, data: { hubName: "Nhóm", taskId: task.id, title: "Task", personName: "Chi" } });
    expect(JSON.stringify(await admin`select data from app.notifications where hub_id = ${hub}`)).not.toContain("nội dung riêng");
    await ok(b, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 1 });
    await withActor(c, (tx) => leaveHub(tx, hub));
    await comment(a, task);
    expect([(await notices(b, hub)).length, (await notices(c, hub)).length]).toEqual([1, 0]);
  });
});

describe("link", () => {
  it.each([
    "javascript:alert(1)", "java\nscript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>1</script>", "file:///etc/passwd", "ftp://a.vn",
    "vbscript:x", "//a.vn", "a.vn", "https://", "", `https://a.vn/${"x".repeat(2000)}`, `https://a.vn/${"đ".repeat(500)}`,
  ])("từ chối %j", async (url) => {
    const task = await newTask(a, await hubOf(a));
    expect(await call(a, "POST", `/hub-tasks/${task.id}/links`, { url, title: "x" })).toMatchObject(invalidAt("url"));
    expect((await detail(a, task)).links).toEqual([]);
  });

  it("nhận http và https, lưu bản đã chuẩn hóa; server không tải link; ai cũng bỏ được; database cũng chặn địa chỉ xấu", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub);
    const fetched = vi.spyOn(globalThis, "fetch");
    expect((await link(a, task, " HTTPS://Figma.com/a b ")).url).toBe("https://figma.com/a%20b");
    const second = await link(a, task, "http://localhost:1/x");
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
    await ok(b, "DELETE", `/hub-links/${second.id}`);
    expect((await detail(b, task)).links.map(({ url }) => url)).toEqual(["https://figma.com/a%20b"]);
    for (const url of ["javascript:alert(1)", "https://a.vn/x y"]) {
      await expect(withActor(a, (tx) => tx`select app.add_hub_link(${task.id}, ${url}, 'x')`)).rejects.toMatchObject({ code: "23514" });
    }
  });
});

describe("việc nhỏ", () => {
  it("mọi thành viên thêm, tick, đổi tên, đổi chỗ, xóa; task không tăng phiên bản; lệnh không đổi gì thì không ai phải tải lại", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { assignees: people(a) });
    const [one, two, three] = [await item(a, task, "1"), await item(a, task, "2"), await item(a, task, "3")];
    const titles = async () => (await detail(a, task)).checklist.map(({ title }) => title).join(" ");
    const patch = (which: Id, body: object) => ok(b, "PATCH", `/hub-checklist/${which.id}`, body);
    expect(await patch(one, { done: true })).toEqual({ id: one.id, title: "1", done: true });
    expect(await bumps(() => patch(one, { done: true }))).toEqual([0, 0, 0]);
    await patch(three, { before: one.id });
    expect(await titles()).toBe("3 1 2");
    expect(await bumps(() => patch(three, { before: one.id }))).toEqual([0, 0, 0]);
    expect(await bumps(() => patch(three, { before: three.id }))).toEqual([0, 0, 0]);
    await ok(b, "DELETE", `/hub-checklist/${one.id}`);
    expect(await bumps(() => patch(two, { before: null }))).toEqual([0, 0, 0]);
    await patch(three, { title: "ba", before: null });
    expect(await titles()).toBe("2 ba");
    await patch(three, { before: two.id });
    await patch(three, { before: one.id }); // đã xóa: về cuối
    expect(await titles()).toBe("2 ba");
    expect((await detail(a, task)).version).toBe(1);
    expect((await log(hub)).slice(3)).toEqual([
      { action: "item_edited", diff: { label: "Task", item: "1", done: { from: false, to: true } } },
      { action: "item_removed", diff: { label: "Task", item: "1" } },
      { action: "item_edited", diff: { label: "Task", item: "ba", title: { from: "3", to: "ba" } } },
    ]);
    expect(await call(a, "PATCH", `/hub-checklist/${two.id}`, {})).toMatchObject(invalidAt("_"));
  });
});

describe("nhãn", () => {
  it("tên không trùng trong Hub, không phân biệt hoa thường; Hub khác thì được", async () => {
    const [hub, other] = [await hubOf(a, b), await hubOf(a)];
    const one = await label(a, hub, " Đồ án ");
    expect(one).toEqual({ id: expect.any(String), name: "Đồ án", color: "tasks", version: 1 });
    expect(await call(b, "POST", `/hubs/${hub}/labels`, { name: "ĐỒ ÁN", color: "hub" })).toMatchObject(invalidAt("name"));
    await label(a, other, "Đồ án");
    const two = await label(b, hub, "Báo cáo");
    expect(await call(b, "PATCH", `/hub-labels/${two.id}`, { name: "đồ án" }, { version: 1 })).toMatchObject(invalidAt("name"));
    expect(await ok(b, "PATCH", `/hub-labels/${one.id}`, { name: "ĐỒ ÁN", color: "ai" }, { version: 1 })).toEqual({ ...one, name: "ĐỒ ÁN", color: "ai", version: 2 });
    expect(await call(a, "PATCH", `/hub-labels/${one.id}`, { name: "x" }, { version: 1 })).toMatchObject(CONFLICT);
    expect((await work(a, hub)).labels.map(({ name }) => name)).toEqual(["Báo cáo", "ĐỒ ÁN"]);
    for (const body of [{ name: "x".repeat(31), color: "hub" }, { name: " ", color: "hub" }]) {
      expect(await call(a, "POST", `/hubs/${hub}/labels`, body)).toMatchObject(invalidAt("name"));
    }
    expect(await call(a, "POST", `/hubs/${hub}/labels`, { name: "x", color: "#fff" })).toMatchObject(invalidAt("color"));
  });

  it("hai người cùng tạo một tên: một người được, người kia được báo", async () => {
    const hub = await hubOf(a, b);
    const answers = await queued((tx) => tx`select 1 from app.hubs where id = ${hub} for update`,
      [a, b].map((user) => () => call(user, "POST", `/hubs/${hub}/labels`, { name: "UI", color: "hub" })));
    expect(answers.map(({ status }) => status)).toEqual([200, 422]);
  });

  it("gắn cả danh sách; nhãn của Hub khác bị từ chối; xóa nhãn thì nó rời mọi task", async () => {
    const [hub, other] = [await hubOf(a, b), await hubOf(a)];
    const task = await newTask(a, hub);
    const [x, y, alien] = [await label(a, hub, "X"), await label(a, hub, "Y"), await label(a, other, "Z")];
    expect((await setLabels(b, task, 1, x, y)).data).toMatchObject({ labelIds: [x.id, y.id].sort(), version: 2 });
    expect(await setLabels(a, task, 1, x)).toMatchObject(CONFLICT);
    expect(await bumps(() => setLabels(a, task, 2, y, x, x))).toEqual([0, 0, 0]);
    expect(await setLabels(a, task, 2, alien)).toMatchObject(invalidAt("labelIds"));
    expect((await setLabels(a, task, 2, x)).data).toMatchObject({ labelIds: [x.id], version: 3 });
    await ok(b, "DELETE", `/hub-labels/${x.id}`, undefined, { version: 1 });
    expect((await detail(a, task)).labelIds).toEqual([]);
    expect(await setLabels(a, task, 3, x)).toMatchObject(invalidAt("labelIds"));
    expect((await log(hub)).slice(2)).toEqual([
      { action: "task_labeled", diff: { label: "Task", added: ["X", "Y"] } },
      { action: "task_labeled", diff: { label: "Task", removed: ["Y"] } },
      { action: "label_deleted", diff: { label: "X" } },
    ]);
  });
});

describe("mốc", () => {
  it("tạo, sửa, đánh dấu xong và bỏ dấu, xóa; xếp theo ngày", async () => {
    const hub = await hubOf(a, b);
    const late = await milestone(a, hub, "Bảo vệ", "2027-03-01");
    const early = await milestone(b, hub, "Nộp đề cương", "2027-01-10");
    expect(early).toEqual({ id: expect.any(String), title: "Nộp đề cương", dueOn: "2027-01-10", doneAt: null, version: 1 });
    expect((await work(b, hub)).milestones).toEqual([early, late]);
    const done: MilestoneDTO = await ok(b, "PATCH", `/milestones/${late.id}`, { done: true, dueOn: "2027-03-02" }, { version: 1 });
    expect(done).toEqual({ ...late, dueOn: "2027-03-02", doneAt: expect.any(String), version: 2 });
    expect(await ok(b, "PATCH", `/milestones/${late.id}`, { done: true }, { version: 2 })).toEqual(done);
    expect(await call(a, "PATCH", `/milestones/${late.id}`, { title: "x" }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await ok(a, "PATCH", `/milestones/${late.id}`, { done: false }, { version: 2 })).toMatchObject({ doneAt: null, version: 3 });
    await ok(a, "DELETE", `/milestones/${late.id}`, undefined, { version: 3 });
    expect((await work(b, hub)).milestones).toEqual([early]);
    expect((await log(hub)).slice(2)).toEqual([
      { action: "milestone_edited", diff: { label: "Bảo vệ", dueOn: { from: "2027-03-01", to: "2027-03-02" }, done: { from: false, to: true } } },
      { action: "milestone_edited", diff: { label: "Bảo vệ", done: { from: true, to: false } } },
      { action: "milestone_deleted", diff: { label: "Bảo vệ" } },
    ]);
    expect(await call(a, "POST", `/hubs/${hub}/milestones`, { title: "x", dueOn: "2027-02-30" })).toMatchObject(invalidAt("dueOn"));
    expect(await call(a, "POST", `/hubs/${hub}/milestones`, { title: "x".repeat(121), dueOn: "2027-02-03" })).toMatchObject(invalidAt("title"));
  });
});

describe("giới hạn", () => {
  it("50 nhãn, 100 mốc mỗi Hub; 20 link, 50 việc nhỏ, 500 bình luận mỗi task; mốc đã xong không tính, bình luận đã xóa vẫn tính", async () => {
    const hub = await hubOf(a);
    const task = await newTask(a, hub);
    await admin`insert into app.hub_labels (hub_id, name, color) select ${hub}, 'N' || n, 'hub' from generate_series(1, 49) n`;
    await admin`insert into app.milestones (hub_id, title, due_on) select ${hub}, 'M' || n, '2027-01-01' from generate_series(1, 99) n`;
    await admin`insert into app.hub_task_links (task_id, hub_id, url, title) select ${task.id}, ${hub}, 'https://a.vn', 'L' from generate_series(1, 19)`;
    await admin`insert into app.hub_checklist (task_id, hub_id, title, rank) select ${task.id}, ${hub}, 'V', n from generate_series(1, 49) n`;
    await admin`insert into app.hub_comments (task_id, hub_id, author_id, body) select ${task.id}, ${hub}, ${a}, 'B' from generate_series(1, 499)`;
    const full = failure(409, "LIST_LIMIT");
    const last = await label(a, hub, "cuối");
    const target = await milestone(a, hub, "cuối", "2027-01-01");
    const [shared, step, said] = [await link(a, task), await item(a, task, "cuối"), await comment(a, task)];
    expect(await call(a, "POST", `/hubs/${hub}/labels`, { name: "x", color: "hub" })).toMatchObject(full);
    expect(await call(a, "POST", `/hubs/${hub}/milestones`, { title: "x", dueOn: "2027-01-01" })).toMatchObject(full);
    expect(await call(a, "POST", `/hub-tasks/${task.id}/links`, { url: "https://a.vn", title: "x" })).toMatchObject(full);
    expect(await call(a, "POST", `/hub-tasks/${task.id}/checklist`, { title: "x" })).toMatchObject(full);
    expect(await call(a, "POST", `/hub-tasks/${task.id}/comments`, { body: "x" })).toMatchObject(full);
    await ok(a, "DELETE", `/hub-labels/${last.id}`, undefined, { version: 1 });
    await ok(a, "DELETE", `/hub-links/${shared.id}`);
    await ok(a, "DELETE", `/hub-checklist/${step.id}`);
    await ok(a, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 1 });
    await ok(a, "PATCH", `/milestones/${target.id}`, { done: true }, { version: 1 });
    await Promise.all([label(a, hub, "mới"), link(a, task), item(a, task, "mới"), milestone(a, hub, "mới", "2027-01-01")]);
    expect(await call(a, "POST", `/hub-tasks/${task.id}/comments`, { body: "x" })).toMatchObject(full);
  });
});

describe("tổng quan", () => {
  const overview = (user: string, hub: string): Promise<OverviewDTO> => ok(user, "GET", `/hubs/${hub}/overview`);
  const ZONE = "Asia/Ho_Chi_Minh";
  const day = (n: number) => addDays(localParts(Date.now(), ZONE).date, n);

  it("Hub trống: mọi số là 0", async () => {
    const hub = await hubOf(a, b);
    expect(await overview(b, hub)).toEqual({
      sprint: null, counts: { total: 0, done: 0, inProgress: 0, review: 0, overdue: 0 },
      load: expect.arrayContaining([a, b].map((userId) => ({ userId, assigned: 0, done: 0, estimatedMin: 0 }))),
      upcoming: [], activity: [expect.objectContaining({ action: "hub_created" })],
    });
  });

  it("đếm task của cả Hub, bỏ thùng rác; phần việc từng người; Sprint đang chạy; 8 dòng nhật ký", async () => {
    const hub = await hubOf(a, b, c);
    const sprint = await withActor(a, async (tx) => {
      await createSprint(tx, hub, { name: "sau", startOn: "2027-01-01", endOn: "2027-01-02" });
      const { id } = await createSprint(tx, hub, { name: "chạy", startOn: "2027-01-01", endOn: "2027-01-02" });
      return startSprint(tx, id);
    });
    const late = await newTask(a, hub, { due: { date: day(-1) }, estimatedMin: 60, assignees: people(a, b) });
    const half = await newTask(a, hub, { estimatedMin: 30, assignees: people(a) });
    const review = await newTask(a, hub, { assignees: people(b) });
    const done = await newTask(a, hub, { due: { date: day(-2) }, estimatedMin: 500, assignees: people(b) });
    const gone = await newTask(a, hub, { due: { date: day(-2) }, estimatedMin: 999, assignees: people(a) });
    await withActor(a, async (tx) => {
      await moveHubTask(tx, late.id, { status: "in_progress" });
      await setPart(tx, half.id, true);
      await deleteHubTask(tx, gone.id, 1);
    });
    await withActor(b, async (tx) => {
      await moveHubTask(tx, review.id, { status: "review" });
      await moveHubTask(tx, done.id, { status: "done" });
    });
    await withActor(c, (tx) => leaveHub(tx, hub));
    const seen = await overview(a, hub);
    expect(seen.sprint).toEqual(sprint);
    expect(seen.counts).toEqual({ total: 4, done: 1, inProgress: 1, review: 1, overdue: 1 });
    expect(seen.load).toHaveLength(2); // Chi đã rời
    expect(seen.load).toEqual(expect.arrayContaining([
      { userId: a, assigned: 2, done: 1, estimatedMin: 60 }, { userId: b, assigned: 3, done: 1, estimatedMin: 60 },
    ]));
    expect(seen.activity).toHaveLength(8);
    expect(seen.activity[0]).toMatchObject({ action: "member_left", actor: { id: c, name: "Chi" } });
    expect(await overview(b, hub)).toEqual(seen);
  });

  it("sắp tới: 14 ngày, chưa xong, gần nhất trước, tối đa 8; mốc đứng sau task cùng ngày", async () => {
    const hub = await hubOf(a);
    const task = (title: string, days: number, time?: string) => newTask(a, hub, { title, due: { date: day(days), time } });
    const [past, first, , edge] = [await task("qua", -1), await task("mai", 1, "08:00"), await task("xa", 15, "00:00"), await task("rìa", 14, "23:59")];
    await milestone(a, hub, "mốc qua", day(-1));
    const [near, end] = [await milestone(a, hub, "mốc mai", day(1)), await milestone(a, hub, "mốc rìa", day(14))];
    await milestone(a, hub, "mốc xa", day(15));
    const met = await milestone(a, hub, "mốc xong", day(2));
    await ok(a, "PATCH", `/milestones/${met.id}`, { done: true }, { version: 1 });
    const finished = await task("xong", 3);
    await withActor(a, (tx) => moveHubTask(tx, finished.id, { status: "done" }));
    expect(past.dueAt).not.toBeNull();
    expect((await overview(a, hub)).upcoming).toEqual([
      { kind: "task", id: first.id, title: "mai", at: first.dueAt }, { kind: "milestone", id: near.id, title: "mốc mai", at: day(1) },
      { kind: "task", id: edge.id, title: "rìa", at: edge.dueAt }, { kind: "milestone", id: end.id, title: "mốc rìa", at: day(14) },
    ]);
    for (let i = 0; i < 6; i++) await task(`T${i}`, 5);
    const { upcoming } = await overview(a, hub);
    expect(upcoming).toHaveLength(8);
    expect(upcoming.slice(0, 2).map(({ title }) => title)).toEqual(["mai", "mốc mai"]);
  });
});

describe("đồng bộ và quyền ghi", () => {
  it("mỗi lệnh tăng sync_rev của mọi thành viên đúng một lần, và không cho ai khác", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { assignees: people(a, b) });
    const once = async <T>(run: () => Promise<T>): Promise<T> => {
      let result!: T;
      expect(await bumps(async () => { result = await run(); })).toEqual([1, 1, 0]);
      return result;
    };
    const tag = await once(() => label(a, hub, "x"));
    await once(() => ok(b, "PATCH", `/hub-labels/${tag.id}`, { name: "y" }, { version: 1 }));
    await once(() => setLabels(b, task, 1, tag));
    await once(() => ok(b, "DELETE", `/hub-labels/${tag.id}`, undefined, { version: 2 }));
    const said = await once(() => comment(a, task));
    await once(() => ok(a, "PATCH", `/hub-comments/${said.id}`, { body: "y" }, { version: 1 }));
    await once(() => ok(a, "DELETE", `/hub-comments/${said.id}`, undefined, { version: 2 }));
    const shared = await once(() => link(b, task));
    await once(() => ok(a, "DELETE", `/hub-links/${shared.id}`));
    const [one, two] = [await once(() => item(a, task, "1")), await once(() => item(b, task, "2"))];
    await once(() => ok(b, "PATCH", `/hub-checklist/${two.id}`, { title: "hai", done: true, before: one.id }));
    await once(() => ok(b, "DELETE", `/hub-checklist/${one.id}`));
    const goal = await once(() => milestone(a, hub, "x", "2027-01-01"));
    await once(() => ok(b, "PATCH", `/milestones/${goal.id}`, { done: true }, { version: 1 }));
    await once(() => ok(b, "DELETE", `/milestones/${goal.id}`, undefined, { version: 2 }));
  });

  it("app_runtime không ghi thẳng được vào bảng nào", async () => {
    const hub = await hubOf(a);
    for (const table of ["hub_avatars", "hub_labels", "hub_task_labels", "hub_comments", "hub_task_links", "hub_checklist", "milestones"]) {
      await expect(withActor(a, (tx) => tx`update app.${tx(table)} set hub_id = hub_id`), table).rejects.toMatchObject({ code: "42501" });
      await expect(withActor(a, (tx) => tx`delete from app.${tx(table)}`), table).rejects.toMatchObject({ code: "42501" });
      await expect(withActor(a, (tx) => tx`insert into app.${tx(table)} (hub_id) values (${hub})`), table).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("task bị xóa hẳn thì bình luận, link, việc nhỏ và nhãn gắn vào nó mất theo", async () => {
    const hub = await hubOf(a);
    const task = await newTask(a, hub);
    await Promise.all([comment(a, task), link(a, task), item(a, task, "x")]);
    await setLabels(a, task, 1, await label(a, hub, "x"));
    await withActor(a, (tx) => deleteHubTask(tx, task.id, 2));
    await admin`update app.hub_tasks set deleted_at = now() - interval '721 hours' where id = ${task.id}`;
    await admin`select app.purge_hub_task(${task.id})`;
    for (const table of ["hub_task_labels", "hub_comments", "hub_task_links", "hub_checklist"]) {
      expect(await admin`select 1 from app.${admin(table)} where hub_id = ${hub}`, table).toHaveLength(0);
    }
    await admin`delete from app.hubs where id = ${hub}`;
    expect(await admin`select 1 from app.hub_labels where hub_id = ${hub}`).toHaveLength(0);
  });
});
