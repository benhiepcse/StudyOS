import { createHash } from "node:crypto";
import type postgres from "postgres";
import { type ZodType, z } from "zod";
import { getUserId } from "@/shared/auth/session";
import { type Tx, withActor } from "@/shared/db/client";
import { ApiError, type ErrorCode, invalid, PERSON_HEADER } from "./errors";
import { gate } from "./gate";
import { nulPaths, parse, parseJson, respond, sameOrigin } from "./request";

export type RouteHandler = (
  request: Request,
  // Next truyền `params: undefined` khi đường dẫn không có đoạn động.
  context: { params?: Promise<Record<string, string>> },
) => Promise<Response>;

type Context<I> = { userId: string; input: I; params: Record<string, string>; version?: number; headers: Headers };

type RouteOptions<I, O, R> = {
  /** Kiểm tra thân JSON; với GET là query string. */
  input?: ZodType<I>;
  /**
   * Thay cho `input` khi thân là một file: quá `max` byte thì trả 413 với mã `tooLarge` mà không đọc hết. `read` chạy trước khi mở transaction,
   * nên việc nặng như giải nén ảnh không giữ kết nối nào; kết quả của nó là `ctx.input`.
   */
  file?: { max: number; tooLarge: ErrorCode; read: (bytes: Buffer, ctx: Pick<Context<I>, "userId" | "params">) => Promise<I> };
  /** Tham số trong đường dẫn; sai thì trả 404. Mặc định mọi tham số phải là UUID. */
  params?: ZodType<Record<string, string>>;
  /** Lệnh ghi: bắt buộc `Idempotency-Key`. Mọi method ngoài GET và HEAD luôn được coi là lệnh ghi. */
  write?: boolean;
  /** Chỉ cho GET ghép nhiều câu truy vấn: mọi phần của câu trả lời đến từ cùng một thời điểm. */
  snapshot?: boolean;
  /** Lệnh sửa: bắt buộc `If-Match`, đưa vào `ctx.version`. `run` tự so và ném `VERSION_CONFLICT`. */
  versioned?: boolean;
  run: (ctx: Context<I> & { tx: Tx }) => Promise<O>;
  /**
   * Chạy sau khi đã lưu; kết quả là thân trả về và không vào `idempotency_keys`, nên mã mời tạo ở đây.
   * Trả `Response` thì nó được gửi nguyên, dùng cho nội dung không phải JSON.
   * Gửi lại cùng khóa thì chạy lại, với `data` là bản JSON đã lưu: `run` chỉ nên trả kiểu có trong JSON, không trả Date.
   * Ném lỗi ở đây không hoàn tác được những gì `run` đã lưu.
   */
  finish?: (data: O, ctx: Omit<Context<I>, "version" | "headers">) => Promise<R>;
};

/** Yêu cầu API chạy cùng lúc. Nhiều hơn số kết nối database, vì phần lớn thời gian của một yêu cầu là chờ Auth và Postgres. */
const requests = gate(48, 2000, 10_000);
/** Theo byte: một file 25 MB chiếm khoảng 100 MB trong lúc lưu, nên mỗi tiến trình mỗi lúc chỉ nhận một file cỡ đó. */
const uploads = gate(30 * 1024 * 1024, 30, 60_000);

const uuidParams = z.record(z.string(), z.guid());

/**
 * Bọc một use case thành route handler theo hợp đồng API. `run` chạy trong một transaction gắn với người
 * đang đăng nhập; ném lỗi thì mọi thứ được hoàn tác, kể cả khóa idempotency.
 */
export function route<I, O, R = O>(opts: RouteOptions<I, O, R>): RouteHandler {
  return (request, context) =>
    respond(request, async () => {
      const params = (await context.params) ?? {}, run = () => requests(1, () => handle(opts, request, params));
      // Chờ nhận file thì chờ ở ngoài, để không giữ chỗ của các yêu cầu nhỏ.
      return opts.file ? uploads(Number(request.headers.get("content-length")) || opts.file.max, run) : run();
    });
}

async function handle<I, O, R>(opts: RouteOptions<I, O, R>, request: Request, rawParams: Record<string, string>) {
  const reading = request.method === "GET" || request.method === "HEAD";
  const writing = opts.write || !reading;
  // Trình duyệt luôn gửi `Origin` với POST/PUT/PATCH/DELETE, nên thiếu nó nghĩa là không phải trang web nào gửi
  // và không có cookie của nạn nhân đi kèm. Lệnh ghi còn cần header `Idempotency-Key`, thứ mà trang khác
  // không gửi được nếu không qua CORS, và API này không mở CORS.
  if (writing && request.headers.has("origin") && !sameOrigin(request)) throw new ApiError("FORBIDDEN", 403);

  const userId = await getUserId();
  if (!userId) throw new ApiError("UNAUTHENTICATED", 401);
  // Trang mở từ trước khi trình duyệt đổi tài khoản: không để nó đọc hay ghi dữ liệu của người mới đăng nhập.
  const page = request.headers.get(PERSON_HEADER);
  if (page !== null && page !== userId) throw new ApiError("OTHER_PERSON", 409);

  const parsedParams = (opts.params ?? uuidParams).safeParse(rawParams);
  if (!parsedParams.success || !nulPaths(parsedParams.data).next().done) throw new ApiError("NOT_FOUND", 404);
  const params = parsedParams.data;

  const key = writing ? idempotencyKey(request) : undefined;
  const version = opts.versioned ? ifMatch(request) : undefined;
  const url = new URL(request.url);
  const bytes = opts.file && (await readAtMost(request, opts.file));
  const body = bytes ? createHash("sha256").update(bytes).digest("hex") : reading ? "" : await request.text();
  const input = bytes ? await opts.file!.read(bytes, { userId, params }) : opts.input
    ? parse(opts.input, reading ? Object.fromEntries(url.searchParams) : parseJson(body))
    : (undefined as I);

  const data = await withActor(userId, async (tx) => {
    const run = async () => ((await opts.run({ userId, tx, input, params, version, headers: request.headers })) ?? null) as O;
    if (!key) return run();
    const command = JSON.stringify([request.method, url.pathname + url.search, version ?? null, body]);
    return once(tx, userId, key, createHash("sha256").update(command).digest("hex"), run);
  }, { snapshot: opts.snapshot });
  return opts.finish ? opts.finish(data, { userId, input, params }) : data;
}

/**
 * Chạy `run` đúng một lần cho mỗi khóa. Khóa được chèn trước khi ghi: yêu cầu thứ hai cùng khóa phải chờ
 * ở câu INSERT đến khi transaction đầu kết thúc, rồi nhận lại kết quả đã lưu, hoặc tự chạy nếu lần đầu thất bại.
 */
async function once<O>(tx: Tx, userId: string, key: string, hash: string, run: () => Promise<O>): Promise<O> {
  const claimed = await tx`
    insert into app.idempotency_keys (user_id, op_id, request_hash, status_code, response_ref)
    values (${userId}, ${key}, ${hash}, 200, '{}')
    on conflict do nothing
    returning op_id`;
  if (claimed.length === 0) {
    const [saved] = await tx`
      select request_hash, response_ref from app.idempotency_keys where user_id = ${userId} and op_id = ${key}`;
    if (saved.request_hash !== hash) throw new ApiError("IDEMPOTENCY_MISMATCH", 409);
    return saved.response_ref.data;
  }
  const data = await run();
  await tx`
    update app.idempotency_keys set response_ref = ${tx.json({ data } as postgres.JSONValue)}
    where user_id = ${userId} and op_id = ${key}`;
  return data;
}

/** Dừng ở byte đầu tiên vượt `max`, kể cả khi `Content-Length` thiếu hay nói dối. */
async function readAtMost(request: Request, { max, tooLarge: code }: { max: number; tooLarge: ErrorCode }): Promise<Buffer> {
  const tooLarge = () => new ApiError(code, 413);
  if (Number(request.headers.get("content-length")) > max) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Ném lỗi trong vòng lặp thì luồng được hủy.
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > max) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function idempotencyKey(request: Request): string {
  const key = z.uuid().safeParse(request.headers.get("idempotency-key"));
  if (!key.success) throw invalid({ "Idempotency-Key": ["Cần một UUID."] });
  return key.data;
}

function ifMatch(request: Request): number {
  // Tối đa 15 chữ số để luôn là số nguyên an toàn của JavaScript.
  const match = /^"([1-9]\d{0,14})"$/.exec(request.headers.get("if-match") ?? "");
  if (!match) throw invalid({ "If-Match": ['Cần số phiên bản trong ngoặc kép, ví dụ "3".'] });
  return Number(match[1]);
}
