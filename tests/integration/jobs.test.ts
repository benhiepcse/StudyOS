import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EVERY_MINUTE, JOBS } from "@/jobs";
import { POST } from "@/app/api/internal/jobs/route";
import { withActor } from "@/shared/db/client";
import { withWorker } from "@/shared/db/worker";
import { type JobHandler, kickJobs, runDueJobs, runMinute } from "@/shared/jobs/runner";
import { admin, cleanup, createUser, localEnv } from "./helpers";

// Ngoài một yêu cầu của Next thì dùng after() thật; trong test "sau câu trả lời" thì giữ việc lại để chạy tay.
const later = vi.hoisted(() => ({ tasks: null as (() => Promise<void>)[] | null }));
vi.mock("next/server", async (original) => {
  const real = await original<typeof import("next/server")>();
  return { ...real, after: (task: () => Promise<void>) => (later.tasks ? later.tasks.push(task) : real.after(task)) };
});

const DENIED = { code: "42501" };
/** Riêng cho lần chạy này: database dùng chung nên test chỉ được đụng vào job của mình. */
const TYPE = `test_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const LONG_AGO = "2000-01-01T00:00:00Z";
const BATCH = 5;

type Job = { id: string; state: string; attempts: number; last_error: string | null; wait: number | null };
const workerUrl = localEnv("WORKER_DATABASE_URL");

const add = async (dedup: string = randomUUID(), payload: Record<string, string> = {}, runAt = LONG_AGO) => {
  await admin`select app.add_job(${TYPE}, ${dedup}, ${admin.json(payload)}, ${runAt})`;
  const [job] = await admin`select id from app.jobs where job_type = ${TYPE} and dedup_key = ${dedup}`;
  return job.id as string;
};
const addBatch = async (n = BATCH) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(await add(randomUUID(), { n: String(i) }));
  return ids;
};
/** `wait`: số phút từ lúc cập nhật đến lần chạy sau. */
const read = async (id: string) => {
  const [job] = await admin<Job[]>`
    select id, state, attempts, last_error, round(extract(epoch from run_at - updated_at) / 60)::int as wait from app.jobs where id = ${id}`;
  return job;
};
const claim = (limit: number, types = [TYPE]) =>
  withWorker((tx) => tx<{ id: string; job_type: string; payload: Record<string, string>; attempt: number }[]>`
    select * from app.claim_jobs(${limit}, ${types})`);
const finish = (id: string, attempt: number, ok: boolean, code: string | null = null) =>
  withWorker((tx) => tx`select app.finish_job(${id}, ${attempt}, ${ok}, ${code})`);
const makeDue = (id: string) => admin`update app.jobs set run_at = ${LONG_AGO} where id = ${id}`;
const expireLease = (id: string) => admin`update app.jobs set lease_until = now() - interval '1 second' where id = ${id}`;

let handler: ReturnType<typeof vi.fn<JobHandler>>;
let errorLog: ReturnType<typeof vi.spyOn>;
let user: string;
beforeAll(async () => {
  user = (await createUser()).id;
});
beforeEach(() => {
  handler = vi.fn<JobHandler>(async () => {});
  for (const type of Object.keys(JOBS)) delete JOBS[type]; // không chạy job thật có trong database này
  JOBS[TYPE] = handler;
  // Lời nhắc thật sẽ gửi cho mọi tài khoản trong database dùng chung này. Test không được chạy nó; reminders.test.ts thử riêng.
  for (const name of Object.keys(EVERY_MINUTE)) delete EVERY_MINUTE[name];
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  later.tasks = null;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await admin`delete from app.jobs where job_type = ${TYPE}`;
});
afterAll(cleanup);

describe("hàng đợi trong database", () => {
  it("job trùng khóa chỉ có một, và giữ nội dung của lần đầu", async () => {
    const id = await add("một", { a: "1" });
    expect(await add("một", { a: "2" })).toBe(id);
    expect(await admin`select payload from app.jobs where job_type = ${TYPE}`).toMatchObject([{ payload: { a: "1" } }]);
  });

  it("transaction hoàn tác thì job cũng mất", async () => {
    const undo = new Error("hoàn tác");
    await expect(admin.begin(async (tx) => {
      await tx`select app.add_job(${TYPE}, 'x', '{}', now())`;
      throw undo;
    })).rejects.toBe(undo);
    expect(await admin`select 1 from app.jobs where job_type = ${TYPE}`).toHaveLength(0);
  });

  it("hai lần nhận chồng nhau không trùng job, và không chờ nhau", async () => {
    const ids = await addBatch(4);
    const [first, second] = await withWorker(async (tx) => {
      const mine = await tx`select id from app.claim_jobs(2, ${[TYPE]})`;
      return [mine, await claim(2)]; // lần đầu còn đang giữ khóa dòng
    });
    expect([...first, ...second].map((job) => job.id).sort()).toEqual(ids.sort());
  });

  it("job chưa đến giờ không được nhận", async () => {
    const id = await add("sau", {}, new Date(Date.now() + 3_600_000).toISOString());
    await addBatch(1);
    expect((await claim(1)).map((job) => job.id)).not.toContain(id);
    expect(await read(id)).toMatchObject({ state: "queued", attempts: 0 });
  });

  it("job đang giữ thì không ai nhận; quá 5 phút thì được nhận lại", async () => {
    const id = await add("giữ", { a: "1" });
    expect(await claim(1)).toEqual([{ id, job_type: TYPE, payload: { a: "1" }, attempt: 1 }]);
    const [{ lease }] = await admin`
      select round(extract(epoch from lease_until - updated_at))::int as lease from app.jobs where id = ${id}`;
    expect(lease).toBe(300);
    const [other] = await addBatch(1);
    expect((await claim(1)).map((job) => job.id)).toEqual([other]);
    await expireLease(id);
    expect((await claim(1)).map((job) => job.id)).toEqual([id]);
    expect(await read(id)).toMatchObject({ state: "running", attempts: 2 });
  });

  it("lỗi thì thử lại sau 1, 5, 25, 25 phút; lần thứ 5 lỗi thì dừng hẳn", async () => {
    const id = await add();
    for (const [i, wait] of [1, 5, 25, 25].entries()) {
      expect((await claim(1)).map((job) => job.id)).toEqual([id]);
      await finish(id, i + 1, false, "ECONNREFUSED");
      expect(await read(id)).toMatchObject({ state: "queued", attempts: i + 1, wait, last_error: "ECONNREFUSED" });
      await makeDue(id);
    }
    await claim(1);
    await finish(id, 5, false, "ETIMEDOUT");
    await makeDue(id);
    const [other] = await addBatch(1);
    expect((await claim(1)).map((job) => job.id)).toEqual([other]);
    expect(await read(id)).toMatchObject({ state: "failed", attempts: 5, last_error: "ETIMEDOUT" });
  });

  it("tiến trình chết giữa chừng cả 5 lần thì job cũng dừng hẳn", async () => {
    const id = await add();
    for (let i = 0; i < 5; i++) {
      expect((await claim(1)).map((job) => job.id)).toEqual([id]);
      await expireLease(id);
    }
    const [other] = await addBatch(1);
    expect((await claim(1)).map((job) => job.id)).toEqual([other]);
    expect(await read(id)).toMatchObject({ state: "failed", attempts: 5, last_error: "LEASE_EXPIRED" });
  });

  it.each([true, false])("báo cáo muộn (xong: %s) không đụng tới lần chạy của người nhận sau", async (ok) => {
    const id = await add();
    const [first] = await claim(1);
    await expireLease(id);
    const [second] = await claim(1);
    await finish(id, first.attempt, ok, "muộn");
    expect(await read(id)).toMatchObject({ state: "running", attempts: 2, last_error: null });
    await finish(id, second.attempt, true);
    expect(await read(id)).toMatchObject({ state: "done" });
  });

  it("chỉ nhận loại job được nêu", async () => {
    await add();
    expect(await claim(1, [])).toEqual([]);
    expect(await claim(1, [`${TYPE}_khac`])).toEqual([]);
  });

  it("xong rồi thì không chạy lại, và báo lỗi muộn không mở lại job", async () => {
    const id = await add("xong");
    await claim(1);
    await finish(id, 1, true);
    await finish(id, 1, false, "muộn");
    expect(await read(id)).toMatchObject({ state: "done", last_error: null });
    await add("xong");
    const [other] = await addBatch(1);
    expect((await claim(1)).map((job) => job.id)).toEqual([other]);
  });
});

describe("quyền", () => {
  it.each(["app_runtime", "app_worker"])("%s không đọc, không ghi thẳng app.jobs", async (role) => {
    const sql = postgres(role === "app_worker" ? workerUrl : localEnv("DATABASE_URL"), { max: 1, prepare: false });
    try {
      expect((await sql`select current_user as name`)[0].name).toBe(role);
      await expect(sql`select 1 from app.jobs`).rejects.toMatchObject(DENIED);
      await expect(sql`insert into app.jobs (job_type, dedup_key) values (${TYPE}, 'x')`).rejects.toMatchObject(DENIED);
      await expect(sql`update app.jobs set state = 'done'`).rejects.toMatchObject(DENIED);
      await expect(sql`delete from app.jobs`).rejects.toMatchObject(DENIED);
    } finally {
      await sql.end();
    }
  });

  it("app_runtime không gọi được hàm nào của job; app_worker không tự thêm job được", async () => {
    await expect(withActor(user, (tx) => tx`select app.add_job(${TYPE}, 'x', '{}', now())`)).rejects.toMatchObject(DENIED);
    await expect(withActor(user, (tx) => tx`select * from app.claim_jobs(1, ${[TYPE]})`)).rejects.toMatchObject(DENIED);
    await expect(withActor(user, (tx) => tx`select app.finish_job(${randomUUID()}, 1, true, null)`)).rejects.toMatchObject(DENIED);
    await expect(withWorker((tx) => tx`select app.add_job(${TYPE}, 'x', '{}', now())`)).rejects.toMatchObject(DENIED);
  });

  it("app_worker không có quyền trên bảng nào, kể cả tài khoản", async () => {
    const tables = await admin`
      select c.oid::regclass::text as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm') and n.nspname in ('app', 'auth')
        and (has_table_privilege('app_worker', c.oid, 'select, insert, update, delete, truncate')
          or has_any_column_privilege('app_worker', c.oid, 'select, insert, update'))`;
    expect(tables).toEqual([]);
    await expect(withWorker((tx) => tx`select 1 from app.profiles`)).rejects.toMatchObject(DENIED);
  });

  it("app_worker chỉ gọi được hàm của tác vụ nền", async () => {
    const callable = await admin`
      select proname from pg_proc
      where pronamespace = 'app'::regnamespace and has_function_privilege('app_worker', oid, 'execute') order by 1`;
    expect(callable.map((f) => f.proname)).toEqual(["claim_jobs", "close_vote", "due_uploads", "finish_job", "forget_uploads", "purge_hub", "purge_hub_task", "purge_idempotency_keys", "purge_notes", "send_day_ends", "send_reminders", "sign_in_blocked", "sign_in_failed"]);
  });

  it("dọn khóa idempotency: chỉ dòng đã hết hạn, từng ít một, và không đọc được câu trả lời", async () => {
    const undo = new Error("hoàn tác");
    // Trong một transaction luôn hoàn tác, để không xóa khóa hết hạn của tài khoản khác trong database dùng chung.
    await expect(admin.begin(async (tx) => {
      await tx`
        insert into app.idempotency_keys (user_id, op_id, request_hash, status_code, response_ref, expires_at)
        select ${user}, gen_random_uuid(), 'x', 200, '{}', case when n <= 3 then '2000-01-01'::timestamptz + n * interval '1 day' else now() + interval '1 day' end
        from generate_series(1, 5) n`;
      const left = async () => (await tx`select extract(day from expires_at)::int as day from app.idempotency_keys where user_id = ${user} and expires_at < now() order by 1`).map(({ day }) => day);
      await tx`set local role app_worker`;
      const [{ purged }] = await tx`select app.purge_idempotency_keys(2) as purged`;
      await tx`reset role`;
      expect([purged, await left()]).toEqual([2, [4]]);
      await tx`set local role app_worker`;
      await tx`select app.purge_idempotency_keys(1000)`;
      await tx`reset role`;
      expect(await left()).toEqual([]);
      expect(await tx`select 1 from app.idempotency_keys where user_id = ${user}`).toHaveLength(2);
      throw undo;
    })).rejects.toBe(undo);
    const [{ can }] = await admin`select has_column_privilege('app_jobs', 'app.idempotency_keys', 'response_ref', 'select') as can`;
    expect(can).toBe(false);
  });

  it("ba vai trò mới không vượt RLS, không có quyền quản trị, không thuộc vai trò nào", async () => {
    const roles = await admin`
      select rolname, rolcanlogin, rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication as wide,
        exists (select 1 from pg_auth_members where member = r.oid) as member,
        has_schema_privilege(r.oid, 'app', 'create') as can_create
      from pg_roles r where rolname in ('app_access', 'app_jobs', 'app_worker') order by 1`;
    const narrow = { wide: false, member: false, can_create: false };
    expect([...roles]).toEqual([
      { rolname: "app_access", rolcanlogin: false, ...narrow },
      { rolname: "app_jobs", rolcanlogin: false, ...narrow },
      { rolname: "app_worker", rolcanlogin: true, ...narrow },
    ]);
  });

  it("ba hàm của job chạy bằng app_jobs, vai trò chỉ thấy bảng jobs và những cột cần để dọn dòng cũ", async () => {
    const owners = await admin`
      select distinct proowner::regrole::text as owner, prosecdef from pg_proc
      where pronamespace = 'app'::regnamespace and proname in ('add_job', 'claim_jobs', 'finish_job')`;
    expect([...owners]).toEqual([{ owner: "app_jobs", prosecdef: true }]);
    const tables = await admin`
      select relname from pg_class where relnamespace = 'app'::regnamespace and relkind in ('r', 'p', 'v')
        and has_any_column_privilege('app_jobs', oid, 'select, insert, update') order by 1`;
    expect(tables.map((t) => t.relname)).toEqual(["idempotency_keys", "jobs", "notes"]);
    const [{ reads }] = await admin`select has_column_privilege('app_jobs', 'app.notes', 'body', 'select') or has_column_privilege('app_jobs', 'app.idempotency_keys', 'response_ref', 'select') as reads`;
    expect(reads).toBe(false);
    const columns = await admin`
      select attname as name, has_column_privilege('app_jobs', attrelid, attnum, 'insert, update') as writes from pg_attribute
      where attrelid = 'app.idempotency_keys'::regclass and attnum > 0 and has_column_privilege('app_jobs', attrelid, attnum, 'select, insert, update') order by 1`;
    expect([...columns]).toEqual(["expires_at", "op_id", "user_id"].map((name) => ({ name, writes: false })));
  });
});

describe("runDueJobs", () => {
  it("chạy tối đa 5 job mỗi lượt, đưa đúng payload, trả số job đã chạy", async () => {
    const ids = await addBatch(6);
    expect(await runDueJobs()).toBe(5);
    expect(handler.mock.calls.map(([payload]) => payload.n)).toHaveLength(5);
    const states = await Promise.all(ids.map(async (id) => (await read(id)).state));
    expect(states.filter((state) => state === "done")).toHaveLength(5);
    expect(states.filter((state) => state === "queued")).toHaveLength(1);
  });

  it("một job lỗi không chặn job khác; log và database chỉ có mã lỗi", async () => {
    const ids = await addBatch();
    const secret = "nội dung riêng tư";
    handler.mockImplementation(async ({ n }) => {
      if (n === "0") throw Object.assign(new Error(secret), { code: "ENOENT" });
      if (n === "1") throw new TypeError(secret);
      if (n === "2") throw secret;
      if (n === "3") throw Object.assign(new Error(secret), { code: `${secret} 1` });
    });
    expect(await runDueJobs()).toBe(5);
    const jobs = await Promise.all(ids.map(read));
    expect(jobs.map((job) => job.last_error)).toEqual(["ENOENT", "TypeError", "UNKNOWN", "Error", null]);
    expect(jobs.map((job) => job.state)).toEqual(["queued", "queued", "queued", "queued", "done"]);
    const logged = errorLog.mock.calls.flat().map(String).sort();
    expect(logged).toEqual(["ENOENT", "Error", "TypeError", "UNKNOWN"].map((code) => `[jobs] ${TYPE} ${code}`));
  });

  it("server không biết loại job thì để yên job đó, không tính một lần thử", async () => {
    const id = await add();
    delete JOBS[TYPE];
    expect(await runDueJobs()).toBe(0);
    expect(await read(id)).toMatchObject({ state: "queued", attempts: 0, last_error: null });
  });

  it("chạy lâu quá hạn giữ rồi lỗi, mà chưa ai nhận lại: vẫn hẹn lại, không chạy dồn", async () => {
    const id = await add();
    handler.mockImplementation(async () => {
      await expireLease(id);
      throw new Error("chậm");
    });
    expect(await runDueJobs()).toBe(1);
    expect(await read(id)).toMatchObject({ state: "queued", attempts: 1, wait: 1 });
  });
});

describe("kickJobs", () => {
  it("chạy sau câu trả lời, không phải ngay lúc gọi", async () => {
    later.tasks = [];
    await addBatch();
    kickJobs();
    expect(handler).not.toHaveBeenCalled();
    await later.tasks[0]();
    expect(handler).toHaveBeenCalledTimes(5);
  });

  it("gọi ngoài một yêu cầu của Next thì không làm gì và không báo lỗi", () => {
    expect(() => kickJobs()).not.toThrow();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("không nối được database: nuốt lỗi, log chỉ có mã", async () => {
    later.tasks = [];
    const { closeDb } = await import("@/shared/db/client");
    await closeDb();
    vi.stubEnv("WORKER_DATABASE_URL", workerUrl.replace(/\/\/[^@]+@/, "//app_worker:sai@"));
    kickJobs();
    await expect(later.tasks[0]()).resolves.toBeUndefined();
    await closeDb();
    expect(errorLog.mock.calls).toEqual([["[jobs] 28P01"]]);
  });
});

describe("việc mỗi phút", () => {
  it("chạy một lần theo nhịp, trước hàng đợi nên job treo không chặn được; hỏng thì chỉ ghi mã lỗi và không chặn việc khác; lệnh ghi không làm nó chạy", async () => {
    const seen: string[] = [];
    handler.mockImplementation(async () => void seen.push("job"));
    EVERY_MINUTE.test_broken = async () => { throw Object.assign(new Error("nội dung riêng"), { code: "55P03" }); };
    EVERY_MINUTE.test_minute = async () => void seen.push("phút");
    await addBatch(1);
    expect(await runMinute()).toBe(1);
    expect(seen).toEqual(["phút", "job"]);
    expect(errorLog.mock.calls).toEqual([["[jobs] test_broken 55P03"]]);
    later.tasks = [];
    await addBatch(1);
    kickJobs();
    await later.tasks[0]();
    expect(seen).toEqual(["phút", "job", "job"]);
  });
});

describe("POST /api/internal/jobs", () => {
  const SECRET = "khoa-cua-test-".repeat(3);
  const post = (authorization?: string) =>
    POST(new Request("http://studyos.test/api/internal/jobs", { method: "POST", headers: authorization ? { authorization } : {} }));

  it("đúng khóa thì chạy job và trả số job", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    await addBatch();
    const response = await post(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { ran: 5 }, request_id: expect.any(String) });
    expect(handler).toHaveBeenCalledTimes(5);
  });

  it.each([
    ["không gửi khóa", SECRET, undefined],
    ["sai khóa", SECRET, `Bearer ${"x".repeat(SECRET.length)}`],
    ["khóa khác độ dài", SECRET, "Bearer x"],
    ["thiếu chữ Bearer", SECRET, SECRET],
    ["server chưa đặt JOBS_SECRET", undefined, "Bearer undefined"],
    ["JOBS_SECRET rỗng", "", "Bearer "],
    ["JOBS_SECRET quá ngắn", "ngan", "Bearer ngan"],
  ])("%s → 404 và không chạy gì", async (_, secret, authorization) => {
    vi.stubEnv("JOBS_SECRET", secret);
    const id = await add();
    const response = await post(authorization);
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
    expect(await read(id)).toMatchObject({ state: "queued", attempts: 0 });
  });
});
