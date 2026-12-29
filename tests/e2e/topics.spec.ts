import { expect, test, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { call, everySize, looksRight } from "./data";
import { open, signIn } from "./shell";

// The content of a subject: chapters, sections and lessons, on the production build with the real API.
type Topic = { id: string; name: string; parentId: string | null; position: number; version: number; task: { id: string; status: string } | null };
test.afterAll(removeUsers);
test.beforeEach(async ({ context, baseURL }) => signIn(context, baseURL!));

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const tree = (page: Page) => page.getByRole("list", { name: "Chương, mục và bài" });
const row = (page: Page, name: string) => tree(page).locator("[data-topic]").filter({ has: page.getByText(name, { exact: true }) });
const names = (page: Page) => tree(page).locator("[data-topic] p:first-child").allTextContents();
const menu = async (page: Page, name: string, item: string) => { await tree(page).getByRole("button", { name: `Tùy chọn cho ${name}`, exact: true }).click(); await page.getByRole("menuitem", { name: item }).click(); };
const OUTLINE = "Chương 1. Giới hạn\n  1.1 Giới hạn dãy số\n  1.2 Giới hạn hàm số\nChương 2. Đạo hàm\n  2.1 Quy tắc tính\n  2.2 Ứng dụng\nChương 3. Tích phân";

async function seed(page: Page, text?: string) {
  await open(page, "/subjects");
  const { id } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  if (text) await call(page, "POST", "/topics/paste", { subjectId: id, text });
  await open(page, `/subjects/${id}`);
  return { id, topics: () => call<Topic[]>(page, "GET", `/topics?subjectId=${id}`) };
}

test("a pasted outline is shown first, then becomes the tree; ticking a lesson moves the progress", async ({ page }) => {
  const { topics } = await seed(page);
  await button(page, "Dán danh sách").click();
  const paste = dialog(page, "Dán danh sách");
  await paste.getByLabel("Danh sách").fill(`${OUTLINE}\nChương 3. Tích phân`);
  await expect(paste.getByRole("region", { name: "Xem trước" })).toContainText("trùng tên với một mục cùng cấp");
  await paste.getByLabel("Danh sách").fill(OUTLINE);
  await paste.getByRole("button", { name: "Thêm 7 mục" }).click();
  await expect(paste).toHaveCount(0);
  await expect(tree(page).locator("[data-topic]")).toHaveCount(7);
  await expect(page.getByRole("progressbar", { name: "Đã học" })).toHaveAttribute("aria-valuetext", "0/5 bài");

  await page.getByRole("checkbox", { name: "Đã học: Quy tắc tính" }).click();
  await expect(page.getByRole("progressbar", { name: "Đã học" })).toHaveAttribute("aria-valuetext", "1/5 bài");
  await expect(row(page, "Chương 2. Đạo hàm")).toContainText("1/2");
  expect((await topics()).find(({ name }) => name === "Quy tắc tính")!.task!.status).toBe("completed");
  await page.getByRole("checkbox", { name: "Đã học: Quy tắc tính" }).click();
  await expect(page.getByRole("progressbar", { name: "Đã học" })).toHaveAttribute("aria-valuetext", "0/5 bài");
});

test("chapters and lessons are typed one after another, at the end and in between, and the focus is never lost", async ({ page }) => {
  await seed(page);
  const field = page.getByLabel("Chương mới");
  for (const name of ["Đạo hàm", "Tích phân"]) {
    await field.fill(name);
    await field.press("Enter");
    await expect(row(page, name)).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  await menu(page, "Đạo hàm", "Chèn chương phía dưới");
  await expect(page.getByLabel("Chương mới").first()).toBeFocused();
  await page.keyboard.type("Vi phân");
  await page.keyboard.press("Enter");
  await expect.poll(() => names(page)).toEqual(["Đạo hàm", "Vi phân", "Tích phân"]);
  await page.keyboard.press("Escape");
  await expect(button(page, "Đóng ô thêm")).toHaveCount(0);
  await menu(page, "Đạo hàm", "Thêm mục bên trong");
  for (const name of ["Khái niệm", "Quy tắc"]) {
    await expect(page.getByLabel("Mục mới")).toBeFocused();
    await expect(page.getByLabel("Mục mới")).toHaveValue("");
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(row(page, name)).toBeVisible();
  }
  await page.keyboard.press("Escape");
  expect(await names(page)).toEqual(["Đạo hàm", "Khái niệm", "Quy tắc", "Vi phân", "Tích phân"]);

  await menu(page, "Quy tắc", "Sửa");
  const edit = dialog(page, "Sửa mục");
  await edit.getByLabel("Thời lượng học (phút)").fill("90");
  await edit.getByRole("radio", { name: "Khó" }).click();
  await edit.getByRole("button", { name: "Chọn bài cần học trước" }).click();
  await edit.getByRole("checkbox", { name: "Khái niệm" }).click();
  await edit.getByLabel("Liên kết tài liệu").fill("example.com/quy-tac");
  await button(page, "Lưu thay đổi").click();
  await expect(edit).toHaveCount(0);
  await expect(row(page, "Quy tắc")).toContainText("1 giờ 30 phút");
  await expect(row(page, "Quy tắc")).toContainText("Sau: Khái niệm");
  await expect(row(page, "Quy tắc").getByRole("link", { name: "Tài liệu" })).toHaveAttribute("href", "https://example.com/quy-tac");
  await expect(button(page, "Tùy chọn cho Quy tắc")).toBeFocused();

  await menu(page, "Đạo hàm", "Nhân bản");
  await expect(row(page, "Đạo hàm (bản sao)")).toBeVisible();
  await menu(page, "Đạo hàm (bản sao)", "Xóa chương");
  await expect(dialog(page, "Xóa chương này?")).toContainText("và 2 mục bên trong");
  await dialog(page, "Xóa chương này?").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(row(page, "Đạo hàm (bản sao)")).toHaveCount(0);
  await expect(page.locator("section").filter({ has: page.getByRole("heading", { name: "Nội dung môn" }) })).toBeFocused();
});

test("a lesson is moved with the mouse, the arrow keys and the menu, and what breaks the order is refused", async ({ page }) => {
  const { topics } = await seed(page, OUTLINE);
  await page.setViewportSize({ width: 1280, height: 1400 });
  const grip = (name: string) => button(page, `Đổi chỗ ${name}`);
  const start = (await grip("Chương 3. Tích phân").boundingBox())!, target = (await row(page, "Chương 1. Giới hạn").boundingBox())!;
  await page.mouse.move(start.x + 8, start.y + 12);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y - 20, { steps: 4 });
  await page.mouse.move(target.x + 60, target.y + 4, { steps: 8 });
  await expect(page.locator("[data-drop-mark=ok]")).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(async () => (await names(page))[0]).toBe("Chương 3. Tích phân");
  await expect.poll(async () => (await topics())[0]!.name).toBe("Chương 3. Tích phân");

  await grip("Chương 3. Tích phân").focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await topics())[0]!.name).toBe("Chương 1. Giới hạn");
  await expect(grip("Chương 3. Tích phân")).toBeFocused();

  // Pressed again before the first answer is there: both count, and nothing is said to have changed elsewhere.
  await page.route("**/move", async (route) => { await new Promise((done) => setTimeout(done, 400)); await route.continue(); });
  for (const key of ["ArrowDown", "ArrowUp", "ArrowUp"]) { await page.keyboard.press(key); await page.waitForTimeout(60); }
  await expect.poll(async () => (await topics())[0]!.name).toBe("Chương 3. Tích phân");
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await topics())[0]!.name).toBe("Chương 1. Giới hạn");
  await expect.poll(async () => (await names(page))[0]).toBe("Chương 1. Giới hạn");
  await expect(page.locator(".toast")).toHaveCount(0);
  await page.unroute("**/move");

  await menu(page, "Ứng dụng", "Chuyển tới…");
  const move = dialog(page, "Chuyển “Ứng dụng”");
  await move.getByRole("combobox", { name: /Vào trong/ }).click();
  await page.getByRole("option", { name: "Chương 1. Giới hạn" }).click();
  await move.getByRole("button", { name: "Chuyển", exact: true }).click();
  await expect.poll(() => names(page)).toEqual(["Chương 1. Giới hạn", "Giới hạn dãy số", "Giới hạn hàm số", "Ứng dụng", "Chương 3. Tích phân", "Chương 2. Đạo hàm", "Quy tắc tính"]);

  const list = await topics(), id = (name: string) => list.find((topic) => topic.name === name)!;
  await call(page, "PATCH", `/topics/${id("Giới hạn hàm số").id}`, { needs: [id("Giới hạn dãy số").id] }, id("Giới hạn hàm số").version);
  await page.reload();
  await expect(row(page, "Giới hạn hàm số")).toContainText("Sau: Giới hạn dãy số");
  await menu(page, "Giới hạn hàm số", "Chuyển tới…");
  await page.getByRole("combobox", { name: /Vị trí/ }).click();
  await page.getByRole("option", { name: "Đầu tiên" }).click();
  await expect(dialog(page, "Chuyển “Giới hạn hàm số”").getByRole("alert")).toContainText("phải học trước");
  await expect(button(page, "Chuyển")).toBeDisabled();
});

test("a lesson that has a task asks before it becomes a chapter", async ({ page }) => {
  const { topics } = await seed(page, "Đạo hàm\nTích phân");
  await menu(page, "Đạo hàm", "Tạo task");
  await expect(page.locator(".toast")).toContainText("Đã tạo task");
  await menu(page, "Đạo hàm", "Thêm mục bên trong");
  await page.getByLabel("Mục mới").fill("Khái niệm");
  await page.keyboard.press("Enter");
  await dialog(page, "Chuyển task sang bài bên trong?").getByRole("button", { name: "Chuyển task" }).click();
  await expect(row(page, "Khái niệm")).toBeVisible();
  const [chapter, lesson] = await topics();
  expect(chapter!.task).toBeNull();
  expect(lesson).toMatchObject({ name: "Khái niệm", parentId: chapter!.id, task: { status: "todo" } });
});

test("a task that repeats comes back once it is done, and a goal can take a whole chapter", async ({ page }) => {
  await seed(page, OUTLINE);
  await open(page, "/tasks");
  await button(page, "Thêm task").first().click();
  const add = dialog(page, "Thêm task");
  await add.getByLabel("Tên task").fill("Ôn từ vựng");
  await add.getByRole("button", { name: /^Mỗi ngày/ }).click();
  await expect(add).toContainText("Bỏ trống ngày kết thúc thì lặp lại mãi.");
  await add.getByRole("button", { name: "Tiếp" }).click();
  await add.getByRole("button", { name: "Lưu task" }).click();
  await expect(page.getByRole("main").getByRole("listitem").filter({ hasText: "Ôn từ vựng" })).toContainText("Lặp lại mỗi ngày");
  await page.getByRole("checkbox", { name: "Xong: Ôn từ vựng" }).click();
  await expect(page.locator(".toast").last()).toContainText("Lần tới: ngày mai.");
  await expect(page.getByRole("main").getByRole("listitem").filter({ hasText: "Ôn từ vựng" }).filter({ hasText: "Ngày mai" })).toBeVisible();

  await open(page, "/goals");
  await button(page, "Thêm mục tiêu").first().click();
  const goal = dialog(page, "Thêm mục tiêu");
  await goal.getByLabel("Tên mục tiêu").fill("Xong đạo hàm");
  await goal.getByRole("group", { name: "Chương và bài của Toán cao cấp" }).getByRole("checkbox", { name: "Chương 2. Đạo hàm" }).click();
  await expect(goal.getByRole("checkbox", { name: "Ứng dụng" })).toBeChecked();
  await goal.getByRole("button", { name: "Lưu mục tiêu" }).click();
  await expect(page.getByRole("article", { name: "Xong đạo hàm" })).toContainText("Còn 2 bài chưa có task");
});

test("the content of a subject at every size, light and dark, passes axe and does not overflow", async ({ page }) => {
  test.setTimeout(240_000);
  const { id } = await seed(page, OUTLINE);
  await page.getByRole("checkbox", { name: "Đã học: Quy tắc tính" }).click();
  await expect(page.getByRole("progressbar", { name: "Đã học" })).toHaveAttribute("aria-valuetext", "1/5 bài");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await everySize(page, `/subjects/${id}`, () => expect(tree(page)).toBeVisible());
    await page.setViewportSize({ width: 360, height: 780 });
    await tree(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `docs/screenshots/dot-12/noi-dung-mon-360-${colorScheme}.png` });
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.screenshot({ path: `docs/screenshots/dot-12/noi-dung-mon-1440-${colorScheme}.png` });
  }
});
