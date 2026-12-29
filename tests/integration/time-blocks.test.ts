import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as transitionRoute from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import * as blockRoute from "@/app/api/v1/time-blocks/[id]/route";
import * as blocksRoute from "@/app/api/v1/time-blocks/route";
import type { BlockDTO } from "@/modules/calendar/domain";
import type { hideFutureBlocks } from "@/modules/calendar/service";
import type { TaskDTO } from "@/modules/tasks/domain";
import { type Tx, withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: [RegExp, Partial<Record<string, RouteHandler>>][] = [
  [/^\/tasks$/, tasksRoute],
  [/^\/tasks\/(?<id>[^/]+)$/, taskRoute],
  [/^\/tasks\/(?<id>[^/]+)\/transition$/, transitionRoute],
  [/^\/time-blocks$/, blocksRoute],
  [/^\/time-blocks\/(?<id>[^/]+)$/, blockRoute],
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

/** "2030-01-07 10:00" theo giờ hồ sơ. 2030 luôn là tương lai, 2020 luôn là quá khứ. */
const at = (text: string) => ({ date: text.slice(0, 10), time: text.slice(11) });
const span = (start: string, end: string) => ({ start: at(start), end: at(end) });
/** Ngày 07/01/2030, từ giờ này đến giờ kia. */
const on7 = (start: string, end: string) => span(`2030-01-07 ${start}`, `2030-01-07 ${end}`);
const DAY7 = "from=2030-01-07&to=2030-01-07";

const newTask = (user = a, fields: object = {}): Promise<TaskDTO> => ok(user, "POST", "/tasks", { title: "Việc", ...fields });
const getTask = (user: string, id: string): Promise<TaskDTO> => ok(user, "GET", `/tasks/${id}`);
const move = async (user: string, id: string, to: string): Promise<TaskDTO> =>
  ok(user, "POST", `/tasks/${id}/transition`, { to }, { version: (await getTask(user, id)).version });
const add = (user: string, taskId: string, time: object) => call(user, "POST", "/time-blocks", { taskId, ...time });
const newBlock = async (user: string, taskId: string, time: object): Promise<BlockDTO> =>
  ok(user, "POST", "/time-blocks", { taskId, ...time });
const patch = (user: string, block: BlockDTO, body: object) =>
  call(user, "PATCH", `/time-blocks/${block.id}`, body, { version: block.version });
const get = (user: string, block: BlockDTO): Promise<BlockDTO> => ok(user, "GET", `/time-blocks/${block.id}`);
const list = (user: string, query = DAY7): Promise<BlockDTO[]> => ok(user, "GET", `/time-blocks?${query}`);
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

const failure = (status: number, code: string) => ({ status, error: { code } });
const NOT_FOUND = failure(404, "NOT_FOUND");
const CONFLICT = failure(409, "VERSION_CONFLICT");
const OVERLAP = failure(409, "TIME_BLOCK_OVERLAP");
const LOCKED = failure(409, "TIME_BLOCK_LOCKED");
const COMPLETED = failure(409, "TASK_COMPLETED");
const invalidAt = (field: string, message: unknown = expect.any(String)) => ({
  status: 422,
  error: { code: "VALIDATION", details: { fields: { [field]: [message] } } },
});
const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${user}`;
  return row as unknown as { sync: number; plan: number };
};
const setTimezone = (user: string, zone: string) => admin`update app.profiles set timezone = ${zone} where id = ${user}`;
/** Số cặp phiên đang chiếm chỗ mà chồng nhau; luôn phải là 0. */
const clashes = async (user: string) => {
  const [row] = await admin`
    select count(*)::int as n from app.time_blocks x join app.time_blocks y on x.user_id = y.user_id and x.id < y.id
      and x.start_at < y.end_at and y.start_at < x.end_at
    where x.user_id = ${user} and x.placement = 'placed' and y.placement = 'placed'
      and x.deleted_at is null and y.deleted_at is null`;
  return row.n;
};

/**
 * Giữ khóa `user_state` của người dùng, cho từng lệnh vào hàng chờ theo đúng thứ tự, chạy `meanwhile` rồi mới nhả.
 * Chỉ đếm kết nối đang chờ transaction này, nên lần chạy test khác trên cùng database không ảnh hưởng.
 */
async function queued(user: string, commands: (() => ReturnType<typeof call>)[], meanwhile?: (tx: Tx) => Promise<unknown>) {
  const running: ReturnType<typeof call>[] = [];
  await admin.begin(async (tx) => {
    const [{ pid }] = await tx`select pg_backend_pid() as pid from app.user_state where user_id = ${user} for update`;
    for (const command of commands) {
      running.push(command());
      await vi.waitFor(async () => {
        const [{ waiting }] = await admin`
          with recursive line (pid) as (
            select ${pid}::int
            union
            select a.pid from pg_stat_activity a join line on line.pid = any(pg_blocking_pids(a.pid))
          ) select count(*)::int - 1 as waiting from line`;
        expect(waiting).toBe(running.length);
      }, 4000);
    }
    await meanwhile?.(tx);
  });
  return Promise.all(running);
}

describe("tạo, đọc, sửa, xóa", () => {
  it("giờ theo hồ sơ; dời phiên không đổi hạn hay phiên bản của task", async () => {
    const user = await newUser();
    const task = await newTask(user, { title: "Ôn thi", due: { date: "2030-01-10" } });
    const block = await newBlock(user, task.id, on7("10:00", "11:30"));
    expect(block).toEqual({
      id: expect.any(String),
      taskId: task.id,
      hubTaskId: null,
      hub: null,
      taskTitle: "Ôn thi",
      startAt: "2030-01-07T03:00:00.000Z",
      endAt: "2030-01-07T04:30:00.000Z",
      locked: false,
      displaced: false,
      conflict: null,
      studyPlanId: null,
      studyKind: null,
      version: 1,
    });
    expect(await get(user, block)).toEqual(block);
    expect(await list(user)).toEqual([block]);
    const moved = await patch(user, block, span("2030-01-08 10:00", "2030-01-08 11:30"));
    expect(moved.data).toEqual({ ...block, startAt: "2030-01-08T03:00:00.000Z", endAt: "2030-01-08T04:30:00.000Z", version: 2 });
    expect(await getTask(user, task.id)).toEqual(task);
    const longer = await patch(user, moved.data, { end: at("2030-01-08 12:00") });
    expect(longer.data).toEqual({ ...moved.data, endAt: "2030-01-08T05:00:00.000Z", version: 3 });
    expect(await ok(user, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 3 })).toBeNull();
    expect(await call(user, "GET", `/time-blocks/${block.id}`)).toMatchObject(NOT_FOUND);
    expect(await list(user, "from=2030-01-08&to=2030-01-08")).toEqual([]);
  });

  it("bấm lưu hai lần cùng khóa → một phiên", async () => {
    const user = await newUser();
    const body = { taskId: (await newTask(user)).id, ...on7("10:00", "11:00") };
    const key = randomUUID();
    const save = () => ok(user, "POST", "/time-blocks", body, { key });
    const [first, second] = await Promise.all([save(), save()]);
    expect(second).toEqual(first);
    expect(await list(user)).toHaveLength(1);
  });

  it("hồ sơ ở New York: giờ mùa đông, giờ mùa hè", async () => {
    const user = await newUser();
    await setTimezone(user, "America/New_York");
    const { id } = await newTask(user);
    expect((await newBlock(user, id, on7("10:00", "11:00"))).startAt).toBe("2030-01-07T15:00:00.000Z");
    expect((await newBlock(user, id, span("2030-07-01 10:00", "2030-07-01 11:00"))).startAt).toBe("2030-07-01T14:00:00.000Z");
  });

  it("DEADLINE_MOVED tính theo hạn hiện tại; lưu được và không tự dời", async () => {
    const user = await newUser();
    const task = await newTask(user, { due: { date: "2030-01-06" } });
    const block = await newBlock(user, task.id, on7("10:00", "11:00"));
    expect(block.conflict).toBe("DEADLINE_MOVED");
    const later = await ok(user, "PATCH", `/tasks/${task.id}`, { due: { date: "2030-01-07" } }, { version: 1 });
    expect(await list(user)).toEqual([{ ...block, conflict: null }]);
    await ok(user, "PATCH", `/tasks/${task.id}`, { due: null }, { version: later.version });
    expect(await get(user, block)).toEqual({ ...block, conflict: null });
  });
});

describe("hai phiên không chồng nhau", () => {
  it("chồng thì 409, chạm đầu cuối thì được; người khác không liên quan", async () => {
    const user = await newUser();
    const [one, two] = [await newTask(user), await newTask(user)];
    const block = await newBlock(user, one.id, on7("10:00", "11:00"));
    for (const time of [on7("10:30", "11:30"), on7("09:00", "10:01"), on7("10:15", "10:45"), on7("09:00", "12:00"), on7("10:00", "11:00")]) {
      expect(await add(user, two.id, time)).toMatchObject(OVERLAP);
    }
    const next = await newBlock(user, two.id, on7("11:00", "12:00"));
    await newBlock(user, two.id, on7("09:00", "10:00"));
    expect(await patch(user, next, { start: at("2030-01-07 10:59") })).toMatchObject(OVERLAP);
    expect(await get(user, next)).toEqual(next);
    // Dời một chút, chồng lên chính chỗ cũ của nó.
    expect((await patch(user, next, on7("11:30", "12:30"))).status).toBe(200);
    await ok(user, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 1 });
    await newBlock(user, two.id, on7("10:00", "11:00"));
    await newBlock(b, (await newTask(b)).id, on7("10:00", "11:00"));
  });

  it("hai yêu cầu đồng thời vào cùng giờ: đúng một phiên được lưu", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    for (const hour of ["08", "09", "10", "11"]) {
      const results = await Promise.all([1, 2, 3].map(() => add(user, id, on7(`${hour}:00`, `${hour}:45`))));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    }
    expect(await clashes(user)).toBe(0);
  });

  it("database tự chặn, kể cả khi hai transaction không giữ khóa của beginWrite", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const insert = (tx: Tx) => tx`
      insert into app.time_blocks (user_id, task_id, start_at, end_at)
      values (${user}, ${id}, '2030-01-07 10:00+07', '2030-01-07 11:00+07')`;
    const slow = (tx: Tx) => insert(tx).then(() => tx`select pg_sleep(0.3)`);
    const results = await Promise.allSettled([withActor(user, slow), withActor(user, slow)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    // Hai câu INSERT đúng cùng lúc có thể chờ lẫn nhau, và Postgres hủy một câu bằng lỗi deadlock (40P01).
    // Ứng dụng không gặp việc này vì beginWrite đã xếp hàng các lệnh của một người.
    const lost = results.find((r) => r.status === "rejected")!;
    expect(["23P01", "40P01"]).toContain(lost.reason.code);
    expect(await list(user)).toHaveLength(1);
  });
});

describe("khóa phiên", () => {
  it("phiên khóa không đổi được giờ, kể cả khi mở khóa trong cùng lệnh; mở khóa riêng rồi thì được", async () => {
    const user = await newUser();
    const block = await newBlock(user, (await newTask(user)).id, on7("10:00", "11:00"));
    const locked: BlockDTO = (await patch(user, block, { locked: true })).data;
    expect(locked).toEqual({ ...block, locked: true, version: 2 });
    for (const body of [on7("12:00", "13:00"), { end: at("2030-01-07 12:00") }, { locked: false, ...on7("12:00", "13:00") }]) {
      expect(await patch(user, locked, body)).toMatchObject(LOCKED);
    }
    expect(await get(user, locked)).toEqual(locked);
    // Gửi lại đúng giờ cũ không phải là đổi giờ.
    const same: BlockDTO = (await patch(user, locked, on7("10:00", "11:00"))).data;
    const unlocked: BlockDTO = (await patch(user, same, { locked: false })).data;
    expect(unlocked).toMatchObject({ locked: false, version: 4 });
    expect((await patch(user, unlocked, { locked: true, ...on7("12:00", "13:00") })).data).toMatchObject({
      locked: true, startAt: "2030-01-07T05:00:00.000Z",
    });
  });
});

describe("task xong, mở lại, bị xóa", () => {
  it("xong: phiên tương lai ẩn và nhả chỗ; mở lại: hiện lại đúng giờ, giữ khóa", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const block = (await patch(user, await newBlock(user, task.id, on7("10:00", "11:00")), { locked: true })).data;
    await move(user, task.id, "completed");
    expect(await list(user)).toEqual([]);
    expect(await call(user, "GET", `/time-blocks/${block.id}`)).toMatchObject(NOT_FOUND);
    for (const [method, body] of [["PATCH", { locked: false }], ["DELETE", undefined]] as const) {
      expect(await call(user, method, `/time-blocks/${block.id}`, body, { version: 3 })).toMatchObject(NOT_FOUND);
    }
    const used = await newBlock(user, other.id, on7("10:00", "11:00"));
    await ok(user, "DELETE", `/time-blocks/${used.id}`, undefined, { version: 1 });
    await move(user, task.id, "todo");
    expect(await list(user)).toEqual([{ ...block, version: 4 }]);
  });

  it("mở lại khi giờ cũ đã có phiên khác: phiên kia giữ nguyên, phiên cũ báo displaced, đặt giờ mới được", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const lost = await newBlock(user, task.id, on7("10:00", "11:00"));
    const free = await newBlock(user, task.id, on7("14:00", "15:00"));
    await move(user, task.id, "completed");
    const taken = await newBlock(user, other.id, on7("10:30", "11:30"));
    expect((await move(user, task.id, "todo")).status).toBe("todo");
    const displaced = { ...lost, displaced: true, version: 3 };
    expect(await list(user)).toEqual([displaced, taken, { ...free, version: 3 }]);
    expect(await get(user, taken)).toEqual(taken);

    // Không chiếm chỗ: phiên khác vẫn dùng được 10:00–10:30.
    const early = await newBlock(user, other.id, on7("10:00", "10:30"));
    // Khóa không làm nó hết displaced; đặt giờ còn vướng thì bị từ chối.
    const relocked = (await patch(user, displaced, { locked: true })).data;
    expect(relocked).toEqual({ ...displaced, locked: true, version: 4 });
    const loose = (await patch(user, relocked, { locked: false })).data;
    expect(await patch(user, loose, on7("10:00", "11:00"))).toMatchObject(OVERLAP);
    expect((await patch(user, loose, on7("12:00", "13:00"))).data).toMatchObject({ displaced: false, version: 6 });
    expect(await add(user, other.id, on7("12:30", "13:30"))).toMatchObject(OVERLAP); // lại chiếm chỗ
    expect(ids(await list(user))).toContain(early.id);
    expect(await clashes(user)).toBe(0);
  });

  it("giờ cũ trống trở lại thì đặt lại đúng giờ cũ được", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const block = await newBlock(user, task.id, on7("10:00", "11:00"));
    await move(user, task.id, "completed");
    const taken = await newBlock(user, other.id, on7("10:00", "11:00"));
    await move(user, task.id, "todo");
    await ok(user, "DELETE", `/time-blocks/${taken.id}`, undefined, { version: 1 });
    const back = await patch(user, { ...block, version: 3 }, on7("10:00", "11:00"));
    expect(back.data).toEqual({ ...block, version: 4 });
  });

  it("phiên displaced ẩn khi task lại xong, và vẫn báo khi mở lại; phiên đang có chỗ của cùng task không bị nó đẩy ra", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const lost = await newBlock(user, task.id, on7("10:00", "11:00"));
    await move(user, task.id, "completed");
    const taken = await newBlock(user, other.id, on7("10:00", "11:00"));
    await move(user, task.id, "todo");
    await ok(user, "DELETE", `/time-blocks/${taken.id}`, undefined, { version: 1 });
    const newer = await newBlock(user, task.id, on7("10:30", "11:30")); // cùng task, chồng lên phiên displaced
    await move(user, task.id, "completed");
    expect(await list(user)).toEqual([]);
    expect(await call(user, "GET", `/time-blocks/${lost.id}`)).toMatchObject(NOT_FOUND);
    await move(user, task.id, "todo");
    expect(await list(user)).toEqual([{ ...lost, displaced: true, version: 3 }, { ...newer, version: 3 }]);
  });

  it("phiên đã qua hoặc đang diễn ra là lịch sử: xong và mở lại không đụng tới", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const past = await newBlock(user, id, span("2020-01-07 10:00", "2020-01-07 11:00"));
    const running = await newBlock(user, id, on7("10:00", "11:00"));
    await admin`update app.time_blocks set start_at = now() - interval '1 hour', end_at = now() + interval '1 hour' where id = ${running.id}`;
    const before = [past, await get(user, running)];
    const rows = () => admin`select * from app.time_blocks where user_id = ${user} order by start_at`;
    const stored = await rows();
    await move(user, id, "completed");
    expect([await get(user, past), await get(user, running)]).toEqual(before);
    await move(user, id, "todo");
    expect(await rows()).toEqual(stored);
  });

  it("phiên bị ẩn mà giờ của nó đã trôi qua: vẫn ẩn, mở lại thì về chỗ cũ như chưa từng tick", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const block = await newBlock(user, id, on7("10:00", "11:00"));
    await move(user, id, "completed");
    await admin`update app.time_blocks set start_at = '2020-01-07 10:00+07', end_at = '2020-01-07 11:00+07' where id = ${block.id}`;
    const query = "from=2020-01-07&to=2020-01-07";
    expect(await list(user, query)).toEqual([]);
    await move(user, id, "todo");
    expect(await list(user, query)).toMatchObject([{ id: block.id, displaced: false }]);
  });

  it("các bước chuyển khác không đụng tới phiên", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const block = await newBlock(user, id, on7("10:00", "11:00"));
    for (const to of ["in_progress", "blocked", "todo"]) await move(user, id, to);
    expect(await list(user)).toEqual([block]);
  });

  it("task đã xong: không thêm được phiên, không đổi được giờ phiên cũ; khóa và xóa thì được", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const past = await newBlock(user, id, span("2020-01-07 10:00", "2020-01-07 11:00"));
    await move(user, id, "completed");
    expect(await add(user, id, on7("10:00", "11:00"))).toMatchObject(COMPLETED);
    expect(await patch(user, past, on7("10:00", "11:00"))).toMatchObject(COMPLETED);
    const locked = (await patch(user, past, { locked: true })).data;
    expect(locked).toMatchObject({ locked: true, version: 2 });
    await ok(user, "DELETE", `/time-blocks/${past.id}`, undefined, { version: 2 });
  });

  it.each(["mở lại", "thêm phiên"])("mở lại task và thêm phiên vào giờ cũ cùng lúc, %s tới trước", async (first) => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const old = await newBlock(user, task.id, on7("10:00", "11:00"));
    await move(user, task.id, "completed");
    const reopen = () => call(user, "POST", `/tasks/${task.id}/transition`, { to: "todo" }, { version: 2 });
    const create = () => add(user, other.id, on7("10:00", "11:00"));
    if (first === "mở lại") {
      const [reopened, created] = await queued(user, [reopen, create]);
      expect(reopened).toMatchObject({ status: 200, data: { displacedBlocks: 0 } });
      expect(created).toMatchObject(OVERLAP);
      expect(await list(user)).toEqual([{ ...old, version: 3 }]);
    } else {
      const [created, reopened] = await queued(user, [create, reopen]);
      expect(created.status).toBe(200);
      expect(reopened).toMatchObject({ status: 200, data: { displacedBlocks: 1 } });
      const blocks = await list(user);
      expect(blocks).toHaveLength(2);
      expect(blocks).toEqual(expect.arrayContaining([created.data, { ...old, displaced: true, version: 3 }]));
    }
    expect(await clashes(user)).toBe(0);
  });

  it("hoàn thành task và dời phiên đã qua của nó tới tương lai cùng lúc: không để lại phiên tương lai của task đã xong", async () => {
    const user = await newUser();
    for (let i = 10; i < 16; i++) {
      const { id } = await newTask(user);
      const past = await newBlock(user, id, span(`2020-01-${i} 10:00`, `2020-01-${i} 11:00`));
      const [done] = await Promise.all([
        call(user, "POST", `/tasks/${id}/transition`, { to: "completed" }, { version: 1 }),
        patch(user, past, span(`2030-01-${i} 10:00`, `2030-01-${i} 11:00`)),
      ]);
      expect(done.status).toBe(200);
    }
    expect(await list(user, "from=2030-01-10&to=2030-01-16")).toEqual([]);
  });

  it("xong sớm: rút ngắn phiên đang diễn ra của task đã xong thì phần còn lại dùng được; chỉ giờ kết thúc được sớm lên", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const fresh = await newBlock(user, task.id, on7("10:00", "12:00"));
    // Đã bắt đầu một giờ trước, còn một giờ nữa. Làm tròn phút vì API chỉ nhận đến phút.
    await admin`update app.time_blocks set start_at = date_trunc('minute', now()) - interval '1 hour',
      end_at = date_trunc('minute', now()) + interval '1 hour' where id = ${fresh.id}`;
    const running = await get(user, fresh);
    await move(user, task.id, "completed");
    const local = (iso: string, minutes = 0) => {
      const zoned = Temporal.Instant.from(iso).add({ minutes }).toZonedDateTimeISO("Asia/Ho_Chi_Minh");
      return { date: String(zoned.toPlainDate()), time: String(zoned.toPlainTime()).slice(0, 5) };
    };
    const { startAt, endAt } = running;
    const outside = [
      { end: local(endAt, 1) },
      { start: local(startAt, -1) },
      { start: local(startAt, -1), end: local(endAt, -30) },
      { start: local(endAt, 60), end: local(endAt, 90) },
      { start: local(startAt, 1) },
      { start: local(endAt, -30) }, // sẽ thành phiên tương lai của task đã xong
    ];
    for (const body of outside) expect(await patch(user, running, body)).toMatchObject(COMPLETED);
    const locked = (await patch(user, running, { locked: true })).data;
    expect(await patch(user, locked, { end: local(endAt, -50) })).toMatchObject(LOCKED);
    const loose = (await patch(user, locked, { locked: false })).data;
    expect((await patch(user, loose, { end: local(endAt, -50) })).data).toMatchObject({ startAt, version: 4 });
    const freed = await newBlock(user, other.id, { start: local(endAt, -50), end: local(endAt) });
    expect(freed.endAt).toBe(endAt);
  });

  it("phiên displaced xóa được; câu trả lời mở lại đếm mọi phiên chưa có chỗ của task", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const [one, two] = [await newBlock(user, task.id, on7("10:00", "11:00")), await newBlock(user, task.id, on7("12:00", "13:00"))];
    const reopen = async () => (await ok(user, "POST", `/tasks/${task.id}/transition`, { to: "todo" }, {
      version: (await getTask(user, task.id)).version,
    })).displacedBlocks;
    await move(user, task.id, "completed");
    const taken = await newBlock(user, other.id, on7("10:00", "11:00"));
    expect(await reopen()).toBe(1);
    await move(user, task.id, "completed");
    await newBlock(user, other.id, on7("12:00", "13:00"));
    expect(await reopen()).toBe(2); // một phiên từ lần trước, một phiên mới
    const { version } = await get(user, one);
    await ok(user, "DELETE", `/time-blocks/${one.id}`, undefined, { version });
    expect(await call(user, "GET", `/time-blocks/${one.id}`)).toMatchObject(NOT_FOUND);
    expect(ids(await list(user))).toEqual(expect.arrayContaining([taken.id, two.id]));
    expect(await list(user)).toHaveLength(3);
    expect(await getTask(user, task.id)).not.toHaveProperty("displacedBlocks");
  });

  it("xóa task: mọi phiên của nó cũng bị xóa mềm, cả phiên đã qua, và nhả chỗ", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const blocks = [
      await newBlock(user, task.id, span("2020-01-07 10:00", "2020-01-07 11:00")),
      await newBlock(user, task.id, on7("10:00", "11:00")),
    ];
    const kept = await newBlock(user, other.id, on7("12:00", "13:00"));
    await ok(user, "DELETE", `/tasks/${task.id}`, undefined, { version: 1 });
    for (const block of blocks) expect(await call(user, "GET", `/time-blocks/${block.id}`)).toMatchObject(NOT_FOUND);
    expect(await list(user)).toEqual([kept]);
    await newBlock(user, other.id, on7("10:00", "11:00"));
    const [{ same }] = await admin`
      select bool_and(b.deleted_at = t.deleted_at) as same from app.time_blocks b join app.tasks t on t.id = b.task_id
      where t.id = ${task.id}`;
    expect(same).toBe(true);
  });

  it("xóa task và thêm phiên cho nó cùng lúc: không để lại phiên mồ côi", async () => {
    const user = await newUser();
    for (let i = 0; i < 6; i++) {
      const { id } = await newTask(user);
      const [removed, added] = await Promise.all([
        call(user, "DELETE", `/tasks/${id}`, undefined, { version: 1 }),
        add(user, id, on7("10:00", "11:00")),
      ]);
      expect([200, 409]).toContain(removed.status); // 409: phiên được thêm giữa chừng, tải lại rồi xóa
      expect([200, 422]).toContain(added.status);
      if (removed.status === 409) await ok(user, "DELETE", `/tasks/${id}`, undefined, { version: 1 });
      expect(await list(user)).toEqual([]);
    }
  });
});

describe("danh sách theo khoảng ngày", () => {
  it("lấy phiên chạm vào khoảng, tính theo ngày trong hồ sơ, xếp theo giờ bắt đầu", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const night = await newBlock(user, id, span("2030-01-07 23:00", "2030-01-08 01:00"));
    const morning = await newBlock(user, id, on7("00:00", "01:00"));
    await newBlock(user, id, span("2030-01-06 23:00", "2030-01-07 00:00")); // chỉ chạm ranh giới
    expect(ids(await list(user))).toEqual([morning.id, night.id]);
    expect(ids(await list(user, "from=2030-01-08&to=2030-01-08"))).toEqual([night.id]);
    expect(await list(user, "from=2030-01-09&to=2030-01-15")).toEqual([]);
    expect(ids(await list(user, "from=2030-01-07&to=2030-01-13"))).toEqual([morning.id, night.id]);
    // 00:00 ngày 7 ở Việt Nam là 12:00 ngày 6 ở New York.
    await setTimezone(user, "America/New_York");
    expect(ids(await list(user))).toEqual([night.id]);
  });

  it("phiên 24 giờ chỉ thò vào khoảng một phút vẫn được lấy", async () => {
    const user = await newUser();
    const long = await newBlock(user, (await newTask(user)).id, span("2030-01-06 00:01", "2030-01-07 00:01"));
    expect(ids(await list(user))).toEqual([long.id]);
  });

  it.each([
    ["", "from"],
    ["from=2030-01-07&to=07/01/2030", "to"],
    ["from=2030-01-08&to=2030-01-07", "to"],
    ["from=2030-01-01&to=2030-02-12", "to"], // 43 ngày
    ["from=2030-01-01&to=2030-01-02&tz=UTC", "_"],
  ])("?%s → 422 ở %s", async (query, field) => {
    const { status, error } = await call(a, "GET", `/time-blocks?${query}`);
    expect({ status, fields: Object.keys(error.details.fields) }).toMatchObject({ status: 422, fields: expect.arrayContaining([field]) });
  });

  it("nhận đúng 42 ngày", async () => {
    await list(a, "from=2030-01-01&to=2030-02-11");
  });
});

describe("phiên bản và đồng bộ", () => {
  it("bản cũ → VERSION_CONFLICT; không có, đã xóa hoặc của người khác → NOT_FOUND", async () => {
    const user = await newUser();
    const first = await newBlock(user, (await newTask(user)).id, on7("10:00", "11:00"));
    const block = (await patch(user, first, { locked: true })).data;
    const path = `/time-blocks/${block.id}`;
    for (const [method, body] of [["PATCH", { locked: false }], ["DELETE", undefined]] as const) {
      expect(await call(user, method, path, body, { version: 1 })).toMatchObject(CONFLICT);
      const theirs = await call(b, method, path, body, { version: 2 });
      expect(theirs).toMatchObject(NOT_FOUND);
      expect(theirs).toEqual(await call(b, method, `/time-blocks/${randomUUID()}`, body, { version: 2 }));
    }
    expect(await call(b, "GET", path)).toMatchObject(NOT_FOUND);
    expect(await list(b)).not.toContainEqual(expect.objectContaining({ id: block.id }));
    await ok(user, "DELETE", path, undefined, { version: 2 });
    for (const [method, body] of [["PATCH", { locked: false }], ["DELETE", undefined]] as const) {
      expect(await call(user, method, path, body, { version: 3 })).toMatchObject(NOT_FOUND);
    }
  });

  it("hai lệnh đồng thời cùng phiên bản: đúng một lệnh thành công", async () => {
    const user = await newUser();
    const block = await newBlock(user, (await newTask(user)).id, on7("10:00", "11:00"));
    const results = await Promise.all([patch(user, block, on7("12:00", "13:00")), patch(user, block, on7("14:00", "15:00"))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("mỗi lệnh ghi phiên tăng sync_rev và plan_rev đúng một; lệnh hỏng và lệnh đọc không tăng gì", async () => {
    const user = await newUser();
    const [task, bare] = [await newTask(user), await newTask(user)];
    let { sync, plan } = await revisions(user);
    const run = async <T>(label: string, command: () => Promise<T>): Promise<T> => {
      const result = await command();
      expect({ label, ...(await revisions(user)) }).toEqual({ label, sync: ++sync, plan: ++plan });
      return result;
    };
    const block = await run("tạo", () => newBlock(user, task.id, on7("10:00", "11:00")));
    await run("dời", () => patch(user, block, on7("11:00", "12:00")));
    await run("khóa", () => patch(user, { ...block, version: 2 }, { locked: true }));
    await call(user, "PATCH", `/time-blocks/${block.id}`, { locked: false }, { version: 1 });
    await patch(user, { ...block, version: 3 }, on7("13:00", "14:00"));
    await add(user, bare.id, on7("11:00", "12:00"));
    await add(user, randomUUID(), on7("15:00", "16:00"));
    await list(user);
    await get(user, block);
    expect(await revisions(user)).toEqual({ sync, plan });
    await run("xóa", () => ok(user, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 3 }));
    // Task không có hạn hay ước lượng, nhưng xóa nó là xóa cả phiên trên lịch.
    await run("tạo cho task trơn", () => newBlock(user, bare.id, on7("10:00", "11:00")));
    await run("xóa task trơn có phiên", () => ok(user, "DELETE", `/tasks/${bare.id}`, undefined, { version: 1 }));
  });

  it("phiên được thêm giữa lúc đang xóa task trơn → 409, không xóa phiên mà quên tăng plan_rev", async () => {
    const user = await newUser();
    const { id } = await newTask(user);
    const remove = () => call(user, "DELETE", `/tasks/${id}`, undefined, { version: 1 });
    const [removed] = await queued(user, [remove], (tx) => tx`
      insert into app.time_blocks (user_id, task_id, start_at, end_at)
      values (${user}, ${id}, '2030-01-07 10:00+07', '2030-01-07 11:00+07')`);
    expect(removed).toMatchObject(CONFLICT);
    expect(await list(user)).toHaveLength(1);
    await ok(user, "DELETE", `/tasks/${id}`, undefined, { version: 1 });
  });

  it("kiểu dữ liệu: hàm cần khóa không nhận transaction chưa qua beginWrite", () => {
    // @ts-expect-error Tx thường thiếu dấu của WriteTx
    const locked: Parameters<typeof hideFutureBlocks>[0] = null as unknown as Tx;
    expect(locked).toBeNull();
  });
});

describe("kiểm tra đầu vào", () => {
  const valid = on7("10:00", "11:00");
  it.each([
    [{ taskId: "abc" }, "taskId", "Chọn task."],
    [{ start: undefined }, "start", "Chọn ngày và giờ."],
    [{ start: { date: "2030-01-07" } }, "start.time", "Giờ phải có dạng 14:30."],
    [{ start: { date: "2030-02-30", time: "10:00" } }, "start.date", "Chọn một ngày hợp lệ."],
    [{ end: { date: "2100-01-01", time: "10:00" } }, "end.date", "Năm phải từ 2000 đến 2099."],
    [on7("10:00", "10:00"), "end", "Giờ kết thúc phải sau giờ bắt đầu."],
    [on7("10:00", "09:00"), "end", "Giờ kết thúc phải sau giờ bắt đầu."],
    [span("2030-01-07 10:00", "2030-01-08 10:01"), "end", "Mỗi phiên dài tối đa 24 giờ."],
    [{ locked: true }, "_", expect.stringContaining('"locked"')],
  ])("POST %j → lỗi ở %s", async (fields, field, message) => {
    const { id } = await newTask();
    expect(await call(a, "POST", "/time-blocks", { taskId: id, ...valid, ...fields })).toMatchObject(invalidAt(field, message));
  });

  it("PATCH kiểm tra như tạo; rỗng và trường lạ bị từ chối; không chuyển được sang task khác", async () => {
    const user = await newUser();
    const [task, other] = [await newTask(user), await newTask(user)];
    const block = await newBlock(user, task.id, valid);
    expect(await patch(user, block, {})).toMatchObject(invalidAt("_", "Không có thay đổi nào để lưu."));
    expect(await patch(user, block, { locked: true, taskId: other.id })).toMatchObject(invalidAt("_", expect.stringContaining('"taskId"')));
    expect(await patch(user, block, { locked: "yes" })).toMatchObject(invalidAt("locked"));
    expect(await patch(user, block, { start: at("2030-01-07 11:00") })).toMatchObject(invalidAt("end"));
    expect(await patch(user, block, { end: at("2030-01-08 10:01") })).toMatchObject(invalidAt("end"));
    expect(await get(user, block)).toEqual(block);
  });

  it("đúng 24 giờ thì được", async () => {
    const user = await newUser();
    await newBlock(user, (await newTask(user)).id, span("2030-01-07 10:00", "2030-01-08 10:00"));
  });

  it("task của người khác, không có hoặc đã xóa → cùng một lỗi ở taskId", async () => {
    const [theirs, gone] = [await newTask(b), await newTask(a)];
    await ok(a, "DELETE", `/tasks/${gone.id}`, undefined, { version: 1 });
    for (const id of [theirs.id, gone.id, randomUUID()]) {
      expect(await add(a, id, valid)).toMatchObject(invalidAt("taskId", "Không tìm thấy task này. Hãy chọn task khác."));
    }
  });
});

describe("database tự bảo vệ", () => {
  const as = (user: string, run: (tx: Tx) => Promise<unknown>) => withActor(user, run);

  it("task của người khác bị khóa ngoại từ chối", async () => {
    const theirs = await newTask(b);
    await expect(as(a, (tx) => tx`
      insert into app.time_blocks (user_id, task_id, start_at, end_at)
      values (${a}, ${theirs.id}, '2030-05-01', '2030-05-01 01:00')`)).rejects.toMatchObject({ code: "23503" });
  });

  it("RLS và quyền: không thấy, không sửa, không tạo hộ; không xóa hẳn, không đổi chủ hay task", async () => {
    const [x, y] = [await newUser(), await newUser()];
    const task = await newTask(y);
    const theirs = await newBlock(y, task.id, on7("10:00", "11:00"));
    await newBlock(x, (await newTask(x)).id, on7("10:00", "11:00"));
    await as(x, async (tx) => {
      expect(await tx`select 1 from app.time_blocks`).toHaveLength(1);
      expect((await tx`update app.time_blocks set locked = true where id = ${theirs.id}`).count).toBe(0);
    });
    for (const run of [
      (tx: Tx) => tx`
        insert into app.time_blocks (user_id, task_id, start_at, end_at) values (${y}, ${task.id}, '2030-05-01', '2030-05-01 01:00')`,
      (tx: Tx) => tx`delete from app.time_blocks`,
      (tx: Tx) => tx`update app.time_blocks set user_id = ${y}`,
      (tx: Tx) => tx`update app.time_blocks set task_id = ${task.id}`,
    ]) await expect(as(x, run)).rejects.toMatchObject({ code: "42501" });
    expect(await get(y, theirs)).toEqual(theirs);
  });

  it.each([
    { end_at: "2030-01-07T03:00:00Z" }, // bằng giờ bắt đầu
    { end_at: "2030-01-07T02:00:00Z" },
    { end_at: "2030-01-08T03:00:01Z" },
    { start_at: "0026-01-01T00:00:00Z", end_at: "0026-01-01T01:00:00Z" },
    { start_at: "2100-01-02T00:00:00Z", end_at: "2100-01-02T01:00:00Z" },
    { placement: "gone" },
  ])("từ chối %j", async (values) => {
    const user = await newUser();
    const { id } = await newBlock(user, (await newTask(user)).id, on7("10:00", "11:00"));
    await expect(as(user, (tx) => tx`update app.time_blocks set ${tx(values)} where id = ${id}`)).rejects.toMatchObject({ code: "23514" });
  });

  it("xóa tài khoản xóa hết phiên", async () => {
    const user = await newUser();
    const { id } = await newBlock(user, (await newTask(user)).id, on7("10:00", "11:00"));
    await admin`delete from auth.users where id = ${user}`;
    expect(await admin`select 1 from app.time_blocks where id = ${id}`).toHaveLength(0);
  });
});
