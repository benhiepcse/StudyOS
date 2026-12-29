import { expect, test, type Page } from "@playwright/test";
import { bodyOf, type NoteDTO } from "../../src/modules/notes/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Notes, on the production build with the real API.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/notes");
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const text = (page: Page) => page.getByRole("textbox", { name: "Nội dung ghi chú" });
const list = (page: Page) => page.getByRole("region", { name: "Danh sách ghi chú" });
const saved = (page: Page) => expect(page.getByText("Đã lưu", { exact: true })).toBeVisible();
const make = (page: Page, words: string, folderId: string | null = null) => call<NoteDTO>(page, "POST", "/notes", { body: bodyOf(words), folderId });
const all = async (page: Page) => (await call<{ items: NoteDTO[] }>(page, "GET", "/notes")).items.map(({ title }) => title);

test("a note is written without a save button: the first line is its name, and it is there after a reload", async ({ page }) => {
  await expect(page.getByText("Chưa có ghi chú nào")).toBeVisible();
  const sent = writes(page);
  await button(page, "Ghi chú mới").click();
  await expect(text(page)).toBeFocused();
  await page.waitForTimeout(1200);
  expect(sent).toEqual([]); // nothing is written, so nothing is made
  await page.keyboard.type("Đại số tuyến tính");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ma trận và định thức");
  await saved(page);
  await expect(text(page)).toBeFocused(); // the note got its id, and the cursor stayed
  await page.keyboard.type(", chương 2");
  await expect(list(page).getByRole("button", { name: /Đại số tuyến tính.*chương 2/ })).toBeVisible();
  expect(sent.filter(({ method }) => method === "POST")).toHaveLength(1);
  await expect(page).toHaveURL(/note=[\da-f-]{36}$/);
  await page.reload();
  await expect(text(page).getByRole("heading", { level: 1 })).toHaveText("Đại số tuyến tính");
  await expect(text(page)).toContainText("Ma trận và định thức, chương 2");
  expect(await all(page)).toEqual(["Đại số tuyến tính"]);
});

test("styles, lists and things to tick off are kept; a line becomes a task", async ({ page }) => {
  await button(page, "Ghi chú mới").click();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type("Cuối tuần");
  await page.keyboard.press("Enter");
  await button(page, "Danh sách việc").click();
  await expect(button(page, "Danh sách việc")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Mua vở");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nộp báo cáo");
  await button(page, "Tạo task từ dòng này").click();
  await expect(page.locator(".toast")).toContainText("Đã thêm “Nộp báo cáo”");
  await page.getByRole("checkbox", { name: "Xong: Mua vở" }).check();
  await text(page).getByText("Nộp báo cáo", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await button(page, "Kiểu chữ").click();
  await page.getByRole("menuitemcheckbox", { name: "Đậm" }).click();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type("quan trọng");
  await saved(page);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Xong: Mua vở" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Xong: Nộp báo cáo" })).not.toBeChecked();
  await expect(text(page).locator("strong")).toHaveText("quan trọng");
  expect((await call<{ items: { title: string }[] }>(page, "GET", "/tasks")).items.map(({ title }) => title)).toEqual(["Nộp báo cáo"]);
});

test("going to another note at once loses nothing, and an emptied note is gone", async ({ page }) => {
  const [one, two] = [await make(page, "Một"), await make(page, "Hai")];
  await open(page, `/notes?note=${one.id}`);
  await text(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" và nửa");
  await list(page).getByRole("button", { name: /^Hai/ }).click(); // before the pause has passed
  await expect(text(page)).toHaveText("Hai");
  await list(page).getByRole("button", { name: /^Một/ }).click();
  await expect(text(page)).toHaveText("Một và nửa");
  await list(page).getByRole("button", { name: /^Hai/ }).click();
  await expect(text(page)).toHaveText("Hai");
  await text(page).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await list(page).getByRole("button", { name: /^Một/ }).click();
  await expect(list(page).getByRole("button")).toHaveCount(1);
  expect([await all(page), two.version]).toEqual([["Một và nửa"], 1]);
});

test("without a network it says so and saves by itself later; a change elsewhere never takes what was typed", async ({ page }) => {
  const note = await make(page, "Bài giảng");
  await open(page, `/notes?note=${note.id}`);
  await page.route("**/api/v1/notes/*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
  await text(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" 1");
  await expect(page.getByText("Chưa lưu được, đang thử lại")).toBeVisible();
  await page.unroute("**/api/v1/notes/*");
  await saved(page);
  expect(await all(page)).toEqual(["Bài giảng 1"]);

  const { version } = await call<NoteDTO>(page, "GET", `/notes/${note.id}`);
  await page.route("**/sync/**", (route) => route.abort());
  await page.keyboard.type("2");
  await call(page, "PATCH", `/notes/${note.id}`, { body: bodyOf("Máy khác") }, version);
  const told = page.getByRole("alert").filter({ hasText: "đã được sửa ở nơi khác" });
  await expect(told).toBeVisible();
  await expect(text(page)).toHaveText("Bài giảng 12");
  await told.getByRole("button", { name: "Giữ bản của tôi" }).click();
  await saved(page);
  expect(await all(page)).toEqual(["Bài giảng 12"]);
});

test("pin, folders, search without accents, delete and bring back", async ({ page }) => {
  await make(page, "Ghi chú cũ\nđịnh lý Rolle");
  await make(page, "Ghi chú mới hơn");
  await page.reload();
  const rows = list(page).getByRole("button");
  await expect(rows).toHaveText([/^Ghi chú mới hơn/, /^Ghi chú cũ/]);
  await rows.nth(1).click();
  await button(page, "Tùy chọn ghi chú").click();
  await page.getByRole("menuitem", { name: "Ghim lên đầu" }).click();
  await expect(list(page).getByRole("region", { name: "Đã ghim" })).toContainText("Ghi chú cũ");

  await button(page, "Thư mục mới").click();
  await page.getByLabel("Tên thư mục").fill("Giải tích");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Chưa có ghi chú nào")).toBeVisible();
  await button(page, "Ghi chú mới").click();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type("Tích phân");
  await expect(list(page).getByRole("button", { name: /^Tích phân/ })).toBeVisible();
  const folders = page.getByRole("navigation", { name: "Thư mục ghi chú" });
  await expect(folders.getByRole("button", { name: "Giải tích 1", exact: true })).toHaveAttribute("aria-current", "true");

  await folders.getByRole("button", { name: /^Tất cả ghi chú/ }).click();
  await page.getByRole("searchbox", { name: "Tìm trong ghi chú" }).fill("dinh ly");
  await expect(rows).toHaveText([/^Ghi chú cũ/]);
  await rows.first().click();
  await button(page, "Tùy chọn ghi chú").click();
  await page.getByRole("menuitem", { name: "Xóa ghi chú" }).click();
  await expect(page.getByText("Không tìm thấy ghi chú nào")).toBeVisible();
  await folders.getByRole("button", { name: /^Đã xóa gần đây/ }).click();
  await rows.first().click();
  await expect(text(page)).toHaveAttribute("contenteditable", "false");
  await button(page, "Khôi phục").click();
  await expect(page.getByText("Không có gì ở đây")).toBeVisible();
  expect((await all(page)).sort()).toEqual(["Ghi chú cũ", "Ghi chú mới hơn", "Tích phân"]);

  await folders.getByRole("button", { name: "Tùy chọn cho thư mục Giải tích" }).click();
  await page.getByRole("menuitem", { name: "Xóa thư mục" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(folders).not.toContainText("Giải tích");
  expect(await all(page)).toHaveLength(3);
});

test("quick add and the quick search make and find notes", async ({ page }) => {
  await open(page, "/today");
  await button(page, "Thêm nhanh").click();
  await page.getByRole("dialog").getByRole("radio", { name: "Ghi chú" }).click();
  await page.getByLabel("Nội dung").fill("Ý tưởng đề tài\nhỏi thầy");
  await button(page, "Lưu ghi chú").click();
  await expect(page.locator(".toast")).toContainText("Đã ghi “Ý tưởng đề tài”");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("y tuong");
  await page.getByRole("option", { name: /^Ý tưởng đề tài/ }).click();
  await expect(text(page)).toContainText("hỏi thầy");
});

test("on a phone the list and the note take turns, and Back leads to the list", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await make(page, "Mua đồ");
  await page.reload();
  await list(page).getByRole("button", { name: /^Mua đồ/ }).click();
  await expect(list(page)).toBeHidden();
  await expect(text(page)).toHaveText("Mua đồ");
  await page.goBack();
  await expect(list(page)).toBeVisible();
  await list(page).getByRole("button", { name: /^Mua đồ/ }).click();
  await button(page, "Về danh sách").click();
  await expect(list(page)).toBeVisible();
  await button(page, "Tất cả ghi chú").click();
  await page.getByRole("dialog", { name: "Thư mục" }).getByRole("button", { name: /^Đã xóa gần đây/ }).click();
  await expect(page.getByText("Không có gì ở đây")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`it is readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(240_000);
    const { id } = await call<{ id: string }>(page, "POST", "/note-folders", { name: "Giải tích" });
    const item = (words: string, checked: boolean) => ({ type: "taskItem", attrs: { checked }, content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
    const p = (words: string) => ({ type: "paragraph", content: [{ type: "text", text: words }] });
    const note = await call<NoteDTO>(page, "POST", "/notes", { folderId: id, body: { type: "doc", content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Ôn thi giữa kỳ" }] }, p("Phạm vi: chương 1 đến chương 3. Được mang một tờ A4 viết tay."),
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Việc cần làm" }] },
      { type: "taskList", content: [item("Làm lại đề năm 2025", true), item("Xem lại định lý Rolle và Lagrange", false), item("Hỏi bạn về bài 4", false)] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Công thức hay quên" }] },
      { type: "bulletList", content: ["Tích phân từng phần", "Đổi biến lượng giác"].map((words) => ({ type: "listItem", content: [p(words)] })) }] } });
    await make(page, "Ý tưởng đồ án\nỨng dụng xếp lịch học cho sinh viên, có nhắc việc");
    const pinned = await make(page, "Mật độ học mỗi tuần\n12 giờ, nghỉ Chủ nhật");
    await call(page, "PATCH", `/notes/${pinned.id}`, { pinned: true }, 1);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      if (width === 360) {
        await open(page, "/notes");
        await expect(list(page)).toContainText("Ôn thi giữa kỳ");
        await looksRight(page, "list");
        await page.screenshot({ path: `docs/screenshots/notes/list-360-${colorScheme}.png` });
      }
      await open(page, `/notes?note=${note.id}`);
      await expect(text(page)).toContainText("Đổi biến lượng giác");
      await looksRight(page, `note ${width}`);
      await page.screenshot({ path: `docs/screenshots/notes/note-${width}-${colorScheme}.png` });
    }
  });
}
