import { describe, expect, it } from "vitest";
import { isPublicPath, safeNext } from "@/shared/auth/paths";

describe("safeNext", () => {
  it.each(["/today", "/tasks?view=week&q=to%C3%A1n", "/courses/abc#notes", "/tasks?from=https://a.example//b"])(
    "giữ trang trong app: %s",
    (path) => expect(safeNext(path)).toBe(path),
  );

  it.each([
    undefined,
    null,
    "",
    [["/tasks"]],
    "today",
    "https://evil.example",
    "javascript:alert(1)",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/%2Fevil.example",
    "/%2f%2fevil.example",
    "/%5Cevil.example",
    "%2F%2Fevil.example",
    "/%252Fevil.example",
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e%2f/evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    " //evil.example",
    "/today\r\nSet-Cookie: a=b",
    "/today\0",
    "/%0d%0aSet-Cookie:a=b",
    "/%",
  ])("bỏ địa chỉ không an toàn: %j", (value) => expect(safeNext(value)).toBe("/today"));

  it.each([
    "/sign-in",
    "/sign-in/",
    "/sign-in?next=/tasks",
    "/x/../sign-in",
    "/sign%2Din",
    "/recover",
    "/reset",
    "/auth/callback?code=x",
    "/api/v1/auth/sign-out",
  ])("không quay lại trang đăng nhập hay API: %s", (value) => expect(safeNext(value)).toBe("/today"));
});

describe("isPublicPath", () => {
  it("chỉ mở các trang đăng nhập và trang xem thử", () => {
    for (const path of ["/sign-in", "/recover", "/reset", "/auth/callback", "/ui-playground"]) {
      expect(isPublicPath(path), path).toBe(true);
    }
    for (const path of ["/", "/today", "/sign-up", "/sign-in-x", "/preview/app-icon", "/tasks/sign-in"]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });
});
