import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/http/errors";

// Phần xử lý của startSync, với Realtime giả và đồng hồ giả. Realtime thật: tests/integration/sync.test.ts.

type Status = "SUBSCRIBED" | "CLOSED" | "CHANNEL_ERROR";
const channels = vi.hoisted(() => [] as { signal: (rev: number) => void; status: (value: string) => void }[]);
vi.mock("@supabase/realtime-js", () => ({
  RealtimeClient: class {
    constructor(_: string, private options: { accessToken: () => Promise<string> }) {}
    setAuth = async () => void (await this.options.accessToken());
    removeAllChannels = async () => channels.forEach((channel) => channel.status("CLOSED"));
    disconnect = async () => {};
    channel() {
      const channel = { signal: (_: number) => {}, status: (_: string) => {} };
      const api = {
        on: (_: string, __: object, heard: (message: object) => void) => {
          channel.signal = (rev) => heard({ payload: { sync_rev: rev } });
          return api;
        },
        subscribe: (heard: (value: string) => void) => {
          channel.status = heard;
          channels.push(channel);
        },
      };
      return api;
    }
  },
}));
const { startSync } = await import("@/shared/sync/client");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  channels.length = 0;
});
let stop = () => {};
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const flush = () => vi.advanceTimersByTimeAsync(0);
/** `state` và `token` trả lời lần gọi thứ n (từ 1). */
async function start({
  state = () => ({ syncRev: 1 }),
  token = () => ({}),
}: { state?: (n: number) => object | Promise<object>; token?: (n: number) => object } = {}) {
  const [onChange, onOtherPerson, reads, tokens] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
  const get = async (path: string) => {
    if (path === "/sync/token") {
      tokens();
      return { accessToken: "t", expiresAt: Date.now() / 1000 + 3600, ...token(tokens.mock.calls.length) };
    }
    reads();
    return { userId: "a", ...(await state(reads.mock.calls.length)) };
  };
  stop = startSync({ userId: "a", rev: 1, onChange, onOtherPerson, get: get as never });
  await flush();
  return { onChange, onOtherPerson, reads, tokens };
}
const status = async (value: Status) => {
  channels.at(-1)!.status(value);
  await flush();
};
const refuse = (code: number) => () => {
  throw new ApiError("INTERNAL", code);
};

describe("đọc số phiên bản", () => {
  it("chưa đổi thì im; đổi thì báo một lần", async () => {
    let syncRev = 1;
    const { onChange } = await start({ state: () => ({ syncRev }) });
    await status("SUBSCRIBED");
    expect(onChange).not.toHaveBeenCalled();
    syncRev = 2;
    channels[0].signal(2);
    await flush();
    channels[0].signal(2);
    await flush();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("bản đọc được cũ hơn tín hiệu thì đọc lại, có giới hạn", async () => {
    const { reads, onChange } = await start({ state: (n) => ({ syncRev: n < 3 ? 1 : 5 }) });
    channels[0].signal(5);
    await vi.advanceTimersByTimeAsync(400);
    expect([reads.mock.calls.length, onChange.mock.calls.length]).toEqual([3, 1]);
    channels[0].signal(99);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reads).toHaveBeenCalledTimes(9);
  });

  it("tín hiệu dồn dập: cái đầu đọc ngay, các cái sau gộp thành một lần, và không bỏ sót cái cuối", async () => {
    let syncRev = 1;
    const { reads, onChange } = await start({ state: () => ({ syncRev }) });
    for (syncRev = 2; syncRev < 12; syncRev++) {
      channels[0].signal(syncRev);
      await vi.advanceTimersByTimeAsync(20);
    }
    syncRev = 11;
    expect(reads).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect([reads.mock.calls.length, onChange.mock.calls.length, onChange.mock.lastCall![0].syncRev]).toEqual([2, 2, 11]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it("một lần đọc hỏng được thử lại, và lần đọc bị treo không chặn các lần sau", async () => {
    const { onChange } = await start({
      state: (n) => (n === 1 ? new Promise<never>(() => {}) : n === 2 ? refuse(500)() : { syncRev: 2 }),
    });
    channels[0].signal(2);
    await vi.advanceTimersByTimeAsync(10_000 + 1000 + 3000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("lỗi của onChange không bị nuốt và không làm hỏng lần sau", async () => {
    const thrown: unknown[] = [];
    const listen = (error: unknown) => void thrown.push(error);
    const old = process.listeners("uncaughtException");
    process.removeAllListeners("uncaughtException");
    process.on("uncaughtException", listen);
    try {
      let syncRev = 2;
      const { onChange } = await start({ state: () => ({ syncRev }) });
      onChange.mockImplementationOnce(() => {
        throw new Error("lỗi của màn hình");
      });
      await status("SUBSCRIBED");
      syncRev = 3;
      channels[0].signal(3);
      await flush();
      expect(onChange).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
      await new Promise((done) => setTimeout(done, 10));
      expect(thrown).toEqual([expect.objectContaining({ message: "lỗi của màn hình" })]);
    } finally {
      process.off("uncaughtException", listen);
      old.forEach((one) => process.on("uncaughtException", one));
    }
  });

  it("mỗi phút kiểm tra một lần dù không có tín hiệu", async () => {
    const { reads } = await start();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(reads).toHaveBeenCalledTimes(2);
  });
});

describe("kênh", () => {
  it("server đóng kênh thì vào lại, với token mới khi token cũ sắp hết hạn", async () => {
    const { tokens, reads } = await start();
    await status("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(3590_000);
    const before = reads.mock.calls.length;
    await status("CLOSED");
    await vi.advanceTimersByTimeAsync(1000);
    expect([channels.length, tokens.mock.calls.length]).toEqual([2, 2]);
    await status("SUBSCRIBED");
    expect(reads).toHaveBeenCalledTimes(before + 1);
  });

  it("chưa xin được token thì thử lại, mỗi lần chờ lâu hơn", async () => {
    const { tokens } = await start({ token: (n) => (n < 4 ? refuse(500)() : {}) });
    expect(channels).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000);
    expect([tokens.mock.calls.length, channels.length]).toEqual([4, 1]);
  });

  it("phiên khôi phục mật khẩu không được cấp token: không vào kênh, vẫn kiểm tra mỗi phút", async () => {
    const { tokens, reads, onOtherPerson } = await start({ token: refuse(403) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect([tokens.mock.calls.length, channels.length, reads.mock.calls.length]).toEqual([1, 0, 1]);
    expect(onOtherPerson).not.toHaveBeenCalled();
  });
});

describe("phiên", () => {
  it.each(["đọc", "xin token"])("hết phiên lúc %s: im lặng, vẫn kiểm tra mỗi phút, đăng nhập lại thì mở lại kênh", async (when) => {
    let signedIn = false;
    const answer = () => (signedIn ? { syncRev: 2 } : refuse(401)());
    const { onChange, onOtherPerson, tokens } = await start({ state: answer, token: () => (signedIn || when === "đọc" ? {} : refuse(401)()) });
    if (when === "đọc") await status("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(120_000);
    expect([onChange.mock.calls.length, tokens.mock.calls.length]).toEqual([0, 1]);
    signedIn = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect([onChange.mock.calls.length, onOtherPerson.mock.calls.length, channels.length]).toEqual([1, 0, 1]);
  });

  it("trình duyệt đã sang tài khoản khác: báo đúng một lần, không tải dữ liệu, rồi im hẳn", async () => {
    const { onChange, onOtherPerson, reads } = await start({ state: () => ({ userId: "b", syncRev: 7 }) });
    await status("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(300_000);
    expect([reads, onOtherPerson, onChange].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 0]);
    expect(channels).toHaveLength(1);
  });

  it("gọi hàm dừng thì không đọc, không vào lại kênh, không báo gì nữa", async () => {
    const { onChange, onOtherPerson, reads } = await start({ state: () => ({ syncRev: 2 }) });
    stop();
    channels[0].signal(2);
    await vi.advanceTimersByTimeAsync(300_000);
    expect([reads, onChange, onOtherPerson].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0]);
    expect(channels).toHaveLength(1);
  });
});
