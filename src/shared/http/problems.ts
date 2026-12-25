import { ApiError } from "./errors";

/** What to tell the person about a failed request. Errors of a field are the caller's. */
export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "Không kết nối được. Kiểm tra mạng rồi thử lại.";
}

/** No answer, or a broken one: the server may have done what was asked. */
export function unanswered(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}

export function fieldErrors(error: unknown): Record<string, string[] | undefined> {
  const details = error instanceof ApiError && error.code === "VALIDATION" ? error.details : undefined;
  return (details as { fields?: Record<string, string[]> } | undefined)?.fields ?? {};
}

export const isCode = (error: unknown, code: ApiError["code"]) => error instanceof ApiError && error.code === code;
