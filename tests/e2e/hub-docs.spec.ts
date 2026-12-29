import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { call, looksRight } from "./data";
import { hubOf, people } from "./people";
import { open } from "./shell";

test.afterAll(removeUsers);
const pdf = (name: string, size = 2000) => ({ name, mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(size, 65)]) });

test("a hub keeps what it is about, its links and its files", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  const [an, binh] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const { id: hub } = await hubOf([an!, binh!]);
  await call(an!, "POST", `/hubs/${hub}/tasks`, { title: "Viết báo cáo", description: "Mẫu ở https://docs.google.com/document/d/1." });
  await page.context().addCookies(await an!.context.cookies());
  await open(page, `/hubs/${hub}`);
  const docs = page.getByRole("region", { name: "Tài liệu", exact: true }).or(page.locator("[data-guide-id=hub-docs]")).first();

  await docs.getByRole("button", { name: "Sửa giới thiệu nhóm" }).click();
  const sheet = page.getByRole("dialog", { name: "Sửa thông tin nhóm" });
  await sheet.getByLabel("Mô tả").fill("Đồ án IoT: đo nhiệt độ phòng.\nMã nguồn: github.com/nhom/do-an.");
  await sheet.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(docs.getByRole("link", { name: "github.com/nhom/do-an" })).toHaveAttribute("href", "https://github.com/nhom/do-an");

  await docs.getByRole("button", { name: "Thêm link" }).click();
  await docs.getByLabel("Địa chỉ").fill("github.com/nhom/do-an");
  await docs.getByLabel("Tên link").fill("Repo GitHub");
  await docs.getByRole("button", { name: "Lưu link" }).click();
  await expect(docs.getByRole("link", { name: /^Repo GitHub/ })).toHaveAttribute("href", "https://github.com/nhom/do-an");

  // One is refused before it is sent, one by the server; the two good ones are there.
  const files = docs.getByRole("region", { name: /^File/ });
  await docs.getByLabel("Chọn file để tải lên").setInputFiles([pdf("Báo cáo giữa kỳ.pdf", 12_000_000), { name: "virus.exe", mimeType: "", buffer: Buffer.from("MZ") }, { name: "giả.pdf", mimeType: "", buffer: Buffer.from("MZ") }, pdf("Đề bài.pdf")]);
  await expect(files.getByRole("link", { name: /Báo cáo giữa kỳ\.pdf/ })).toBeVisible({ timeout: 20_000 });
  await expect(files.getByRole("link", { name: /Đề bài\.pdf/ })).toBeVisible();
  await expect(files.getByRole("alert")).toHaveText([/Chưa nhận loại file này/, /không khớp với đuôi file/]);
  await expect(files.getByRole("button", { name: "Thử lại virus.exe" })).toHaveCount(0);
  await looksRight(page, "docs with failures");
  await files.getByRole("button", { name: "Bỏ qua virus.exe" }).click();
  await files.getByRole("button", { name: "Bỏ qua giả.pdf" }).click();
  await expect(files.getByRole("alert")).toHaveCount(0);

  const download = page.waitForEvent("download");
  await files.getByRole("link", { name: /Báo cáo giữa kỳ\.pdf/ }).click();
  const got = await download;
  expect(got.suggestedFilename()).toBe("Báo cáo giữa kỳ.pdf");
  expect(readFileSync(await got.path()).equals(pdf("", 12_000_000).buffer)).toBe(true);

  // In a task, and then in the list of the hub too.
  await open(page, `/hubs/${hub}?tab=board`);
  await page.locator("[data-task]").filter({ hasText: "Viết báo cáo" }).locator("button").first().click();
  const panel = page.getByRole("dialog", { name: "Viết báo cáo" });
  await expect(panel.getByRole("link", { name: "https://docs.google.com/document/d/1" })).toBeVisible();
  await panel.getByLabel("Chọn file để tải lên").setInputFiles(pdf("Sơ đồ.pdf"));
  await expect(panel.getByRole("link", { name: /Sơ đồ\.pdf/ })).toBeVisible();
  await panel.getByRole("link", { name: /Sơ đồ\.pdf/ }).scrollIntoViewIfNeeded();
  await looksRight(page, "task with a file");

  for (const [width, height] of [[1440, 1000], [768, 1024], [360, 780]] as const) for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, `/hubs/${hub}`);
    await expect(docs.getByText("Trong task “Viết báo cáo”")).toBeVisible();
    await docs.scrollIntoViewIfNeeded();
    await looksRight(page, `docs ${width} ${scheme}`);
  }

  await files.getByRole("button", { name: "Xóa file Đề bài.pdf" }).click();
  await page.getByRole("dialog", { name: "Xóa file này?" }).getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(files.getByRole("link", { name: /Đề bài\.pdf/ })).toHaveCount(0);
});

test("a file that could not be sent can be sent again, and is there once", async ({ page, browser, baseURL }) => {
  const [an, binh] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const { id: hub } = await hubOf([an!, binh!]);
  await page.context().addCookies(await an!.context.cookies());
  await open(page, `/hubs/${hub}`);
  // The server does it, and the answer is lost.
  await page.route("**/files", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await page.getByLabel("Chọn file để tải lên").setInputFiles(pdf("Đề bài.pdf"));
  await page.getByRole("button", { name: "Thử lại Đề bài.pdf" }).click();
  await expect(page.getByRole("button", { name: "Thử lại Đề bài.pdf" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Đề bài\.pdf/ })).toHaveCount(1);
  expect((await call<{ files: unknown[] }>(an!, "GET", `/hubs/${hub}/docs`)).files).toHaveLength(1);
});
