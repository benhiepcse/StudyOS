import { expect, test } from "vitest";
import { accountLabel, addressOf, nameOnly, passwordForAuth, minPassword } from "@/shared/auth/account";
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
  for (const short of ["1", "1234", "1234567"]) expect(passwordForAuth(short)).toBe(`studyos-short:${short}`);
  expect(passwordForAuth("12345678")).toBe("12345678");
});

test("app trên mạng đòi mật khẩu từ 8 ký tự; bản trên máy thì không", () => {
  for (const local of ["http://127.0.0.1:54321", "http://localhost:54321"]) expect(minPassword(local)).toBe(1);
  for (const online of ["https://abc.supabase.co", "http://127.0.0.1.example.com", ""]) expect(minPassword(online)).toBe(8);
});
