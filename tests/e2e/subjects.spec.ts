import { expect, test, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { call, everySize, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
type Subject = { id: string; name: string; semesterId: string; version: number; notes: string | null };
test.afterAll(removeUsers);

test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/subjects");
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sheet = (page: Page, name = "Thêm môn học") => page.getByRole("dialog", { name });
const toast = (page: Page) => page.locator(".toast");
const seed = (page: Page, name = "Toán cao cấp", semester = "Học kỳ 1", more = {}) =>
  call<Subject>(page, "POST", "/subjects", { name, color: "courses", newSemester: { name: semester }, ...more });

test("the first subject makes its semester too, with the keyboard alone, and is there after a reload", async ({ page }) => {
  const sent = writes(page);
  await button(page, "Thêm môn đầu tiên").focus();
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByLabel("Tên môn")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByLabel("Tên môn")).toHaveAccessibleDescription("Nhập tên môn học.");
  await expect(sheet(page).getByLabel("Học kỳ")).toHaveAccessibleDescription("Nhập tên học kỳ.");
  expect(sent).toEqual([]);
  await page.keyboard.type("Toán cao cấp");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Học kỳ 1");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight"); // held by a finger this picks at once; a press as short as here may only move
  await expect(sheet(page).getByRole("radio").nth(1)).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await sheet(page).getByLabel("Ghi chú").fill("Thi giữa kỳ 40%");
  await button(page, "Thêm môn").last().click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText("Đã thêm môn “Toán cao cấp”");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Học kỳ 1" })).toBeVisible();
  await page.getByRole("link", { name: "Toán cao cấp" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Toán cao cấp");
  await expect(page.getByText("Thi giữa kỳ 40%")).toBeVisible();
  expect(sent.map(({ body }) => body)).toEqual([{ name: "Toán cao cấp", color: "calendar", notes: "Thi giữa kỳ 40%", newSemester: { name: "Học kỳ 1" } }]);
});

test("two presses on a slow network, and a lost answer, still make one subject", async ({ page }) => {
  const sent = writes(page);
  await button(page, "Thêm môn").click();
  await sheet(page).getByLabel("Tên môn").fill("Vật lý");
  await sheet(page).getByLabel("Học kỳ").fill("Học kỳ 1");
  await page.route("**/api/v1/subjects", async (route) => { await route.fetch(); await new Promise((done) => setTimeout(done, 400)); await route.abort(); }, { times: 1 });
  await sheet(page).getByLabel("Tên môn").press("Enter");
  await sheet(page).getByLabel("Tên môn").press("Enter");
  await expect(sheet(page).getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  expect(sent).toHaveLength(1);
  await expect(sheet(page).getByLabel("Tên môn")).toHaveValue("Vật lý");
  // The list behind the form already shows what was made; the form keeps to what it was going to send.
  await expect(page.locator("main").getByText("Vật lý")).toBeVisible();
  await sheet(page).getByLabel("Tên môn").press("Enter");
  await expect(sheet(page)).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(await call<Subject[]>(page, "GET", "/subjects")).toHaveLength(1);
});

test("a new semester with a name that exists is that semester, and the form says so", async ({ page }) => {
  await seed(page);
  await page.reload();
  await button(page, "Thêm môn").click();
  await sheet(page).getByLabel("Tên môn").fill("Vật lý");
  await sheet(page).getByRole("combobox", { name: /^Học kỳ/ }).click();
  await page.getByRole("option", { name: "Học kỳ mới…" }).click();
  await sheet(page).getByLabel("Tên học kỳ mới").fill(" Học kỳ 1 ");
  await expect(sheet(page).getByLabel("Tên học kỳ mới")).toHaveAccessibleDescription("Bạn đã có học kỳ này. Môn sẽ được thêm vào đó.");
  await button(page, "Thêm môn").last().click();
  await expect(toast(page)).toContainText("Môn nằm trong học kỳ có sẵn “Học kỳ 1”.");
  expect(await call<unknown[]>(page, "GET", "/semesters")).toHaveLength(1);
});

test("editing sends only what changed, and nothing at all when nothing did", async ({ page }) => {
  const { id } = await seed(page);
  await open(page, `/subjects/${id}`);
  const sent = writes(page);
  await button(page, "Sửa").click();
  await sheet(page, "Sửa môn học").getByLabel("Tên môn").fill(" Toán cao cấp ");
  await button(page, "Lưu thay đổi").click();
  await expect(sheet(page, "Sửa môn học")).toHaveCount(0);
  expect(sent).toEqual([]);
  await button(page, "Sửa").click();
  await sheet(page, "Sửa môn học").getByLabel("Tên môn").fill("Giải tích 1");
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Giải tích 1");
  expect(sent.map(({ body, version }) => [body, version])).toEqual([[{ name: "Giải tích 1" }, '"1"']]);
});

test("a subject changed elsewhere: the newest data comes, what was typed stays, and the person chooses", async ({ page }) => {
  const { id } = await seed(page);
  await open(page, `/subjects/${id}`);
  const form = sheet(page, "Sửa môn học"), name = form.getByLabel("Tên môn");
  await button(page, "Sửa").click();
  await name.fill("Tên của tôi");
  await call(page, "PATCH", `/subjects/${id}`, { name: "Tên ở máy khác", notes: "Ghi ở máy khác" }, 1);
  await button(page, "Lưu thay đổi").click();
  await expect(form.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(name).toHaveValue("Tên của tôi");
  await expect(form.getByLabel("Ghi chú")).toHaveValue("Ghi ở máy khác");
  await button(page, "Dùng bản mới").click();
  await expect(name).toHaveValue("Tên ở máy khác");
  await expect(form.getByText("Dữ liệu đã đổi ở nơi khác")).toHaveCount(0);

  await name.fill("Tên của tôi");
  await call(page, "PATCH", `/subjects/${id}`, { notes: "Lần nữa" }, 2);
  await button(page, "Lưu thay đổi").click();
  await button(page, "Giữ nội dung của tôi").click();
  await expect(name).toHaveValue("Tên của tôi");
  await button(page, "Lưu thay đổi").click();
  await expect(form).toHaveCount(0);
  expect(await call<Subject>(page, "GET", `/subjects/${id}`)).toMatchObject({ name: "Tên của tôi", notes: "Lần nữa" });
});

test("topics are added with Enter, edited and deleted, and the focus is never lost", async ({ page }) => {
  const { id } = await seed(page);
  await open(page, `/subjects/${id}`);
  const field = page.getByLabel("Chủ đề mới");
  for (const name of ["Đạo hàm", "Tích phân"]) {
    await field.fill(name);
    await field.press("Enter");
    await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  await button(page, "Tùy chọn cho Đạo hàm").click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await sheet(page, "Sửa chủ đề").getByLabel("Ghi chú").fill("Chương 2");
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Chương 2")).toBeVisible();
  await expect(button(page, "Tùy chọn cho Đạo hàm")).toBeFocused();

  await button(page, "Tùy chọn cho Đạo hàm").click();
  await page.getByRole("menuitem", { name: "Xóa chủ đề" }).click();
  await sheet(page, "Xóa chủ đề này?").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByText("Đạo hàm", { exact: true })).toHaveCount(0);
  await expect(sheet(page, "Xóa chủ đề này?")).toHaveCount(0);
  await expect(page.locator("section").filter({ has: page.getByRole("heading", { name: "Chủ đề" }) })).toBeFocused();
});

test("an archived subject leaves the list, can be shown again, and undo brings it back", async ({ page }) => {
  const { id } = await seed(page);
  await open(page, `/subjects/${id}`);
  await button(page, "Tùy chọn khác").click();
  await page.getByRole("menuitem", { name: "Lưu trữ", exact: true }).click();
  await expect(toast(page)).toContainText("Đã lưu trữ môn học");
  await page.getByRole("link", { name: "Tất cả môn" }).click();
  await expect(page.getByText("1 môn đã lưu trữ.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Toán cao cấp" })).toHaveCount(0);
  await page.getByRole("switch", { name: "Hiện môn đã lưu trữ" }).click();
  await expect(page.getByRole("link", { name: /Toán cao cấp/ })).toContainText("Đã lưu trữ");
  await button(page, "Hoàn tác").click();
  await expect(page.getByRole("link", { name: "Toán cao cấp", exact: true })).not.toContainText("Đã lưu trữ");
});

test("deleting a subject says what stays, and its task stays without a subject", async ({ page }) => {
  const { id } = await seed(page);
  const task = await call<{ id: string }>(page, "POST", "/tasks", { title: "Làm bài tập", subjectId: id });
  await open(page, `/subjects/${id}`);
  await button(page, "Tùy chọn khác").click();
  await page.getByRole("menuitem", { name: "Xóa môn học" }).click();
  await expect(sheet(page, "Xóa môn học này?")).toContainText("Task và sự kiện của môn vẫn còn, nhưng không còn thuộc môn nào.");
  await sheet(page, "Xóa môn học này?").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page).toHaveURL("/subjects");
  await expect(page.getByText("Chưa có môn nào trong học kỳ này.")).toBeVisible();
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ title: "Làm bài tập", subjectId: null });
});

test("a semester is renamed, refuses to go while it has subjects, and goes when it is empty", async ({ page }) => {
  const { id, version } = await seed(page);
  await page.reload();
  await button(page, "Tùy chọn cho Học kỳ 1").click();
  await page.getByRole("menuitem", { name: "Đổi tên" }).click();
  await sheet(page, "Đổi tên học kỳ").getByLabel("Tên học kỳ").fill("Kỳ thu");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Kỳ thu" })).toBeVisible();
  const remove = async () => {
    await button(page, "Tùy chọn cho Kỳ thu").click();
    await page.getByRole("menuitem", { name: "Xóa học kỳ" }).click();
    await sheet(page, "Xóa học kỳ này?").getByRole("button", { name: "Xóa", exact: true }).click();
  };
  await remove();
  await expect(sheet(page, "Xóa học kỳ này?").getByRole("alert")).toContainText("Học kỳ này còn môn học");
  await button(page, "Hủy").click();
  await call(page, "DELETE", `/subjects/${id}`, undefined, version);
  await remove();
  await expect(page.getByText("Chưa có môn học nào")).toBeVisible();
  await expect(sheet(page, "Xóa học kỳ này?")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Danh sách môn học" })).toBeFocused();
});

test("loading, an error with a way to try again, and a subject that does not exist", async ({ page }) => {
  let hold = true;
  await page.route("**/api/v1/subjects?*", async (route) => {
    while (hold) await new Promise((done) => setTimeout(done, 50));
    await route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN" } } });
  });
  await page.reload();
  await expect(page.getByRole("status", { name: "Đang tải môn học" })).toBeVisible();
  hold = false;
  await expect(page.getByText("Chưa tải được môn học")).toBeVisible();
  await page.unroute("**/api/v1/subjects?*");
  await button(page, "Thử lại").click();
  await expect(page.getByText("Chưa có môn học nào")).toBeVisible();
  await open(page, "/subjects/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Không tìm thấy môn này")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the subject screens and their form are readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { id } = await seed(page, "Toán cao cấp", "Học kỳ 1, 2026–2027", { notes: "Thi giữa kỳ 40%, cuối kỳ 60%." });
    for (const [name, color] of [["Lập trình Python", "ai"], ["Vật lý đại cương và thí nghiệm dành cho kỹ sư", "tasks"]]) await seed(page, name, "Học kỳ 1, 2026–2027", { color });
    await call(page, "POST", "/topics", { subjectId: id, name: "Giới hạn và đạo hàm", notes: "Chương 1 và 2" });
    await everySize(page, "/subjects", () => expect(page.getByRole("link", { name: "Toán cao cấp" })).toBeVisible());
    await everySize(page, `/subjects/${id}`, () => expect(page.getByText("Giới hạn và đạo hàm")).toBeVisible());
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await button(page, "Sửa").click();
      await looksRight(page, `form ${width} px`, "[role=dialog]");
      await page.keyboard.press("Escape");
      await expect(sheet(page, "Sửa môn học")).toHaveCount(0);
    }
  });
}
