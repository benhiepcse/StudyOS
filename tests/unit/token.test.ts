import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { digestOf, readToken, tokenFor } from "@/shared/auth/token";

const ID = "3f0c2a52-6f0e-4a34-9a53-0d4b7c1f2e11";
beforeEach(() => vi.stubEnv("TOKEN_SECRET", "chỉ-dùng-trong-test-".repeat(3)));
afterEach(() => vi.unstubAllEnvs());

it("mã có 26 ký tự base32 thường và tính lại được", () => {
  const token = tokenFor("invite", ID);
  expect(token).toMatch(/^[a-z2-7]{26}$/);
  expect(tokenFor("invite", ID)).toBe(token);
});

it("mã là 130 bit đầu của HMAC-SHA256, để đổi code không làm hỏng mã đã gửi", () => {
  vi.stubEnv("TOKEN_SECRET", "k".repeat(32));
  // Tính độc lập: python -c "import hmac,base64; print(base64.b32encode(hmac.digest(b'k'*32, b'invite:abc', 'sha256'))[:26].lower())"
  expect(tokenFor("invite", "abc")).toBe("3bw4aidgujche3v3ybua2gqz4v");
});

it("khác id hoặc khác khóa thì khác mã", () => {
  const tokens = [tokenFor("invite", ID), tokenFor("invite", randomUUID())];
  vi.stubEnv("TOKEN_SECRET", "x".repeat(32));
  tokens.push(tokenFor("invite", ID));
  expect(new Set(tokens).size).toBe(3);
});

it.each([undefined, "", "ngắn"])("TOKEN_SECRET %j → báo lỗi, không tạo mã đoán được", (secret) => {
  vi.stubEnv("TOKEN_SECRET", secret);
  expect(() => tokenFor("invite", ID)).toThrow("TOKEN_SECRET");
});

it("database chỉ cần SHA-256 của mã", () => {
  const token = tokenFor("invite", ID);
  expect(digestOf(token)).toEqual(createHash("sha256").update(token).digest());
});

it("đọc được mã gõ tay: chữ hoa, khoảng trắng, gạch nối", () => {
  const token = tokenFor("invite", ID);
  const typed = ` ${token.toUpperCase().replace(/(.{5})/g, "$1-").replace("-", " ")}\n`;
  expect(readToken(typed)).toBe(token);
  expect(readToken(token)).toBe(token);
});

it.each(["", "abc", "a".repeat(25), "a".repeat(27), `${"a".repeat(25)}1`, `${"a".repeat(25)}ă`])("không phải mã: %j → null", (text) => {
  expect(readToken(text)).toBeNull();
});
