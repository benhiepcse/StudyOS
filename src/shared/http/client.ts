import { ApiError, type ErrorCode, PERSON_HEADER } from "./errors";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Options = { version?: number; idempotencyKey?: string; quiet?: boolean };
type Envelope<T> = { data: T; error?: undefined } | { error: { code: ErrorCode; details?: unknown } };

/** Hỏi đăng nhập lại; `true` khi đã đăng nhập xong. */
type AskAgain = () => Promise<boolean>;
let askAgain: AskAgain | null = null;
let asking: Promise<boolean> | null = null;

/** Trang này là của ai. Server từ chối khi trình duyệt đã sang tài khoản khác, kể cả trước khi việc đồng bộ nhận ra. */
let person: string | null = null;
export const actAs = (userId: string) => {
  if (typeof window !== "undefined") person = userId; // trên server, module này dùng chung cho mọi người
};

let left = false;
export const hasLeft = () => left;
/** Rời hẳn trang của người này, không hỏi về chữ chưa lưu: phiên của họ đã hết. */
export function leave(to: string) {
  left = true;
  window.location.replace(to);
}
/** Trang này là của người trước: mở lại từ đầu cho người đang đăng nhập. */
export const leaveForOther = () => leave("/today");
/** `userId` là người mà server vừa dựng một phần trang cho. */
export function checkPerson(userId: string) {
  if (person && person !== userId) leaveForOther();
}

/** Đăng ký nơi hỏi đăng nhập lại khi phiên hết hạn (ReauthDialog). Trả về hàm hủy đăng ký. */
export function onSessionEnd(ask: AskAgain): () => void {
  askAgain = ask;
  return () => {
    if (askAgain === ask) askAgain = null;
  };
}

/**
 * Gọi `/api/v1{path}`, trả về `data` hoặc ném `ApiError`. Mất mạng thì lỗi của `fetch` được giữ nguyên.
 * Mỗi lần gọi là một lệnh mới. Để bấm Lưu nhiều lần hoặc gửi lại sau khi mất mạng chỉ tạo một bản ghi,
 * nơi gọi giữ một `idempotencyKey` cho mỗi lần định lưu và truyền lại đúng khóa đó (xem `useSaveKey`).
 * Phiên đã hết thì chờ người dùng đăng nhập lại rồi gửi lại đúng yêu cầu này, một lần. Nhiều yêu cầu cùng lúc
 * chỉ hỏi một lần. `quiet` là cho việc chạy nền: không hỏi, chỉ ném lỗi.
 */
export const api = <T>(method: Method, path: string, body?: unknown, opts: Options = {}): Promise<T> =>
  call<T>(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json", opts);

/** Gửi nguyên một file làm thân của `PUT`. Phiên hết hạn, lỗi và khóa idempotency như `api`. */
export const upload = <T>(path: string, file: Blob, opts: Options = {}): Promise<T> => call<T>("PUT", path, file, file.type || "application/octet-stream", opts);

/**
 * Gửi một file mới, cùng tên của nó: xin địa chỉ, gửi thẳng vào kho file, rồi báo đã gửi xong. Mỗi lần gọi thêm một file,
 * trừ khi truyền lại đúng khóa cũ.
 */
export async function sendFile<T>(path: string, file: File, opts: Options = {}): Promise<T> {
  const { object, url } = await api<{ object: string; url: string | null }>("POST", path, { name: file.name.toWellFormed(), size: file.size }, opts);
  if (url) {
    const sent = await fetch(url, { method: "PUT", body: file, headers: { "x-upsert": "false" } });
    // 409: lần trước đã tới kho mà câu trả lời bị mất.
    if (!sent.ok && sent.status !== 409) throw new Error(`storage ${sent.status}`);
  }
  return api<T>("POST", `/hub-uploads/${object}`, undefined, { ...opts, idempotencyKey: object });
}

async function call<T>(method: Method, path: string, body: BodyInit | undefined, type: string | undefined, opts: Options): Promise<T> {
  const headers: Record<string, string> = {};
  if (type) headers["Content-Type"] = type;
  if (method !== "GET") headers["Idempotency-Key"] = opts.idempotencyKey ?? crypto.randomUUID();
  // Việc đồng bộ tự so người dùng.
  if (person && !path.startsWith("/sync/")) headers[PERSON_HEADER] = person;
  if (opts.version !== undefined) headers["If-Match"] = `"${opts.version}"`;

  const request = { method, headers, body };
  const send = async () => {
    const response = await fetch(`/api/v1${path}`, request);
    return { response, envelope: (await response.json().catch(() => null)) as Envelope<T> | null };
  };
  let { response, envelope } = await send();
  if (envelope?.error?.code === "UNAUTHENTICATED" && askAgain && !opts.quiet) {
    asking ??= askAgain().finally(() => { asking = null; });
    if (await asking) ({ response, envelope } = await send());
  }
  if (envelope?.error?.code === "OTHER_PERSON") leaveForOther();
  if (envelope?.error) throw new ApiError(envelope.error.code, response.status, envelope.error.details);
  // Proxy hoặc máy chủ web có thể trả trang HTML thay cho hợp đồng.
  if (!response.ok || !envelope) throw new ApiError("INTERNAL", response.status);
  return envelope.data;
}
