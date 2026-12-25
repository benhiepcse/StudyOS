import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as avatarRoute from "@/app/api/v1/hubs/[id]/avatar/route";
import * as hubRoute from "@/app/api/v1/hubs/[id]/route";
import * as hubsRoute from "@/app/api/v1/hubs/route";
import { toAvatar } from "@/modules/hubs/avatar";
import type { HubDTO } from "@/modules/hubs/domain";
import { leaveHub, restoreLeftHub } from "@/modules/hubs/service";
import { withActor } from "@/shared/db/client";
import { caller, CONFLICT, failure, invalidAt, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, { "/hubs": hubsRoute, "/hubs/:id": hubRoute, "/hubs/:id/avatar": avatarRoute });

let [a, b, d]: string[] = [];
beforeAll(async () => {
  [a, b, d] = await createProfiles(["An", "Bình", "Dũng"]);
});
afterAll(cleanup);

async function newHub(fields: object = {}): Promise<HubDTO> {
  const hub: HubDTO = await ok(a, "POST", "/hubs", { name: "Nhóm", color: "hub", ...fields });
  await admin`insert into app.hub_members (hub_id, user_id) values (${hub.id}, ${b})`;
  return hub;
}
const photo = (width = 600, height = 400, background = "red") => sharp({ create: { width, height, channels: 3, background } });
const upload = (user: string, hub: { id: string }, bytes: Buffer, version: number) => call(user, "PUT", `/hubs/${hub.id}/avatar`, bytes, { version });
const view = (user: string, hub: { id: string }, etag?: string) => actor.run(user, () => avatarRoute.GET(
  new Request(`http://studyos.test/api/v1/hubs/${hub.id}/avatar`, { headers: etag ? { "if-none-match": etag } : {} }),
  { params: Promise.resolve({ id: hub.id }) }));

/** PNG chỉ có phần đầu nói về kích thước này, còn dữ liệu thì gần như rỗng: kiểu "bom giải nén". */
function hugePng(width: number, height: number): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    tail.writeUInt32BE((body.reduce((crc, byte) => table[(crc ^ byte) & 255] ^ (crc >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0);
    return Buffer.concat([head, body, tail]);
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width);
  size.writeUInt32BE(height, 4);
  size.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", size), chunk("IDAT", deflateSync(Buffer.alloc(1000))), chunk("IEND", Buffer.alloc(0))]);
}

describe("ảnh Hub", () => {
  it("nhiều ảnh cùng lúc: giải mã lần lượt, quá tám ảnh chờ thì từ chối, sau đó lại nhận", async () => {
    const image = await photo(2000, 2000).png().toBuffer();
    let most = 0;
    const count = () => { most = Math.max(most, sharp.counters().process + sharp.counters().queue); };
    sharp.queue.on("change", count);
    try {
      const results = await Promise.allSettled([Buffer.concat([image.subarray(0, 100)]), ...Array(9).fill(image)].map(toAvatar));
      expect(results.map((r) => (r.status === "fulfilled" ? "ok" : r.reason.code)))
        .toEqual(["IMAGE_INVALID", ...Array(7).fill("ok"), "RATE_LIMITED", "RATE_LIMITED"]);
    } finally {
      sharp.queue.off("change", count);
    }
    expect(most).toBe(1);
    expect((await toAvatar(image)).length).toBeGreaterThan(0);
  });

  it.each(["png", "jpeg", "webp"] as const)("nhận %s, xuất WebP 256 × 256; người tạo và thành viên thường xem giống nhau", async (format) => {
    const hub = await newHub();
    const saved = await upload(b, hub, await photo().toFormat(format).toBuffer(), hub.version);
    expect(saved).toMatchObject({ status: 200, data: { id: hub.id, avatarTag: expect.stringMatching(/^[0-9a-f]{32}$/), version: 2 } });
    const seen = await view(a, hub);
    expect(seen.status).toBe(200);
    expect(Object.fromEntries(seen.headers)).toMatchObject({
      "content-type": "image/webp", "cache-control": "private, no-cache", "x-content-type-options": "nosniff", etag: `"${saved.data.avatarTag}"`,
    });
    const image = Buffer.from(await seen.arrayBuffer());
    expect(await sharp(image).metadata()).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(image.length).toBeLessThan(204_800);
    expect((await ok(b, "GET", `/hubs/${hub.id}`)).avatarTag).toBe(saved.data.avatarTag);
    for (const etag of [seen.headers.get("etag")!, `"cũ", W/${seen.headers.get("etag")}`.replace("cũ", "x")]) {
      const again = await view(b, hub, etag);
      expect([again.status, await again.text(), again.headers.get("etag")]).toEqual([304, "", seen.headers.get("etag")]);
    }
    expect((await view(b, hub, '"x"')).status).toBe(200);
  });

  it("xoay theo EXIF, cắt giữa, và bỏ mọi thông tin ẩn", async () => {
    const hub = await newHub();
    // Trên đỏ, dưới xanh; EXIF nói phải xoay 180 độ.
    const half = (background: string) => photo(300, 150, background).png().toBuffer();
    const bytes = await photo(300, 300).composite([{ input: await half("red"), top: 0, left: 0 }, { input: await half("blue"), top: 150, left: 0 }])
      .jpeg().withMetadata({ orientation: 3 }).withExifMerge({ IFD0: { Make: "MAY-ANH-BI-MAT" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "10/1 46/1 0/1" } }).toBuffer();
    expect((await sharp(bytes).metadata()).orientation).toBe(3);
    expect(bytes.includes("MAY-ANH-BI-MAT")).toBe(true);
    expect((await upload(a, hub, bytes, 1)).status).toBe(200);
    const image = Buffer.from(await (await view(a, hub)).arrayBuffer());
    const { exif, icc, xmp, iptc, orientation } = await sharp(image).metadata();
    expect([exif, icc, xmp, iptc, orientation]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(image.includes("MAY-ANH-BI-MAT")).toBe(false);
    const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const [r, , blue] = data.subarray(10 * info.width * info.channels); // hàng thứ 10, nay là xanh
    expect(blue).toBeGreaterThan(200);
    expect(r).toBeLessThan(60);
  });

  it("ảnh động chỉ lấy khung đầu", async () => {
    const hub = await newHub();
    const frames = await Promise.all(["red", "blue"].map((color) => photo(64, 64, color).png().toBuffer()));
    const moving = await sharp(frames, { join: { animated: true } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
    expect((await sharp(moving).metadata()).pages).toBe(2);
    expect((await upload(a, hub, moving, 1)).status).toBe(200);
    const image = sharp(Buffer.from(await (await view(a, hub)).arrayBuffer()));
    expect((await image.metadata()).pages).toBeUndefined();
    expect((await image.stats()).dominant.r).toBeGreaterThan(200);
  });

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><script>alert(1)</script></svg>';
  it.each<[string, () => Promise<Buffer> | Buffer]>([
    ["file chữ đổi đuôi", () => Buffer.from("đây không phải ảnh")],
    ["SVG", () => Buffer.from(svg)],
    ["SVG núp sau đầu file PNG", () => Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from(svg)])],
    ["GIF", () => photo(20, 20).gif().toBuffer()],
    ["20.000 × 20.000 điểm ảnh", () => hugePng(20_000, 20_000)],
    ["ảnh cụt", async () => (await photo(800, 800).jpeg().toBuffer()).subarray(0, 900)],
    ["RIFF không phải WebP", () => Buffer.from("RIFF\x10\0\0\0WAVEfmt ")],
    ["rỗng", () => Buffer.alloc(0)],
  ])("từ chối %s, và không lưu gì", async (_, make) => {
    const hub = await newHub();
    expect(await upload(a, hub, await make(), 1)).toMatchObject(failure(422, "IMAGE_INVALID"));
    expect(await ok(a, "GET", `/hubs/${hub.id}`)).toMatchObject({ avatarTag: null, version: 1 });
  });

  it("ảnh thật 40 triệu điểm ảnh được nhận, hơn một chút thì không; ảnh rất dẹt không làm hỏng server", async () => {
    const hub = await newHub();
    expect((await upload(a, hub, await photo(8000, 5000).png().toBuffer(), 1)).status).toBe(200);
    expect(await upload(a, hub, await photo(8000, 5001).png().toBuffer(), 2)).toMatchObject(failure(422, "IMAGE_INVALID"));
    expect([200, 422]).toContain((await upload(a, hub, await photo(20_000, 1, "blue").png().toBuffer(), 2)).status);
  }, 30_000);

  it("quá 5 MB thì trả 413 mà không đọc hết, dù Content-Length đúng, thiếu hay nói dối", async () => {
    const hub = await newHub();
    const MB = 1024 * 1024;
    for (const length of [undefined, "10", String(50 * MB)]) {
      let sent = 0, cancelled = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          sent++;
          controller.enqueue(new Uint8Array(MB));
          if (sent === 50) controller.close();
        },
        cancel() { cancelled = true; },
      }, { highWaterMark: 0 });
      const headers = new Headers({ "idempotency-key": randomUUID(), "if-match": '"1"' });
      if (length) headers.set("content-length", length);
      const request = new Request(`http://studyos.test/api/v1/hubs/${hub.id}/avatar`, { method: "PUT", headers, body, duplex: "half" } as RequestInit);
      const response = await actor.run(a, () => avatarRoute.PUT(request, { params: Promise.resolve({ id: hub.id }) }));
      expect([response.status, (await response.json()).error.code]).toEqual([413, "IMAGE_TOO_LARGE"]);
      if (length === String(50 * MB)) expect(sent).toBe(0);
      else expect([sent, cancelled]).toEqual([6, true]);
    }
  });

  it("bản cũ bị từ chối; gửi lại cùng ảnh không đổi gì; đổi và gỡ có nhật ký, không có byte nào của ảnh", async () => {
    const hub = await newHub();
    const [red, blue] = [await photo().png().toBuffer(), await photo(300, 300, "blue").png().toBuffer()];
    const first = await upload(a, hub, red, 1);
    expect(await upload(b, hub, blue, 1)).toMatchObject(CONFLICT);
    expect((await upload(b, hub, red, 2)).data).toEqual(first.data);
    const second = await upload(b, hub, blue, 2);
    expect(second.data.avatarTag).not.toBe(first.data.avatarTag);
    expect(await call(a, "DELETE", `/hubs/${hub.id}/avatar`, undefined, { version: 2 })).toMatchObject(CONFLICT);
    expect(await ok(a, "DELETE", `/hubs/${hub.id}/avatar`, undefined, { version: 3 })).toMatchObject({ avatarTag: null, version: 4 });
    expect((await view(a, hub)).status).toBe(404);
    expect(await ok(a, "DELETE", `/hubs/${hub.id}/avatar`, undefined, { version: 4 })).toMatchObject({ version: 4 });
    const rows = await admin`select action, diff from app.activity_logs where hub_id = ${hub.id} and action like 'avatar%' order by id`;
    expect(rows.map((row) => ({ ...row }))).toEqual([
      { action: "avatar_changed", diff: {} }, { action: "avatar_changed", diff: {} }, { action: "avatar_removed", diff: {} }]);
    const saved = await admin`select response_ref::text as text from app.idempotency_keys where user_id = any(${[a, b]}::uuid[])`;
    for (const { text } of saved) expect(text.length).toBeLessThan(2000);
  });

  it("gửi lại cùng Idempotency-Key trả kết quả cũ; cùng khóa mà ảnh khác thì bị từ chối", async () => {
    const hub = await newHub();
    const [red, blue, key] = [await photo().png().toBuffer(), await photo(300, 300, "blue").png().toBuffer(), randomUUID()];
    const put = (bytes: Buffer) => call(a, "PUT", `/hubs/${hub.id}/avatar`, bytes, { version: 1, key });
    const first = await put(red);
    expect(await put(red)).toEqual(first);
    expect(await put(blue)).toMatchObject(failure(409, "IDEMPOTENCY_MISMATCH"));
  });

  it("người ngoài, người đã rời và Hub đã xóa: 404 như Hub không tồn tại, kể cả khi trình duyệt còn giữ ETag", async () => {
    const hub = await newHub();
    const bytes = await photo().png().toBuffer();
    const { data } = await upload(a, hub, bytes, 1);
    const hidden = async (user: string) => {
      for (const etag of [undefined, `"${data.avatarTag}"`]) {
        const [real, fake] = [await view(user, hub, etag), await view(user, { id: randomUUID() }, etag)];
        expect([real.status, fake.status]).toEqual([404, 404]);
        expect((await real.json()).error).toEqual((await fake.json()).error);
      }
      expect(await upload(user, hub, bytes, 2)).toMatchObject(NOT_FOUND);
      expect(await upload(user, hub, Buffer.from("x"), 2)).toMatchObject(NOT_FOUND);
      expect(await call(user, "DELETE", `/hubs/${hub.id}/avatar`, undefined, { version: 2 })).toMatchObject(NOT_FOUND);
      expect(await withActor(user, (tx) => tx`select 1 from app.hub_avatars where hub_id = ${hub.id}`)).toHaveLength(0);
    };
    await hidden(d);
    await withActor(b, (tx) => leaveHub(tx, hub.id));
    await hidden(b);
    await withActor(a, (tx) => leaveHub(tx, hub.id));
    expect((await view(a, hub)).status).toBe(404);
    expect(JSON.stringify((await ok(a, "GET", "/hubs")).deleted)).not.toContain(data.avatarTag);
    await withActor(a, (tx) => restoreLeftHub(tx, hub.id));
    expect((await view(a, hub)).status).toBe(200);
  });
});

describe("đồng bộ", () => {
  it("đổi ảnh, bỏ ảnh và đổi biểu tượng: sync_rev của mọi thành viên tăng đúng một lần, người ngoài thì không", async () => {
    const hub = await newHub();
    const revs = async () => (await Promise.all([a, b, d].map(revisions))).map(({ sync }) => sync);
    const bytes = await photo().png().toBuffer();
    const runs = [
      () => upload(b, hub, bytes, 1),
      () => call(a, "PATCH", `/hubs/${hub.id}`, { icon: "atom" }, { version: 2 }),
      () => call(b, "DELETE", `/hubs/${hub.id}/avatar`, undefined, { version: 3 }),
    ];
    for (const run of runs) {
      const before = await revs();
      expect((await run()).status).toBe(200);
      expect((await revs()).map((rev, i) => rev - before[i])).toEqual([1, 1, 0]);
    }
  });
});

describe("biểu tượng", () => {
  it("chọn lúc tạo hoặc lúc sửa, bỏ được, có nhật ký; khóa lạ bị từ chối", async () => {
    const hub = await newHub({ icon: "rocket" });
    expect(hub).toMatchObject({ icon: "rocket", avatarTag: null });
    expect(await ok(b, "PATCH", `/hubs/${hub.id}`, { icon: "atom" }, { version: 1 })).toMatchObject({ icon: "atom", name: "Nhóm", version: 2 });
    expect(await ok(b, "PATCH", `/hubs/${hub.id}`, { name: "Mới" }, { version: 2 })).toMatchObject({ icon: "atom" });
    expect(await ok(b, "PATCH", `/hubs/${hub.id}`, { icon: null }, { version: 3 })).toMatchObject({ icon: null });
    for (const icon of ["skull", ""]) expect(await call(a, "PATCH", `/hubs/${hub.id}`, { icon }, { version: 4 })).toMatchObject(invalidAt("icon"));
    const rows = await admin`select diff from app.activity_logs where hub_id = ${hub.id} and action = 'hub_edited' order by id`;
    expect(rows.map(({ diff }) => diff.icon)).toEqual([{ from: "rocket", to: "atom" }, undefined, { from: "atom", to: null }]);
  });
});
