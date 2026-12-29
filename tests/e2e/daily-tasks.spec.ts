import { expect, test, type Page } from "@playwright/test";
import type { CalendarItem } from "../../src/modules/calendar/domain";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight } from "./data";
import { open, signIn } from "./shell";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });
test.afterAll(removeUsers);
test.beforeEach(async ({ context, baseURL, page }) => {
  await signIn(context, baseURL!);
  await open(page, "/settings");
});

const vietnam = (days = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(Date.now() + days * 86_400_000);
const shown = (date: string) => date.split("-").reverse().join("/");
const make = (page: Page, title: string, days?: number, time = "23:59") =>
  call<TaskDTO>(page, "POST", "/tasks", { title, ...(days !== undefined && { due: { date: vietnam(days), time } }) });
const column = (page: Page) => page.getByRole("region", { name: "Nhiệm vụ trong ngày" });
const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true }).locator("visible=true");

async function seed(page: Page) {
  await make(page, "Gửi đề cương báo cáo", -2);
  await make(page, "Viết phần đọc file CSV", 0);
  await make(page, "Đọc trước chương Điện trường của tuần sau thật kỹ để hỏi lại", 1);
  await make(page, "Việc không có hạn");
}

test("the column splits the day, a tick moves a task down and back, and the arrows change the day of both", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await open(page, "/calendar?view=week");
  await expect(group(page, "Quá hạn")).toContainText("Gửi đề cương báo cáo");
  await expect(group(page, "Hôm nay")).toContainText("Viết phần đọc file CSV");
  await expect(column(page)).not.toContainText("Điện trường");
  await expect(column(page)).not.toContainText("Việc không có hạn");
  // No row of deadlines, and no deadline among the items of the calendar.
  await expect(page.getByText("Hạn", { exact: true })).toHaveCount(0);
  await expect(page.locator("[data-item]")).toHaveCount(0);

  await expect(page.getByText("0/2 nhiệm vụ")).toBeVisible();
  await page.getByRole("checkbox", { name: "Xong: Gửi đề cương báo cáo" }).click();
  await expect(group(page, "Đã hoàn thành")).toContainText("Gửi đề cương báo cáo");
  await expect(page.getByText("1/2 nhiệm vụ")).toBeVisible();
  await page.getByRole("checkbox", { name: "Xong: Gửi đề cương báo cáo" }).click();
  await expect(group(page, "Quá hạn")).toContainText("Gửi đề cương báo cáo");

  await page.getByRole("button", { name: "Ngày sau" }).click();
  await expect(page).toHaveURL(new RegExp(`day=${vietnam(1)}`));
  await expect(page.getByText(shown(vietnam(1)), { exact: true })).toBeVisible();
  await expect(column(page)).toContainText("Điện trường");
  await expect(column(page)).not.toContainText("Gửi đề cương");
  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await expect(group(page, "Hôm nay")).toContainText("Viết phần đọc file CSV");
});

test("dragging a task into the calendar makes one session and leaves the due date; the menu does the same by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const task = await make(page, "Vẽ biểu đồ số liệu", 0);
  await open(page, "/calendar?view=day");
  const row = column(page).locator("[data-task-row]");
  const line = page.locator(`[data-time="09:00:00"]`).last();
  await line.scrollIntoViewIfNeeded();
  const to = (await page.locator(`[role=cell][data-date="${vietnam()}"]`).last().boundingBox())!, at = (await line.boundingBox())!, from = (await row.boundingBox())!;
  await page.mouse.move(from.x + 8, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, at.y + 6, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await call<CalendarItem[]>(page, "GET", `/calendar?from=${vietnam()}&to=${vietnam()}&kinds=block`)).length).toBe(1);
  expect((await call<TaskDTO>(page, "GET", `/tasks/${task.id}`)).dueAt).toBe(task.dueAt);
  await expect(row).toHaveCount(1); // the task is not copied

  await column(page).getByRole("button", { name: "Tùy chọn cho Vẽ biểu đồ số liệu" }).press("Enter");
  await page.getByRole("menuitem", { name: "Xếp lịch" }).press("Enter");
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Task" })).toHaveValue("Vẽ biểu đồ số liệu");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the column is readable on a desk and on a phone, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await seed(page);
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "/calendar");
      if (width < 1024) await page.getByRole("button", { name: "Nhiệm vụ", exact: true }).click();
      await expect(group(page, "Quá hạn")).toBeVisible();
      await looksRight(page, `test-results/daily-${colorScheme}-${width}.png`);
    }
  });
}
