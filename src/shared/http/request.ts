import { randomUUID } from "node:crypto";
import type { ZodType } from "zod";
import { vi } from "zod/locales";
import { ApiError, invalid } from "./errors";

/** Đóng gói kết quả hoặc lỗi của `run` theo hợp đồng API, và ghi log lỗi ngoài dự kiến. `Response` (ảnh) được trả nguyên. */
export async function respond(request: Request, run: () => Promise<unknown>): Promise<Response> {
  const requestId = randomUUID();
  const reply = (status: number, body: object) =>
    Response.json({ ...body, request_id: requestId }, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const data = await run();
    return data instanceof Response ? data : reply(200, { data: data ?? null });
  } catch (error) {
    if (!(error instanceof ApiError)) logUnexpected(requestId, request.method, error);
    const { code, status, message, details } = error instanceof ApiError ? error : overloaded(error) ? new ApiError("BUSY", 503) : new ApiError("INTERNAL", 500);
    return reply(status, { error: { code, message, details } });
  }
}

/** Postgres dừng một câu vì quá lâu (57014), chờ khóa quá lâu (55P03), hoặc hết kết nối (53300). */
const overloaded = (error: unknown) => error instanceof Error && "code" in error && ["57014", "55P03", "53300"].includes(String(error.code));

/** `Origin` có mặt và đúng là trang của ứng dụng. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}

export function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw invalid({ _: ["Thân yêu cầu phải là JSON."] });
  }
}

const { localeError } = vi();

export function parse<I>(schema: ZodType<I>, value: unknown): I {
  const result = schema.safeParse(value, { error: localeError });
  const fields: Record<string, string[]> = {};
  if (result.success) {
    for (const path of nulPaths(result.data)) fields[path] = ["Có ký tự không hợp lệ."];
    if (Object.keys(fields).length === 0) return result.data;
    throw invalid(fields);
  }
  for (const issue of result.error.issues) (fields[issue.path.join(".") || "_"] ??= []).push(issue.message);
  throw invalid(fields);
}

/** Đường dẫn của những chữ có ký tự NUL. JSON cho phép ký tự này nhưng Postgres không lưu được. */
export function* nulPaths(value: unknown, path = ""): Generator<string> {
  if (typeof value === "string" && value.includes("\0")) yield path || "_";
  if (typeof value !== "object" || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (key.includes("\0")) yield at;
    yield* nulPaths(child, at);
  }
}

/** Không ghi `message` của lỗi: Postgres chép cả giá trị người dùng nhập vào đó. Chỉ ghi loại lỗi và vị trí. */
function logUnexpected(requestId: string, method: string, error: unknown): void {
  if (!(error instanceof Error)) {
    console.error(`[api] ${requestId} ${method} ${typeof error}`);
    return;
  }
  const { name, message, stack = "" } = error;
  const code = "code" in error && error.code ? ` ${String(error.code)}` : "";
  const at = stack.indexOf(message);
  console.error(`[api] ${requestId} ${method} ${name}${code}${at < 0 ? "" : stack.slice(at + message.length)}`);
}
