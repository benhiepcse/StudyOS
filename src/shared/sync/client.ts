import { RealtimeClient } from "@supabase/realtime-js";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import type { SyncState } from "./state";

/** Đọc lại khi bản đọc được còn cũ hơn tín hiệu. */
const STALE_MS = 200;
const STALE_READS = 5;
/** Lần đọc bị treo không được chặn các lần sau. */
const READ_LIMIT_MS = 10_000;
/** Đọc hỏng thì thử lại sau chừng này; hết lượt thì chờ lần kiểm tra kế tiếp. */
const FAILED_MS = [1000, 3000];
/** Lưới an toàn khi tín hiệu không tới: mất kết nối thì chậm hơn, không sai. */
const POLL_MS = 60_000;
/** Xin token mới sớm hơn hạn chừng này. */
const TOKEN_MARGIN_S = 60;
/** Cả nhóm sửa liên tục thì tín hiệu tới dồn dập: tín hiệu đầu được xử lý ngay, các tín hiệu sau gộp lại mỗi khoảng này. */
const GAP_MS = 1500;
const MAX_BACKOFF_MS = 30_000;

type Options = {
  userId: string;
  /** `syncRev` mà server đọc lúc dựng trang, để thay đổi xảy ra trước khi kênh mở không bị bỏ sót. */
  rev: number;
  /** Dữ liệu đã đổi, ở máy này hoặc máy khác. Chỉ tải lại dữ liệu đang xem; không đụng vào chữ đang gõ trong form. */
  onChange: (state: SyncState) => void;
  /** Trình duyệt này đã sang tài khoản khác. Việc đồng bộ đã tự dừng. */
  onOtherPerson: () => void;
  get?: <T>(path: string) => Promise<T>;
};

const status = (error: unknown) => (error instanceof ApiError ? error.status : 0);

/** Báo khi dữ liệu của người dùng đổi. Trả hàm để dừng. */
export function startSync({ userId, rev, onChange, onOtherPerson, get = (path) => api("GET", path, undefined, { quiet: true }) }: Options): () => void {
  let stopped = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };

  // Đọc số phiên bản ---------------------------------------------------------------

  let seen = rev;
  let wanted = 0;
  let failures = 0;
  let running = false;
  /** Mỗi lúc chỉ một lần đọc; lần gọi đến giữa chừng được gộp vào một lần đọc tiếp theo. */
  let again = false;
  /** Phiên đã hết. Vẫn kiểm tra như thường; đọc được trở lại thì mở lại kênh. */
  let signedOut = false;

  async function read() {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("quá hạn")), READ_LIMIT_MS)));
    try {
      return await Promise.race([get<SyncState>("/sync/state"), late]);
    } finally {
      clearTimeout(timer!);
    }
  }

  async function check(atLeast = 0) {
    wanted = Math.max(wanted, atLeast);
    again = true;
    if (running || stopped) return;
    running = true;
    try {
      while (again) {
        again = false;
        for (let left = STALE_READS; ; left--) {
          const state = await read();
          if (stopped) return;
          if (state.userId !== userId) {
            stop();
            return onOtherPerson();
          }
          failures = 0;
          if (signedOut) {
            signedOut = false;
            void connect();
          }
          if (state.syncRev !== seen) {
            seen = state.syncRev;
            queueMicrotask(() => onChange(state)); // lỗi của nơi gọi phải hiện ra như lỗi của nó, không bị nuốt ở đây
          }
          if (state.syncRev >= wanted || !left) break;
          await new Promise((done) => setTimeout(done, STALE_MS));
          if (stopped) return;
        }
        wanted = 0;
      }
    } catch (error) {
      if (!stopped && status(error) !== 401 && failures < FAILED_MS.length) later(FAILED_MS[failures++], () => void check());
    } finally {
      running = false;
    }
  }

  let heardAt = -Infinity;
  let gathering = false;
  function signal(rev: number) {
    wanted = Math.max(wanted, rev);
    if (gathering) return;
    const read = () => {
      gathering = false;
      heardAt = Date.now();
      void check(wanted);
    };
    const wait = heardAt + GAP_MS - Date.now();
    if (wait <= 0) return read();
    gathering = true;
    later(wait, read);
  }

  // Kênh tín hiệu --------------------------------------------------------------------

  let token: { accessToken: string; expiresAt: number } | undefined;
  /** Thư viện hỏi token ở mỗi nhịp tim, nên chỉ xin mới khi sắp hết hạn. */
  async function accessToken() {
    if (!token || token.expiresAt - TOKEN_MARGIN_S < Date.now() / 1000) token = await get<typeof token>("/sync/token");
    return token!.accessToken;
  }
  const socket = new RealtimeClient(`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/^http/, "ws")}/realtime/v1`, {
    params: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    accessToken,
  });

  let attempts = 0;
  const reconnect = () => later(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempts++), () => void connect());
  async function connect() {
    try {
      // Phải có token trước khi vào kênh: thư viện không chờ, nên lần vào đầu sẽ dùng khóa công khai và bị từ chối.
      await accessToken();
      await socket.setAuth();
    } catch (error) {
      if (stopped) return;
      if (status(error) === 401) return void (signedOut = true);
      // 403 là phiên khôi phục mật khẩu: không được cấp token, nên chỉ còn lần kiểm tra mỗi phút.
      return status(error) === 403 ? undefined : reconnect();
    }
    if (stopped) return;
    socket
      .channel(`user:${userId}`, { config: { private: true } })
      .on("broadcast", { event: "sync" }, ({ payload }) => signal(Number(payload.sync_rev) || 0))
      .subscribe((state) => {
        if (stopped) return;
        if (state === "SUBSCRIBED") {
          attempts = 0;
          void check(); // tín hiệu gửi lúc đang mất kết nối không được gửi lại
        }
        // Server đóng kênh, thường vì token hết hạn. Thư viện tự nối lại khi rớt mạng, nhưng không làm vậy ở đây.
        if (state === "CLOSED") reconnect();
      });
  }

  // Các lúc khác cần kiểm tra ----------------------------------------------------------

  const browser = typeof window !== "undefined";
  const onVisible = () => void ((!browser || document.visibilityState === "visible") && check());
  const onOnline = () => void check();
  if (browser) {
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
  }
  const poll = setInterval(onVisible, POLL_MS);

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(poll);
    timers.forEach(clearTimeout);
    if (browser) {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    }
    void socket.removeAllChannels();
    void socket.disconnect();
  }

  void connect();
  return stop;
}
