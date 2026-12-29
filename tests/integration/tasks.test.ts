import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as semestersRoute from "@/app/api/v1/semesters/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import * as itemRoute from "@/app/api/v1/tasks/[id]/checklist/[itemId]/route";
import * as checklistRoute from "@/app/api/v1/tasks/[id]/checklist/route";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as transitionRoute from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import type { TaskDTO } from "@/modules/tasks/domain";
import type { detachSubject } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: [RegExp, Partial<Record<string, RouteHandler>>][] = [
  [/^\/semesters$/, semestersRoute],
  [/^\/subjects$/, subjectsRoute],
  [/^\/subjects\/(?<id>[^/]+)$/, subjectRoute],
  [/^\/tasks$/, tasksRoute],
  [/^\/tasks\/(?<id>[^/]+)$/, taskRoute],
  [/^\/tasks\/(?<id>[^/]+)\/transition$/, transitionRoute],
  [/^\/tasks\/(?<id>[^/]+)\/checklist$/, checklistRoute],
  [/^\/tasks\/(?<id>[^/]+)\/checklist\/(?<itemId>[^/]+)$/, itemRoute],
];

let a: string;
let b: string;
const newUser = async () => (await createUser()).id;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

type Options = { version?: number; key?: string };

/** Gọi route thật như `api()` của trình duyệt gọi. */
async function call(user: string, method: string, path: string, body?: unknown, { version, key }: Options = {}) {
  const url = new URL(`http://studyos.test/api/v1${path}`);
  const pathname = path.split("?")[0];
  const [pattern, handlers] = ROUTES.find(([regex]) => regex.test(pathname))!;
  const params = { ...pattern.exec(pathname)!.groups };
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", key ?? randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await actor.run(user, () => handlers[method]!(request, { params: Promise.resolve(params) }));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}

async function ok(...args: Parameters<typeof call>) {
  const { status, data, error } = await call(...args);
  expect({ status, error }).toEqual({ status: 200, error: undefined });
  return data;
}

const newTask = (user = a, fields: object = {}): Promise<TaskDTO> => ok(user, "POST", "/tasks", { title: "Việc", ...fields });
const patch = (user: string, task: TaskDTO, body: object): Promise<TaskDTO> =>
  ok(user, "PATCH", `/tasks/${task.id}`, body, { version: task.version });
/** `displacedBlocks` và `next` chỉ có trong câu trả lời của lệnh chuyển trạng thái; time-blocks.test.ts và repeat.test.ts kiểm tra chúng. */
const move = async (user: string, task: TaskDTO, to: string): Promise<TaskDTO> => {
  const { displacedBlocks, next, ...moved } = await ok(user, "POST", `/tasks/${task.id}/transition`, { to }, { version: task.version });
  expect([displacedBlocks, next]).toEqual([0, null]);
  return moved;
};
const addItem = (user: string, task: TaskDTO, title: string): Promise<TaskDTO> =>
  ok(user, "POST", `/tasks/${task.id}/checklist`, { title });
const list = async (user: string, query = ""): Promise<TaskDTO[]> => (await ok(user, "GET", `/tasks${query}`)).items;
const titles = async (user: string, query = "") => (await list(user, query)).map((task) => task.title).sort();
const newSubject = async (user = a, name = "Toán") =>
  ok(user, "POST", "/subjects", { newSemester: { name: "HK1" }, name, color: "ai" });

const NOT_FOUND = { status: 404, error: { code: "NOT_FOUND" } };
const CONFLICT = { status: 409, error: { code: "VERSION_CONFLICT" } };
const invalidAt = (field: string, message: unknown = expect.any(String)) => ({
  status: 422,
  error: { code: "VALIDATION", details: { fields: { [field]: [message] } } },
});
const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${user}`;
  return row as unknown as { sync: number; plan: number };
};
const setTimezone = (user: string, zone: string) => admin`update app.profiles set timezone = ${zone} where id = ${user}`;

describe("tạo, đọc, sửa, xóa", () => {
  it("chỉ cần tên; phần còn lại có mặc định", async () => {
    const task = await newTask(a, { title: "  Nộp bài  " });
    expect(task).toEqual({
      id: expect.any(String),
      title: "Nộp bài",
      description: null,
      subjectId: null,
      priority: "medium",
      status: "todo",
      dueAt: null,
      estimatedMin: null,
      remainingMin: null,
      splitAllowed: true,
      progressPct: 0,
      completedAt: null,
      repeat: null,
      checklist: [],
      version: 1,
    });
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toEqual(task);
  });

  it("tạo đủ trường, sửa đủ trường, xóa trường, xóa task", async () => {
    const [one, two] = [await newSubject(), await newSubject()];
    const task = await newTask(a, {
      description: " Chương 1 ",
      subjectId: one.id,
      priority: "high",
      due: { date: "2026-12-25", time: "14:30" },
      estimatedMin: 60,
      splitAllowed: false,
    });
    expect(task).toMatchObject({
      description: "Chương 1",
      subjectId: one.id,
      priority: "high",
      dueAt: "2026-12-25T07:30:00.000Z",
      estimatedMin: 60,
      remainingMin: 60,
      splitAllowed: false,
    });
    const change = { title: "Mới", description: "x", subjectId: two.id, priority: "low", splitAllowed: true, progressPct: 40 };
    const edited = await patch(a, task, change);
    expect(edited).toEqual({ ...task, ...change, version: 2 });
    const cleared = await patch(a, edited, { description: " ", subjectId: null, due: null, estimatedMin: null });
    expect(cleared).toEqual({
      ...edited, description: null, subjectId: null, dueAt: null, estimatedMin: null, remainingMin: null, version: 3,
    });
    expect(await ok(a, "DELETE", `/tasks/${task.id}`, undefined, { version: 3 })).toBeNull();
    expect(await call(a, "GET", `/tasks/${task.id}`)).toMatchObject(NOT_FOUND);
    expect((await list(a)).map((t) => t.id)).not.toContain(task.id);
  });

  it("bấm lưu hai lần cùng khóa → một task", async () => {
    const user = await newUser();
    const key = randomUUID();
    const save = () => ok(user, "POST", "/tasks", { title: "Một" }, { key });
    const [first, second] = await Promise.all([save(), save()]);
    expect(second).toEqual(first);
    expect(await list(user)).toHaveLength(1);
  });
});

describe("hạn theo múi giờ trong hồ sơ", () => {
  it("không chọn giờ thì là 23:59 của ngày đó", async () => {
    const user = await newUser();
    expect((await newTask(user, { due: { date: "2026-12-25" } })).dueAt).toBe("2026-12-25T16:59:00.000Z");
    await setTimezone(user, "America/New_York");
    const task = await newTask(user, { due: { date: "2026-12-25" } });
    expect(task.dueAt).toBe("2026-12-26T04:59:00.000Z");
    expect((await patch(user, task, { due: { date: "2026-07-01" } })).dueAt).toBe("2026-07-02T03:59:00.000Z"); // giờ mùa hè
    expect((await patch(user, { ...task, version: 2 }, { due: { date: "2026-07-01", time: "00:00" } })).dueAt).toBe(
      "2026-07-01T04:00:00.000Z",
    );
  });

  it("giờ bị bỏ qua hoặc lặp lại khi đổi giờ mùa ở New York", async () => {
    const user = await newUser();
    await setTimezone(user, "America/New_York");
    const dueAt = async (date: string, time: string) => (await newTask(user, { due: { date, time } })).dueAt;
    expect(await dueAt("2026-03-08", "02:30")).toBe("2026-03-08T07:30:00.000Z"); // không có 02:30, thành 03:30
    expect(await dueAt("2026-11-01", "01:30")).toBe("2026-11-01T06:30:00.000Z"); // có hai lần 01:30, lấy lần sau
  });

  it("nhận ngày đầu và ngày cuối của giới hạn ở mọi múi giờ", async () => {
    const user = await newUser();
    for (const zone of ["Pacific/Kiritimati", "Etc/GMT+12"]) {
      await setTimezone(user, zone);
      for (const due of [{ date: "2000-01-01", time: "00:00" }, { date: "2099-12-31" }]) await newTask(user, { due });
    }
  });
});

describe("thời lượng còn lại", () => {
  it("theo ước lượng, và lấy đúng số nhập tay kể cả khi lớn hơn ước lượng", async () => {
    let task = await newTask();
    const step = async (body: object, estimatedMin: number | null, remainingMin: number | null) => {
      task = await patch(a, task, body);
      expect(task).toMatchObject({ estimatedMin, remainingMin });
    };
    await step({ estimatedMin: 60 }, 60, 60);
    await step({ remainingMin: 20 }, 60, 20);
    await step({ estimatedMin: 90 }, 90, 50);
    await step({ remainingMin: 200 }, 90, 200);
    await step({ title: "Khác" }, 90, 200);
    await step({ estimatedMin: 100, remainingMin: 5 }, 100, 5); // gửi cả hai thì số nhập tay thắng
    await step({ estimatedMin: 10 }, 10, 0);
    await step({ estimatedMin: null }, null, null);
    await step({ estimatedMin: 30 }, 30, 30);
  });

  it("không nhập được thời gian còn lại khi chưa có ước lượng, hay khi vừa xóa ước lượng", async () => {
    const bare = await newTask();
    const estimated = await newTask(a, { estimatedMin: 60 });
    const send = (task: TaskDTO, body: object) => call(a, "PATCH", `/tasks/${task.id}`, body, { version: 1 });
    const message = "Nhập ước lượng trước khi nhập thời gian còn lại.";
    expect(await send(bare, { remainingMin: 5 })).toMatchObject(invalidAt("remainingMin", message));
    expect(await send(estimated, { estimatedMin: null, remainingMin: 5 })).toMatchObject(invalidAt("remainingMin", message));
  });

  it("tăng ước lượng làm số còn lại vượt giới hạn → 422, không phải lỗi 500", async () => {
    const task = await patch(a, await newTask(a, { estimatedMin: 60 }), { remainingMin: 60000 });
    expect(await call(a, "PATCH", `/tasks/${task.id}`, { estimatedMin: 61 }, { version: 2 })).toMatchObject(invalidAt("estimatedMin"));
  });
});

describe("chuyển trạng thái", () => {
  it("hoàn thành giữ tiến độ và thời lượng, ghi giờ server; mở lại trả đúng số cũ", async () => {
    const task = await patch(a, await newTask(a, { estimatedMin: 90 }), { progressPct: 40, remainingMin: 25 });
    const blocked = await move(a, task, "blocked");
    const done = await move(a, blocked, "completed");
    expect(done).toEqual({ ...blocked, status: "completed", completedAt: expect.stringMatching(/Z$/), version: 4 });
    const [{ same }] = await admin`select completed_at = updated_at as same from app.tasks where id = ${task.id}`;
    expect(same).toBe(true); // cùng now() của transaction
    expect(await move(a, done, "todo")).toEqual({ ...task, status: "in_progress", completedAt: null, version: 5 });
  });

  it("tiến độ bằng 0 thì mở lại về todo, dù yêu cầu là in_progress", async () => {
    const done = await move(a, await newTask(), "completed");
    expect(await move(a, done, "in_progress")).toMatchObject({ status: "todo", progressPct: 0, completedAt: null });
  });

  it("sửa task đã xong không đổi trạng thái và giờ hoàn thành", async () => {
    const done = await move(a, await newTask(), "completed");
    expect(await patch(a, done, { title: "Mới" })).toEqual({ ...done, title: "Mới", version: 3 });
  });

  it("chuyển không hợp lệ bị từ chối và không để lại gì", async () => {
    const user = await newUser();
    const done = await move(user, await newTask(user), "completed");
    const before = await revisions(user);
    for (const to of ["blocked", "completed"]) {
      expect(await call(user, "POST", `/tasks/${done.id}/transition`, { to }, { version: 2 })).toMatchObject({
        status: 409,
        error: { code: "INVALID_TRANSITION" },
      });
    }
    expect(await ok(user, "GET", `/tasks/${done.id}`)).toEqual(done);
    expect(await revisions(user)).toEqual(before);
  });

  it("không đổi được trạng thái qua PATCH", async () => {
    const { id } = await newTask();
    expect((await call(a, "PATCH", `/tasks/${id}`, { status: "completed" }, { version: 1 })).status).toBe(422);
    expect(await ok(a, "GET", `/tasks/${id}`)).toMatchObject({ status: "todo", version: 1 });
  });
});

describe("checklist", () => {
  it("thêm, đánh dấu, đổi tên, xóa; mỗi lệnh trả cả task và tăng phiên bản của nó", async () => {
    const task = await newTask();
    await addItem(a, task, " Một ");
    const two = await addItem(a, task, "Hai");
    expect(two).toEqual({
      ...task,
      checklist: [
        { id: expect.any(String), title: "Một", checked: false },
        { id: expect.any(String), title: "Hai", checked: false },
      ],
      version: 3,
    });
    const [first, second] = two.checklist;
    const path = `/tasks/${task.id}/checklist/${first.id}`;
    const ticked = await ok(a, "PATCH", path, { checked: true });
    expect(ticked).toEqual({ ...two, checklist: [{ ...first, checked: true }, second], version: 4 });
    const renamed = await ok(a, "PATCH", path, { title: "Mới" });
    expect(renamed.checklist).toEqual([{ ...first, title: "Mới", checked: true }, second]);
    expect(await ok(a, "PATCH", path, { checked: false })).toMatchObject({ checklist: [{ checked: false }, second] });
    expect(await ok(a, "DELETE", path)).toEqual({ ...two, checklist: [second], version: 7 });
    const readded = await addItem(a, task, "Ba");
    expect(readded.checklist.map((item) => item.title)).toEqual(["Hai", "Ba"]);
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toEqual(readded);
    expect((await list(a)).find((t) => t.id === task.id)).toEqual(readded);
  });

  it("tick nhiều mục cùng lúc: không mục nào bị xung đột hay bị mất", async () => {
    let task = await newTask();
    for (const title of ["1", "2", "3", "4", "5"]) task = await addItem(a, task, title);
    const saved: TaskDTO[] = await Promise.all(
      task.checklist.map((item) => ok(a, "PATCH", `/tasks/${task.id}/checklist/${item.id}`, { checked: true })),
    );
    expect(saved.map((t) => t.version).sort((x, y) => x - y)).toEqual([7, 8, 9, 10, 11]);
    const after = await ok(a, "GET", `/tasks/${task.id}`);
    expect(after.checklist).toEqual(task.checklist.map((item) => ({ ...item, checked: true })));
  });

  it("thêm nhiều mục cùng lúc: mỗi mục một vị trí", async () => {
    const task = await newTask();
    await Promise.all(["1", "2", "3", "4"].map((title) => addItem(a, task, title)));
    const rows = await admin`select position from app.task_checklists where task_id = ${task.id} order by position`;
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3]);
  });

  it("người đang sửa task theo bản cũ bị báo khi checklist đổi ở nơi khác", async () => {
    const task = await newTask();
    await addItem(a, task, "Một");
    expect(await call(a, "PATCH", `/tasks/${task.id}`, { title: "Đè" }, { version: 1 })).toMatchObject(CONFLICT);
  });

  it("mục không có, đã xóa, của task khác, của task đã xóa → 404 và không tăng phiên bản", async () => {
    const [task, other] = [await addItem(a, await newTask(), "Một"), await newTask()];
    const [item] = task.checklist;
    const missing = async (taskId: string, itemId: string) => {
      expect(await call(a, "PATCH", `/tasks/${taskId}/checklist/${itemId}`, { checked: true })).toMatchObject(NOT_FOUND);
      expect(await call(a, "DELETE", `/tasks/${taskId}/checklist/${itemId}`)).toMatchObject(NOT_FOUND);
    };
    await missing(task.id, randomUUID());
    await missing(other.id, item.id);
    expect(await ok(a, "GET", `/tasks/${other.id}`)).toEqual(other);
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toEqual(task);
    await ok(a, "DELETE", `/tasks/${task.id}/checklist/${item.id}`);
    await missing(task.id, item.id);
    const doomed = await addItem(a, other, "x");
    await ok(a, "DELETE", `/tasks/${other.id}`, undefined, { version: 2 });
    await missing(other.id, doomed.checklist[0].id);
    expect(await call(a, "POST", `/tasks/${other.id}/checklist`, { title: "x" })).toMatchObject(NOT_FOUND);
  });

  it("tối đa 100 mục; xóa bớt thì thêm được", async () => {
    const task = await newTask();
    await admin`
      insert into app.task_checklists (task_id, title, position) select ${task.id}, 'x', n from generate_series(0, 99) n`;
    const add = () => call(a, "POST", `/tasks/${task.id}/checklist`, { title: "x" });
    expect(await add()).toMatchObject(invalidAt("_", "Mỗi task có tối đa 100 mục."));
    const { checklist } = await ok(a, "GET", `/tasks/${task.id}`);
    await ok(a, "DELETE", `/tasks/${task.id}/checklist/${checklist[0].id}`);
    expect((await add()).status).toBe(200);
  });
});

describe("danh sách", () => {
  it("Inbox là task chưa có môn và chưa có hạn", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    await newTask(user, { title: "trống" });
    await newTask(user, { title: "có môn", subjectId: subject.id });
    await newTask(user, { title: "có hạn", due: { date: "2026-12-25" } });
    expect(await titles(user, "?inbox=true")).toEqual(["trống"]);
    expect(await titles(user, "?inbox=false")).toHaveLength(3);
    expect(await titles(user, `?subjectId=${subject.id}`)).toEqual(["có môn"]);
  });

  it("lọc theo trạng thái và quá hạn", async () => {
    const user = await newUser();
    const past = { due: { date: "2020-01-01" } };
    await newTask(user, { title: "trễ", ...past });
    await move(user, await newTask(user, { title: "trễ bị chặn", ...past }), "blocked");
    await move(user, await newTask(user, { title: "xong", ...past }), "completed");
    await newTask(user, { title: "còn hạn", due: { date: "2099-01-01" } });
    await newTask(user, { title: "không hạn" });
    expect(await titles(user, "?overdue=true")).toEqual(["trễ", "trễ bị chặn"]);
    expect(await titles(user, "?status=completed")).toEqual(["xong"]);
    expect(await titles(user, "?status=blocked,completed")).toEqual(["trễ bị chặn", "xong"]);
    expect(await titles(user, "?status=todo&overdue=true")).toEqual(["trễ"]);
  });

  it("tìm không dấu, không phân biệt hoa thường, và hiểu %, _ và \\ theo nghĩa đen", async () => {
    const user = await newUser();
    for (const title of ["Toán cao cấp", "Điện tử", "Đạt 100% điểm", "file_a", "fileXa", "c:\\d"]) await newTask(user, { title });
    const find = (q: string) => titles(user, `?q=${encodeURIComponent(q)}`);
    expect(await find("toan")).toEqual(["Toán cao cấp"]);
    expect(await find("TOÁN CAO")).toEqual(["Toán cao cấp"]);
    expect(await find("cấp".normalize("NFD"))).toEqual(["Toán cao cấp"]);
    expect(await find("dien")).toEqual(["Điện tử"]);
    expect(await find("ĐIỆN")).toEqual(["Điện tử"]);
    expect(await find("%")).toEqual(["Đạt 100% điểm"]);
    expect(await find("_")).toEqual(["file_a"]);
    expect(await find("e_a")).toEqual(["file_a"]);
    expect(await find("\\")).toEqual(["c:\\d"]);
    expect(await find("không có")).toEqual([]);
    expect(await find("  ")).toHaveLength(6);
    for (const marks of ["\u0301", "\u0301 \u0323"]) expect(await find(marks)).toEqual([]); // chỉ có dấu rời
  });

  it("đổi tên thì tìm được theo tên mới", async () => {
    const user = await newUser();
    await patch(user, await newTask(user, { title: "Lý" }), { title: "Đồ án" });
    expect(await titles(user, "?q=do an")).toEqual(["Đồ án"]);
    expect(await titles(user, "?q=ly")).toEqual([]);
  });

  it("hạn gần trước, không hạn cuối, mới trước; chia trang không sót, không lặp", async () => {
    const user = await newUser();
    // Đặt created_at bằng tay vì đồng hồ của database ở máy này có lúc lùi. Ba task đầu cùng hạn và cùng lúc tạo.
    const day = { due: { date: "2026-12-25" } };
    const made: Record<string, TaskDTO> = {};
    for (const [title, fields, age] of [
      ["a", day, 1], ["b", day, 1], ["c", day, 1], ["sớm", { due: { date: "2026-12-24" } }, 9], ["cũ", {}, 5], ["mới", {}, 2],
    ] as const) {
      made[title] = await newTask(user, { title, ...fields });
      await admin`update app.tasks set created_at = timestamptz '2026-01-09' - ${age} * interval '1 day' where id = ${made[title].id}`;
    }
    const tied = ["a", "b", "c"].map((title) => made[title].id).sort();
    const expected = [made["sớm"].id, ...tied, made["mới"].id, made["cũ"].id];
    expect((await list(user)).map((task) => task.id)).toEqual(expected);
    const seen: string[] = [];
    let after: string | null = null;
    for (let page = 0; page < 3; page++) {
      const data: { items: TaskDTO[]; nextAfter: string | null } = await ok(
        user, "GET", `/tasks?limit=2${after ? `&after=${after}` : ""}`,
      );
      expect(data.items).toHaveLength(2);
      seen.push(...data.items.map((task) => task.id));
      after = data.nextAfter;
    }
    expect(seen).toEqual(expected);
    expect(after).toBeNull();
  });

  it("mặc định 50 task mỗi trang, tối đa 100", async () => {
    const user = await newUser();
    await admin`insert into app.tasks (owner_id, title) select ${user}, 'x' from generate_series(1, 101)`;
    expect(await list(user)).toHaveLength(50);
    expect(await list(user, "?limit=100")).toHaveLength(100);
  });

  it("vị trí trang là task của người khác → không lộ gì", async () => {
    const { id } = await newTask(b);
    const user = await newUser();
    await newTask(user);
    expect(await ok(user, "GET", `/tasks?after=${id}`)).toEqual({ items: [], nextAfter: null });
  });

  it.each([
    ["limit=0", "limit"], ["limit=101", "limit"], ["limit=abc", "limit"], ["limit=1.5", "limit"],
    ["after=1", "after"], ["subjectId=1", "subjectId"], ["inbox=1", "inbox"], ["overdue=", "overdue"],
    ["status=done", "status.0"], [`q=${"x".repeat(201)}`, "q"],
  ])("?%s → 422", async (query, field) => {
    expect(await call(a, "GET", `/tasks?${query}`)).toMatchObject(invalidAt(field));
  });
});

describe("phiên bản và đồng bộ", () => {
  it("bản cũ → VERSION_CONFLICT; không có, đã xóa hoặc của người khác → NOT_FOUND", async () => {
    const task = await patch(a, await newTask(), { title: "Mới" });
    const path = `/tasks/${task.id}`;
    const writes = [["PATCH", "", { title: "Đè" }], ["DELETE", "", undefined], ["POST", "/transition", { to: "completed" }]] as const;
    for (const [method, suffix, body] of writes) {
      expect(await call(a, method, path + suffix, body, { version: 1 })).toMatchObject(CONFLICT);
      for (const version of [1, 2]) {
        const theirs = await call(b, method, path + suffix, body, { version });
        expect(theirs).toMatchObject(NOT_FOUND);
        expect(theirs).toEqual(await call(b, method, `/tasks/${randomUUID()}${suffix}`, body, { version }));
      }
    }
    expect(await call(b, "GET", path)).toMatchObject(NOT_FOUND);
    expect(await call(b, "POST", `${path}/checklist`, { title: "x" })).toMatchObject(NOT_FOUND);
    expect(await ok(a, "GET", path)).toEqual(task);
    await ok(a, "DELETE", path, undefined, { version: 2 });
    for (const [method, suffix, body] of writes) {
      expect(await call(a, method, path + suffix, body, { version: 3 })).toMatchObject(NOT_FOUND);
    }
  });

  it("hai lệnh đồng thời cùng phiên bản: đúng một lệnh thành công", async () => {
    for (const commands of [
      [["PATCH", "", { title: "Một" }], ["PATCH", "", { title: "Hai" }]],
      [["PATCH", "", { estimatedMin: 5 }], ["DELETE", "", undefined]],
      [["POST", "/transition", { to: "completed" }], ["POST", "/transition", { to: "blocked" }]],
    ] as const) {
      const { id } = await newTask();
      const results = await Promise.all(
        commands.map(([method, suffix, body]) => call(a, method, `/tasks/${id}${suffix}`, body, { version: 1 })),
      );
      const [won, lost] = results.map((r) => r.status).sort();
      expect(won).toBe(200);
      expect([404, 409]).toContain(lost); // 404 khi lệnh xóa thắng
    }
  });

  it("mỗi lệnh ghi tăng sync_rev đúng một; plan_rev chỉ tăng khi lệnh đổi lịch", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    let { sync, plan } = await revisions(user);
    const run = async <T>(label: string, plans: boolean, command: () => Promise<T>): Promise<T> => {
      const result = await command();
      if (plans) plan++;
      expect({ label, ...(await revisions(user)) }).toEqual({ label, sync: ++sync, plan });
      return result;
    };
    const remove = (task: TaskDTO) => ok(user, "DELETE", `/tasks/${task.id}`, undefined, { version: task.version });

    const bare = await run("tạo chỉ có tên", false, () => newTask(user, { priority: "high", subjectId: subject.id }));
    await run("xóa task trơn", false, () => remove(bare));
    const dated = await run("tạo có hạn", true, () => newTask(user, { due: { date: "2026-12-25" } }));
    await run("xóa task có hạn", true, () => remove(dated));
    const estimated = await run("tạo có ước lượng", true, () => newTask(user, { estimatedMin: 5 }));
    await run("xóa task có ước lượng", true, () => remove(estimated));

    let task = await run("tạo", false, () => newTask(user));
    const edits: [object, boolean][] = [
      [{ title: "Mới" }, false],
      [{ description: "x" }, false],
      [{ subjectId: subject.id }, false],
      [{ progressPct: 10 }, false],
      [{ due: { date: "2026-12-25" } }, true],
      [{ due: { date: "2026-12-25", time: "23:59" } }, false], // cùng thời điểm
      [{ estimatedMin: 60 }, true],
      [{ remainingMin: 20 }, true],
      [{ estimatedMin: 60, remainingMin: 20, priority: "medium", splitAllowed: true }, false], // gửi lại giá trị cũ
      [{ priority: "high" }, true],
      [{ splitAllowed: false }, true],
      [{ due: null }, true],
    ];
    for (const [body, plans] of edits) task = await run(JSON.stringify(body), plans, () => patch(user, task, body));
    task = await run("hoàn thành", true, () => move(user, task, "completed"));
    task = await run("mở lại", true, () => move(user, task, "todo"));

    task = await run("thêm mục", false, () => addItem(user, task, "Một"));
    const item = `/tasks/${task.id}/checklist/${task.checklist[0].id}`;
    await run("tick mục", false, () => ok(user, "PATCH", item, { checked: true }));
    await run("xóa mục", false, () => ok(user, "DELETE", item));

    // Lệnh hỏng và lệnh đọc không tăng gì.
    await call(user, "PATCH", `/tasks/${task.id}`, { estimatedMin: 1 }, { version: 1 });
    await call(user, "PATCH", `/tasks/${task.id}`, { subjectId: randomUUID() }, { version: task.version + 2 });
    await call(user, "PATCH", item, { checked: true });
    await list(user);
    await ok(user, "GET", `/tasks/${task.id}`);
    expect(await revisions(user)).toEqual({ sync, plan });
  });

  it("kiểu dữ liệu: hàm cần khóa không nhận transaction chưa qua beginWrite", () => {
    // @ts-expect-error Tx thường thiếu dấu của WriteTx
    const locked: Parameters<typeof detachSubject>[0] = null as unknown as Tx;
    expect(locked).toBeNull();
  });
});

describe("môn học của task", () => {
  it("xóa môn: task vẫn còn, thôi thuộc môn đó, và tăng phiên bản", async () => {
    const user = await newUser();
    const [subject, other] = [await newSubject(user), await newSubject(user)];
    const [task, kept] = [await newTask(user, { subjectId: subject.id }), await newTask(user, { subjectId: other.id })];
    const before = await revisions(user);
    await ok(user, "DELETE", `/subjects/${subject.id}`, undefined, { version: 1 });
    expect(await ok(user, "GET", `/tasks/${task.id}`)).toEqual({ ...task, subjectId: null, version: 2 });
    expect(await ok(user, "GET", `/tasks/${kept.id}`)).toEqual(kept);
    expect(await revisions(user)).toEqual({ sync: before.sync + 1, plan: before.plan });
  });

  it("xóa môn và gắn task vào đó cùng lúc không để lại liên kết tới môn đã xóa", async () => {
    const user = await newUser();
    for (let i = 0; i < 5; i++) {
      const [subject, task] = [await newSubject(user), await newTask(user)];
      const [removed, linked, added] = await Promise.all([
        call(user, "DELETE", `/subjects/${subject.id}`, undefined, { version: 1 }),
        call(user, "PATCH", `/tasks/${task.id}`, { subjectId: subject.id }, { version: 1 }),
        call(user, "POST", "/tasks", { title: "x", subjectId: subject.id }),
      ]);
      expect(removed.status).toBe(200);
      for (const { status } of [linked, added]) expect([200, 422]).toContain(status);
      expect(await list(user, `?subjectId=${subject.id}`)).toEqual([]);
    }
  });

  it("môn của người khác, không có hoặc đã xóa → cùng một lỗi ở subjectId", async () => {
    const [theirs, gone, task] = [await newSubject(b), await newSubject(a), await newTask()];
    await ok(a, "DELETE", `/subjects/${gone.id}`, undefined, { version: 1 });
    for (const subjectId of [theirs.id, gone.id, randomUUID()]) {
      const expected = invalidAt("subjectId", "Không tìm thấy môn học này. Hãy chọn môn khác.");
      expect(await call(a, "POST", "/tasks", { title: "x", subjectId })).toMatchObject(expected);
      expect(await call(a, "PATCH", `/tasks/${task.id}`, { subjectId }, { version: 1 })).toMatchObject(expected);
    }
  });
});

describe("kiểm tra đầu vào", () => {
  it.each([
    [{ title: undefined }, "title", "Nhập tên task."],
    [{ title: "  " }, "title", "Nhập tên task."],
    [{ title: "x".repeat(201) }, "title", "Tên task dài tối đa 200 ký tự."],
    [{ description: "x".repeat(5001) }, "description", "Mô tả dài tối đa 5000 ký tự."],
    [{ subjectId: "abc" }, "subjectId", "Chọn môn học."],
    [{ priority: "urgent" }, "priority", "Chọn mức ưu tiên."],
    [{ due: "2026-12-25" }, "due", "Chọn một ngày hợp lệ."],
    [{ due: { date: "2026-02-30" } }, "due.date", "Chọn một ngày hợp lệ."],
    [{ due: { date: "0026-12-25" } }, "due.date", "Năm phải từ 2000 đến 2099."],
    [{ due: { date: "2026-12-25", time: "24:00" } }, "due.time", "Giờ phải có dạng 14:30."],
    [{ estimatedMin: 0 }, "estimatedMin", "Ước lượng phải là số phút nguyên từ 1 đến 60000."],
    [{ estimatedMin: 1.5 }, "estimatedMin", "Ước lượng phải là số phút nguyên từ 1 đến 60000."],
    [{ estimatedMin: 60001 }, "estimatedMin", "Ước lượng phải là số phút nguyên từ 1 đến 60000."],
    [{ splitAllowed: 1 }, "splitAllowed", "Giá trị chia nhỏ phải là đúng hoặc sai."],
  ])("POST %j → lỗi ở %s", async (fields, field, message) => {
    expect(await call(a, "POST", "/tasks", { title: "Việc", ...fields })).toMatchObject(invalidAt(field, message));
  });

  it("PATCH kiểm tra như tạo, thêm tiến độ và thời gian còn lại; rỗng thì từ chối", async () => {
    const { id } = await newTask(a, { estimatedMin: 5 });
    const edit = (body: object) => call(a, "PATCH", `/tasks/${id}`, body, { version: 1 });
    expect(await edit({ title: null })).toMatchObject(invalidAt("title", "Nhập tên task."));
    for (const progressPct of [-1, 101, 0.5]) expect(await edit({ progressPct })).toMatchObject(invalidAt("progressPct"));
    for (const remainingMin of [-1, 60001, null]) expect(await edit({ remainingMin })).toMatchObject(invalidAt("remainingMin"));
    expect(await edit({})).toMatchObject(invalidAt("_", "Không có thay đổi nào để lưu."));
    expect(await ok(a, "GET", `/tasks/${id}`)).toMatchObject({ version: 1 });
  });

  it("trường lạ đi kèm trường hợp lệ bị từ chối, không bị bỏ qua âm thầm", async () => {
    const task = await addItem(a, await newTask(), "Một");
    const path = `/tasks/${task.id}`;
    const due = { date: "2026-12-25", tz: "UTC" };
    expect(await call(a, "PATCH", path, { title: "Mới", due }, { version: 2 })).toMatchObject(invalidAt("due"));
    for (const [method, url, body, field, key] of [
      ["PATCH", path, { title: "Mới", status: "completed" }, "_", "status"],
      ["POST", "/tasks", { title: "Mới", remainingMin: 5 }, "_", "remainingMin"],
      ["POST", `${path}/transition`, { to: "completed", title: "Mới" }, "_", "title"],
      ["POST", `${path}/checklist`, { title: "Mới", checked: true }, "_", "checked"],
      ["PATCH", `${path}/checklist/${task.checklist[0].id}`, { checked: true, position: 3 }, "_", "position"],
      ["GET", "/tasks?limit=5&subject=x", undefined, "_", "subject"],
    ] as const) {
      expect(await call(a, method, url, body, { version: 2 })).toMatchObject(invalidAt(field, expect.stringContaining(`"${key}"`)));
    }
    expect(await ok(a, "GET", path)).toEqual(task);
  });

  it("transition và checklist", async () => {
    const task = await addItem(a, await newTask(), "Một");
    const item = `/tasks/${task.id}/checklist/${task.checklist[0].id}`;
    expect(await call(a, "POST", `/tasks/${task.id}/transition`, { to: "done" }, { version: 2 })).toMatchObject(invalidAt("to", "Chọn một trạng thái."));
    expect(await call(a, "POST", `/tasks/${task.id}/checklist`, { title: " " })).toMatchObject(invalidAt("title", "Nhập tên mục."));
    expect(await call(a, "PATCH", item, { title: "x".repeat(201) })).toMatchObject(invalidAt("title", "Tên mục dài tối đa 200 ký tự."));
    expect(await call(a, "PATCH", item, { checked: "yes" })).toMatchObject(invalidAt("checked"));
    expect(await call(a, "PATCH", item, {})).toMatchObject(invalidAt("_", "Không có thay đổi nào để lưu."));
  });
});

describe("database tự bảo vệ", () => {
  const FOREIGN_KEY = { code: "23503" };
  const CHECK = { code: "23514" };
  const DENIED = { code: "42501" };
  const as = (user: string, run: (tx: Tx) => Promise<unknown>) => withActor(user, run);

  it("môn của người khác bị khóa ngoại từ chối", async () => {
    const [theirs, mine] = [await newSubject(b), await newTask()];
    await expect(as(a, (tx) => tx`
      insert into app.tasks (owner_id, title, subject_id) values (${a}, 'x', ${theirs.id})`)).rejects.toMatchObject(FOREIGN_KEY);
    await expect(as(a, (tx) => tx`
      update app.tasks set subject_id = ${theirs.id} where id = ${mine.id}`)).rejects.toMatchObject(FOREIGN_KEY);
  });

  it("RLS: không thấy, không sửa, không tạo hộ được task hay checklist của người khác", async () => {
    const theirs = await addItem(b, await newTask(b), "Riêng");
    const mine = await addItem(a, await newTask(a), "Của tôi");
    await as(a, async (tx) => {
      expect(await tx`select 1 from app.tasks where owner_id <> ${a}`).toHaveLength(0);
      expect(await tx`select 1 from app.task_checklists where task_id = ${theirs.id}`).toHaveLength(0);
      expect(await tx`select 1 from app.task_checklists where task_id = ${mine.id}`).toHaveLength(1);
      expect((await tx`update app.tasks set title = 'x' where id = ${theirs.id}`).count).toBe(0);
      expect((await tx`update app.task_checklists set checked = true where task_id = ${theirs.id}`).count).toBe(0);
    });
    await expect(as(a, (tx) => tx`insert into app.tasks (owner_id, title) values (${b}, 'x')`)).rejects.toMatchObject(DENIED);
    await expect(as(a, (tx) => tx`
      insert into app.task_checklists (task_id, title, position) values (${theirs.id}, 'x', 1)`)).rejects.toMatchObject(DENIED);
    expect(await ok(b, "GET", `/tasks/${theirs.id}`)).toEqual(theirs);
  });

  it("app_runtime không xóa hẳn, không đổi chủ, không chuyển mục sang task khác", async () => {
    for (const run of [
      (tx: Tx) => tx`delete from app.tasks`,
      (tx: Tx) => tx`delete from app.task_checklists`,
      (tx: Tx) => tx`update app.tasks set owner_id = ${b}`,
      (tx: Tx) => tx`update app.tasks set hub_id = gen_random_uuid()`,
      (tx: Tx) => tx`update app.task_checklists set task_id = gen_random_uuid()`,
    ]) await expect(as(a, run)).rejects.toMatchObject(DENIED);
  });

  it("chưa có Hub: hub_id phải trống và luôn có chủ, kể cả với quyền cao nhất", async () => {
    await expect(admin`insert into app.tasks (hub_id, title) values (gen_random_uuid(), 'x')`).rejects.toMatchObject(CHECK);
    await expect(admin`insert into app.tasks (owner_id, hub_id, title) values (${a}, gen_random_uuid(), 'x')`).rejects.toMatchObject(CHECK);
    await expect(admin`insert into app.tasks (title) values ('x')`).rejects.toMatchObject(CHECK);
  });

  it.each<Record<string, string | number>>([
    { estimated_min: 5 }, { remaining_min: 5 }, { estimated_min: 0, remaining_min: 0 }, { estimated_min: 60001, remaining_min: 1 },
    { estimated_min: 5, remaining_min: -1 }, { estimated_min: 5, remaining_min: 60001 }, { progress_pct: 101 }, { progress_pct: -1 },
    { status: "completed" }, { status: "done" }, { completed_at: "2026-01-01" }, { priority: "urgent" },
    { title: "" }, { title: " x" }, { title: "x".repeat(201) }, { description: "" }, { description: "x".repeat(5001) },
    { due_at: "0026-12-25" }, { due_at: "2100-01-03" },
  ])("từ chối %j", async (values) => {
    const { id } = await newTask();
    await expect(as(a, (tx) => tx`update app.tasks set ${tx(values)} where id = ${id}`)).rejects.toMatchObject(CHECK);
  });

  it("từ chối tên mục rỗng, thừa khoảng trắng hoặc quá dài", async () => {
    const { id } = await addItem(a, await newTask(), "Một");
    for (const title of ["", " x", "x".repeat(201)]) {
      await expect(as(a, (tx) => tx`update app.task_checklists set title = ${title} where task_id = ${id}`)).rejects.toMatchObject(CHECK);
    }
  });

  it("xóa tài khoản xóa hết task và checklist, kể cả task có môn", async () => {
    const user = await newUser();
    const { id } = await addItem(user, await newTask(user, { subjectId: (await newSubject(user)).id }), "Một");
    await admin`delete from auth.users where id = ${user}`;
    expect(await admin`select 1 from app.tasks where id = ${id}`).toHaveLength(0);
    expect(await admin`select 1 from app.task_checklists where task_id = ${id}`).toHaveLength(0);
  });
});
