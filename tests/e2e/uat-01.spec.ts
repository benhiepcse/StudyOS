import { expect, test, type Page } from "@playwright/test";
import { admin, removeUsers } from "../integration/helpers";
import { open, signIn } from "./shell";

// UAT-01, all through the screens, on the production build: a subject, a task with a deadline and a session for it.
// Today, Week, Calendar and the dashboard agree, and finishing the task changes them.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);

const hourIn = (timeZone: string) => Number(new Intl.DateTimeFormat("en", { timeZone, hour: "2-digit", hourCycle: "h23" }).format());
/** Where it is about noon now, so that a session in two hours is still today. */
const ZONE = ["Asia/Ho_Chi_Minh", "America/New_York", "Europe/London", "Asia/Tokyo"].reduce((best, zone) => (Math.abs(hourIn(zone) - 12) < Math.abs(hourIn(best) - 12) ? zone : best));
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format();
const SHOWN = TODAY.split("-").reverse().join("/");
const START = `${hourIn(ZONE) + 2}:00`, END = `${hourIn(ZONE) + 3}:00`;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const number = (page: Page, label: string) => page.locator("main section").filter({ has: page.locator("p").getByText(label, { exact: true }) }).locator("p").nth(1);

test("a subject, a task and its session show the same everywhere, and finishing the task changes the dashboard", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const { id } = await signIn(context, baseURL!);
  await admin`update app.profiles set timezone = ${ZONE} where id = ${id}`;

  await open(page, "/subjects");
  await button(page, "Thêm môn").first().click();
  const subject = page.getByRole("dialog");
  await subject.getByLabel("Tên môn").fill("Toán cao cấp");
  await subject.getByLabel("Học kỳ").fill("Học kỳ 1");
  await subject.getByRole("button", { name: "Thêm môn" }).click();
  await expect(subject).toHaveCount(0);

  await open(page, "/tasks");
  await button(page, "Thêm task").first().click();
  const task = page.getByRole("dialog", { name: "Thêm task" });
  await task.getByLabel("Tên task").fill("Bài tập đạo hàm");
  await task.getByRole("button", { name: /^Làm một lần/ }).click();
  await task.getByRole("textbox", { name: "Hạn" }).fill(SHOWN);
  await button(page, "Tiếp").click();
  await page.getByRole("combobox", { name: "Môn học" }).click();
  await page.getByRole("option", { name: "Toán cao cấp", exact: true }).click();
  await button(page, "Lưu task").click();
  await expect(task).toHaveCount(0);

  await open(page, "/week");
  await button(page, "Xếp phiên").first().click();
  const session = page.getByRole("dialog", { name: "Xếp phiên" });
  await session.getByRole("combobox", { name: "Task" }).fill("bai tap");
  await page.getByRole("option", { name: /Bài tập đạo hàm/ }).click();
  await expect(session.getByRole("textbox", { name: "Ngày", exact: true })).toHaveValue(SHOWN);
  await session.getByRole("textbox", { name: "Bắt đầu" }).fill(START);
  await session.getByRole("textbox", { name: "Kết thúc" }).fill(END);
  await button(page, "Lưu phiên").click();
  await expect(session).toHaveCount(0);

  const time = new RegExp(`${START.padStart(5, "0")}.${END.padStart(5, "0")}`);
  await expect(page.locator(`[data-day="${TODAY}"] [data-block]`)).toContainText("Bài tập đạo hàm");
  await expect(page.locator(`[data-day="${TODAY}"] [data-block]`)).toContainText(time);
  await open(page, "/today");
  await expect(page.locator("[data-block]")).toContainText(time);
  await expect(page.getByRole("checkbox", { name: "Xong: Bài tập đạo hàm" })).toBeVisible();
  await open(page, "/calendar?view=agenda");
  await expect(page.locator("[data-item]")).toHaveCount(1);
  await expect(page.locator("[data-item]").filter({ hasText: "Phiên làm việc" })).toContainText(time);
  await expect(page.getByRole("button", { name: "Nhiệm vụ", exact: true }).or(page.getByRole("region", { name: "Nhiệm vụ trong ngày" })).first()).toBeVisible();
  await open(page, "/dashboard");
  await expect(number(page, "Hôm nay")).toHaveText("0/1");
  await expect(number(page, "Sắp đến hạn")).toHaveText("1");
  await expect(page.getByRole("region", { name: "Lịch hôm nay" })).toContainText(time);

  // By the menu this time: what the screens have in memory must not be old either.
  const menu = (name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true }).locator("visible=true").click();
  await menu("Kế hoạch"); await menu("Hôm nay");
  await page.getByRole("checkbox", { name: "Xong: Bài tập đạo hàm" }).click();
  await expect(page.locator(".toast")).toContainText("Đã xong “Bài tập đạo hàm”");
  await menu("Tổng quan");
  await expect(number(page, "Hôm nay")).toHaveText("1/1");
  await expect(number(page, "Sắp đến hạn")).toHaveText("0");
  await expect(page.getByRole("group", { name: "Hoàn thành tuần" })).toContainText("1/1 task tuần này");
  await menu("Kế hoạch"); await menu("Lịch");
  await button(page, "Sắp tới").or(page.getByRole("radio", { name: "Sắp tới" })).first().click();
  await expect(page.locator("[data-item]").filter({ hasText: "Phiên làm việc" })).toHaveCount(0); // a coming session of a finished task is hidden
  await expect(page.getByRole("region", { name: "Đã hoàn thành" }).locator("visible=true")).toContainText("Bài tập đạo hàm");
});
