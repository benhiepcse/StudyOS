import { expect, test } from "vitest";
import { accountLabel, addressOf, nameOnly, minPassword } from "@/shared/auth/account";
import { passwordForAuth } from "@/shared/auth/password";
import { accountProblem } from "@/modules/identity/ui/problems";

test.each([["minhanh", "minhanh"], ["  MinhAnh ", "minhanh"], ["minh.anh_k68-2", "minh.anh_k68-2"], ["a", "a"]])("the name %j signs in and is shown as %s", (typed, shown) => {
  expect(nameOnly(addressOf(typed))).toBe(true);
  expect(accountLabel(addressOf(typed))).toBe(shown);
  expect(accountProblem(typed)).toBeUndefined();
});

test("a real address stays as it is", () => {
  expect(addressOf(" An@Example.com ")).toBe("an@example.com");
  expect(nameOnly("an@example.com")).toBe(false);
  expect(accountLabel("an@example.com")).toBe("an@example.com");
});

test.each(["", "  ", "minh anh", "tên", "-an", "an@", "x".repeat(41)])("%j is no account", (typed) => expect(accountProblem(typed)).toBeTruthy());

test("a password of any length reaches Auth; from eight characters it is left alone", () => {
  for (const short of ["1", "1234", "1234567"]) expect(passwordForAuth(short, null)).toBe(`studyos-short:${short}`);
  expect(passwordForAuth("12345678", null)).toBe("12345678");
});

test("app trên mạng đòi mật khẩu từ 4 ký tự; bản trên máy thì không", () => {
  for (const local of ["http://127.0.0.1:54321", "http://localhost:54321"]) expect(minPassword(local)).toBe(1);
  for (const online of ["https://abc.supabase.co", "http://127.0.0.1.example.com", ""]) expect(minPassword(online)).toBe(4);
});

test("trên mạng, mật khẩu ngắn được trộn với khóa: không đoán được nếu không có khóa", () => {
  const sent = passwordForAuth("1234", "khoa-a");
  expect(sent.length).toBeGreaterThanOrEqual(8);
  expect(Buffer.byteLength(sent)).toBeLessThanOrEqual(72);
  expect(sent).not.toContain("1234");
  expect(passwordForAuth("1234", "khoa-a")).toBe(sent);
  expect(passwordForAuth("1234", "khoa-b")).not.toBe(sent);
  expect(() => passwordForAuth("1234", undefined)).toThrow("TOKEN_SECRET");
  expect(passwordForAuth("mat-khau-dai", "khoa-a")).toBe("mat-khau-dai");
});
