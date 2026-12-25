import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, type Tx, withActor } from "@/shared/db/client";
import { admin, cleanup, createUser, runtimeUrl } from "./helpers";

const DENIED = { code: "42501" };

let a: string;
let b: string;

beforeAll(async () => {
  a = (await createUser()).id;
  b = (await createUser()).id;
});
afterAll(cleanup);

const revisions = async (id: string) => {
  const [row] = await admin`
    select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${id}`;
  return row;
};
const bump = async (tx: Tx, plan: boolean) => {
  const [row] = await tx`select app.bump_revision(${plan})::int as rev`;
  return row.rev as number;
};

describe("tạo tài khoản", () => {
  it("sinh đúng một hồ sơ và một user_state với giá trị mặc định", async () => {
    const profiles = await admin`select * from app.profiles where id = ${a}`;
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      timezone: "Asia/Ho_Chi_Minh",
      week_start: 1,
      quiet_hours: {},
      settings: {},
      avatar_key: null,
      version: "1",
    });
    const states = await admin`select * from app.user_state where user_id = ${a}`;
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ sync_rev: "0", plan_rev: "0" });
  });

  it.each([
    ["display_name lúc đăng ký", { display_name: "  Bạn Test  ", full_name: "Khác" }, "Bạn Test"],
    ["full_name của Google", { full_name: "Tên Google" }, "Tên Google"],
    ["name khi các tên trước để trống", { display_name: "   ", full_name: "", name: "Tên" }, "Tên"],
    ["tên quá dài bị cắt", { display_name: "x".repeat(5000) }, "x".repeat(80)],
  ])("lấy tên hiển thị: %s", async (_, metadata, expected) => {
    const { id } = await createUser({ metadata });
    const [row] = await admin`select display_name from app.profiles where id = ${id}`;
    expect(row.display_name).toBe(expected);
  });

  it("không có tên thì dùng phần trước @ của email", async () => {
    const local = `ten-${randomUUID()}`;
    const { id } = await createUser({ email: `${local}@example.test` });
    const [row] = await admin`select display_name from app.profiles where id = ${id}`;
    expect(row.display_name).toBe(local);
  });

  it("không có cả tên lẫn email vẫn tạo được tài khoản", async () => {
    const id = randomUUID();
    await admin
      .begin(async (tx) => {
        await tx`insert into auth.users (id) values (${id})`;
        const [row] = await tx`select display_name from app.profiles where id = ${id}`;
        expect(row.display_name).toBe("Bạn");
        throw new Error("hoàn tác");
      })
      .catch((error: Error) => {
        if (error.message !== "hoàn tác") throw error;
      });
  });
});

describe("cách ly người dùng", () => {
  it("chỉ thấy dòng của mình ở mọi bảng", async () => {
    await withActor(b, (tx) => tx`
      insert into app.idempotency_keys (user_id, op_id, request_hash, status_code, response_ref)
      values (${b}, ${randomUUID()}, 'h', 200, '{}')`);
    const seen = await withActor(a, async (tx) => ({
      profiles: await tx`select id from app.profiles`,
      states: await tx`select user_id from app.user_state`,
      keys: await tx`select user_id from app.idempotency_keys`,
    }));
    expect(seen.profiles.map((r) => r.id)).toEqual([a]);
    expect(seen.states.map((r) => r.user_id)).toEqual([a]);
    expect(seen.keys).toHaveLength(0);
  });

  it("sửa được hồ sơ của mình, không sửa được hồ sơ của người khác", async () => {
    const own = await withActor(a, (tx) => tx`
      update app.profiles set display_name = 'Của A', version = version + 1 where id = ${a}`);
    expect(own.count).toBe(1);
    const other = await withActor(a, (tx) => tx`
      update app.profiles set display_name = 'Bị sửa' where id = ${b}`);
    expect(other.count).toBe(0);
    const [row] = await admin`select display_name from app.profiles where id = ${b}`;
    expect(row.display_name).not.toBe("Bị sửa");
  });

  it("không tạo, xóa hay đổi chủ hồ sơ được", async () => {
    await expect(withActor(a, (tx) => tx`
      insert into app.profiles (id, display_name) values (${randomUUID()}, 'x')`)).rejects.toMatchObject(DENIED);
    await expect(withActor(a, (tx) => tx`delete from app.profiles`)).rejects.toMatchObject(DENIED);
    await expect(withActor(a, (tx) => tx`
      update app.profiles set id = ${randomUUID()}`)).rejects.toMatchObject(DENIED);
  });

  it("không ghi được khóa idempotency cho người khác", async () => {
    await expect(withActor(a, (tx) => tx`
      insert into app.idempotency_keys (user_id, op_id, request_hash, status_code, response_ref)
      values (${b}, ${randomUUID()}, 'h', 200, '{}')`)).rejects.toMatchObject(DENIED);
  });

  it("truy vấn không gắn người dùng trả 0 hàng, kể cả trên kết nối vừa dùng xong", async () => {
    const sql = postgres(runtimeUrl, { max: 1, prepare: false });
    try {
      const count = async () => {
        const [row] = await sql`
          select (select count(*) from app.profiles)::int
               + (select count(*) from app.user_state)::int
               + (select count(*) from app.idempotency_keys)::int as n, app.actor_id() as actor`;
        return row;
      };
      expect(await count()).toEqual({ n: 0, actor: null });
      await sql.begin(async (tx) => {
        await tx`select set_config('app.actor_id', ${a}, true)`;
        expect(await tx`select id from app.profiles`).toHaveLength(1);
      });
      expect(await count()).toEqual({ n: 0, actor: null });
    } finally {
      await sql.end();
    }
  });

  it("20 lệnh đồng thời của A và B không lẫn người dùng", async () => {
    const owners = Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b));
    const seen = await Promise.all(
      owners.map((id) =>
        withActor(id, async (tx) => {
          const before = await tx`select id from app.profiles`;
          await tx`select pg_sleep(0.02)`;
          const after = await tx`select id from app.profiles`;
          return [...before, ...after].map((r) => r.id);
        }),
      ),
    );
    expect(seen).toEqual(owners.map((id) => [id, id]));
  });
});

describe("withActor", () => {
  it("hoàn tác khi hàm lỗi và ném lại đúng lỗi đó", async () => {
    const boom = new Error("boom");
    const before = await revisions(a);
    await expect(
      withActor(a, async (tx) => {
        await bump(tx, true);
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await revisions(a)).toEqual(before);
  });

  it("chỉ ghi mức và mã của thông báo database, không ghi nội dung", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const raw = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await withActor(a, (tx) => tx`do $$ begin raise warning 'nội dung riêng tư'; end $$`);
      expect(raw).not.toHaveBeenCalled();
      expect(log.mock.calls).toEqual([["[db] WARNING 01000"]]);
    } finally {
      log.mockRestore();
      raw.mockRestore();
    }
  });

  it("luôn chạy ở READ COMMITTED, dù database đặt mặc định khác", async () => {
    const url = new URL(runtimeUrl);
    url.searchParams.set("default_transaction_isolation", "repeatable read");
    await closeDb();
    vi.stubEnv("DATABASE_URL", url.href);
    try {
      const [row] = await withActor(a, (tx) => tx`
        select current_setting('default_transaction_isolation') as fallback, current_setting('transaction_isolation') as used`);
      expect(row).toEqual({ fallback: "repeatable read", used: "read committed" });
    } finally {
      vi.unstubAllEnvs();
      await closeDb();
    }
  });

  it("từ chối userId rỗng", async () => {
    await expect(withActor("", async () => 1)).rejects.toThrow("userId");
  });
});

describe("app.bump_revision", () => {
  it("tăng sync_rev, chỉ tăng plan_rev khi được yêu cầu, không đụng người khác", async () => {
    const [startA, startB] = [await revisions(a), await revisions(b)];
    expect(await withActor(a, (tx) => bump(tx, false))).toBe(startA.sync + 1);
    expect(await revisions(a)).toEqual({ sync: startA.sync + 1, plan: startA.plan });
    expect(await withActor(a, (tx) => bump(tx, true))).toBe(startA.sync + 2);
    expect(await revisions(a)).toEqual({ sync: startA.sync + 2, plan: startA.plan + 1 });
    expect(await revisions(b)).toEqual(startB);
  });

  it("là đường ghi duy nhất vào user_state", async () => {
    await expect(withActor(a, (tx) => tx`
      update app.user_state set sync_rev = 99`)).rejects.toMatchObject(DENIED);
    await expect(withActor(a, (tx) => tx`
      insert into app.user_state (user_id) values (${a})`)).rejects.toMatchObject(DENIED);
    await expect(withActor(a, (tx) => tx`delete from app.user_state`)).rejects.toMatchObject(DENIED);
  });

  it("báo lỗi khi không có người dùng", async () => {
    const sql = postgres(runtimeUrl, { max: 1, prepare: false });
    try {
      await expect(sql`select app.bump_revision(false)`).rejects.toMatchObject(DENIED);
    } finally {
      await sql.end();
    }
  });

  it("gửi tín hiệu riêng tư chỉ có sync_rev vào kênh của người dùng", async () => {
    const rev = await withActor(a, (tx) => bump(tx, false));
    const messages = await admin`
      select event, private, extension, payload - 'id' as payload from realtime.messages
      where topic = ${`user:${a}`} order by inserted_at desc limit 1`;
    expect([...messages]).toEqual([
      { event: "sync", private: true, extension: "broadcast", payload: { sync_rev: rev } },
    ]);
  });

  it("vẫn lưu được khi realtime.send hỏng", async () => {
    const undo = new Error("hoàn tác");
    const start = await revisions(a);
    // Thay realtime.send trong một transaction rồi hoàn tác, nên các kết nối khác không bị ảnh hưởng.
    await expect(
      admin.begin(async (tx) => {
        await tx`
          create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
          returns void language plpgsql as $$ begin raise exception 'realtime hỏng'; end $$`;
        await expect(
          tx.savepoint((sp) => sp`select realtime.send('{}', 'sync', 'x', true)`),
        ).rejects.toThrow("realtime hỏng");
        await tx`set local role app_runtime`;
        await tx`select set_config('app.actor_id', ${a}, true)`;
        await tx`update app.profiles set display_name = 'Đã lưu' where id = ${a}`;
        expect(await bump(tx, false)).toBe(start.sync + 1);
        const [row] = await tx`
          select display_name, sync_rev::int as sync from app.profiles join app.user_state on user_id = id`;
        expect(row).toEqual({ display_name: "Đã lưu", sync: start.sync + 1 });
        throw undo;
      }),
    ).rejects.toBe(undo);
  });
});

describe("quyền trong database", () => {
  it("app_runtime không vượt RLS, không có quyền quản trị, không thuộc vai trò nào khác", async () => {
    const [role] = await admin`
      select rolcanlogin, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb, rolreplication
      from pg_roles where rolname = 'app_runtime'`;
    expect(role).toEqual({
      rolcanlogin: true,
      rolbypassrls: false,
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolreplication: false,
    });
    expect(await admin`select 1 from pg_auth_members where member = 'app_runtime'::regrole`).toHaveLength(0);
  });

  it("app_runtime không sở hữu bảng, hàm hay schema nào và không tạo được gì trong app", async () => {
    const owned = await admin`
      select relname from pg_class where relowner = 'app_runtime'::regrole
      union all select proname from pg_proc where proowner = 'app_runtime'::regrole
      union all select nspname from pg_namespace where nspowner = 'app_runtime'::regrole`;
    expect(owned).toHaveLength(0);
    const [grants] = await admin`select has_schema_privilege('app_runtime', 'app', 'create') as can_create`;
    expect(grants.can_create).toBe(false);
  });

  it("mọi bảng trong app bật và ép RLS", async () => {
    const tables = await admin`
      select relname, relrowsecurity and relforcerowsecurity as ok
      from pg_class where relnamespace = 'app'::regnamespace and relkind in ('r', 'p') order by relname`;
    expect(tables.map((t) => t.relname)).toEqual(
      expect.arrayContaining(["idempotency_keys", "profiles", "user_state"]),
    );
    expect(tables.filter((t) => !t.ok)).toEqual([]);
  });

  it("view trong app chạy với quyền người gọi, và không có materialized view", async () => {
    // View thường chạy với quyền chủ sở hữu (postgres, vượt RLS); materialized view không có RLS.
    const unsafe = await admin`
      select relname from pg_class
      where relnamespace = 'app'::regnamespace
        and (relkind = 'm'
          or (relkind = 'v' and not coalesce('security_invoker=true' = any(reloptions), false)))`;
    expect(unsafe).toEqual([]);
  });

  it("mọi hàm trong app không mở cho PUBLIC; hàm SECURITY DEFINER cố định search_path", async () => {
    const functions = await admin`
      select proname,
        exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) where grantee = 0) as public,
        not prosecdef or coalesce(array_to_string(proconfig, ',') like '%search_path=%', false) as safe
      from pg_proc where pronamespace = 'app'::regnamespace`;
    expect(functions.length).toBeGreaterThanOrEqual(3);
    expect(functions.filter((f) => f.public || !f.safe)).toEqual([]);
  });

  it("vai trò của Data API không vào được schema app", async () => {
    const roles = await admin`
      select r, has_schema_privilege(r, 'app', 'usage') as ok
      from unnest(array['anon', 'authenticated', 'service_role']) r`;
    expect(roles.filter((r) => r.ok)).toEqual([]);
  });

  it("app_runtime không gọi thẳng realtime.send và không đọc được auth.users", async () => {
    await expect(withActor(a, (tx) => tx`
      select realtime.send('{}', 'sync', ${`user:${b}`}, true)`)).rejects.toMatchObject(DENIED);
    await expect(withActor(a, (tx) => tx`select id from auth.users`)).rejects.toMatchObject(DENIED);
  });
});

describe("ràng buộc hồ sơ", () => {
  const setTimezone = (tz: string) => withActor(a, (tx) => tx`update app.profiles set timezone = ${tz}`);

  it.each(["UTC", "Europe/Paris", "America/Port-au-Prince", "America/Argentina/Buenos_Aires", "Etc/GMT+7", "Etc/GMT-14", "Asia/Ho_Chi_Minh"])(
    "nhận múi giờ %s",
    async (tz) => {
      expect((await setTimezone(tz)).count).toBe(1);
    },
  );

  // "Abc/Xyz+3" và "UTC+7" là chuỗi POSIX: Postgres hiểu, trình duyệt thì không.
  it.each(["", "Asia/Hanoi_City", "Etc/GMT+15", "Etc/GMT+99", "Etc/GMT-15", "UTC+7", "Abc/Xyz+3", "+07:00"])("từ chối múi giờ %j", async (tz) => {
    // 23514: sai dạng; 22023: đúng dạng nhưng không có múi giờ đó.
    await expect(setTimezone(tz)).rejects.toMatchObject({ code: expect.stringMatching(/^(23514|22023)$/) });
  });

  it("từ chối week_start ngoài 0–6 và tên rỗng", async () => {
    await expect(withActor(a, (tx) => tx`update app.profiles set week_start = 7`)).rejects.toMatchObject({ code: "23514" });
    await expect(withActor(a, (tx) => tx`update app.profiles set display_name = ' '`)).rejects.toMatchObject({ code: "23514" });
  });
});
