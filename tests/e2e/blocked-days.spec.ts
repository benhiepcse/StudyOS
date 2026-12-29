import { expect, test } from "@playwright/test";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { addDays, localParts, showDate } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { call, looksRight } from "./data";
import { hubOf, people } from "./people";
import { open } from "./shell";

test.afterAll(removeUsers);
const day = (n: number) => addDays(localParts(Date.now(), "Asia/Ho_Chi_Minh").date, n);
const typed = (n: number) => showDate(day(n));

test("block some days from the calendar: they are marked, their sessions are moved on request, and they open again", async ({ page, browser, baseURL }) => {
  const [an] = await people(browser, baseURL!, ["Lê An"]);
  await page.context().addCookies(await an!.context.cookies());
  const task = await call<TaskDTO>(an!, "POST", "/tasks", { title: "Báo cáo Nhúng", estimatedMin: 60, due: { date: day(6) } });
  await call(an!, "POST", "/time-blocks", { taskId: task.id, start: { date: day(2), time: "09:00" }, end: { date: day(2), time: "10:00" } });
  const words = await call<TaskDTO>(an!, "POST", "/tasks", { title: "Từ vựng", repeat: { kind: "daily" }, due: { date: day(1) } });

  await open(page, `/calendar?view=week&day=${day(2)}`);
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByRole("menuitem", { name: "Chặn ngày bận" }).click();
  const sheet = page.getByRole("dialog", { name: "Chặn ngày bận" });
  await expect(sheet.getByRole("textbox", { name: "Từ ngày" })).toHaveValue(typed(2));
  await expect(sheet.getByText("Bạn cùng Hub thấy bạn bận")).toBeVisible();
  await sheet.getByRole("textbox", { name: "Từ ngày" }).fill(typed(1));
  await sheet.getByRole("textbox", { name: "Đến ngày" }).fill(typed(0));
  await sheet.getByRole("button", { name: "Chặn", exact: true }).click();
  await expect(sheet.getByRole("textbox", { name: "Đến ngày" })).toHaveAccessibleDescription("Không được trước ngày đầu.");
  await sheet.getByRole("textbox", { name: "Đến ngày" }).fill(typed(2));
  await looksRight(page, "the sheet", "[role=dialog]");
  await sheet.getByRole("button", { name: "Chặn", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("1 việc lặp lại được chuyển sang ngày trống kế tiếp.", { exact: true })).toBeVisible();
  expect(localParts((await call<TaskDTO>(an!, "GET", `/tasks/${words.id}`)).dueAt!, "Asia/Ho_Chi_Minh").date).toBe(day(3));

  const chips = page.getByRole("list", { name: "Ngày đã chặn" });
  await expect(chips.getByRole("listitem")).toHaveCount(1);
  await expect(page.locator(".blocked-day").first()).toBeVisible();
  await expect(page.getByText("1 phiên vẫn nằm trong ngày đã chặn.")).toBeVisible();
  for (const [name, width, height, view] of [["1440", 1440, 900, "week"], ["360", 360, 780, "week"], ["month", 1440, 900, "month"]] as const) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme }); // before the page is opened: changing the theme takes a moment
      await open(page, `/calendar?view=${view}&day=${day(2)}`);
      await expect(chips.getByRole("listitem")).toHaveCount(1);
      await looksRight(page, `${name} ${scheme}`);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `/week?day=${day(2)}`);
  await expect(page.getByText("Đã chặn").first()).toBeVisible();
  await looksRight(page, "week plan");

  await open(page, `/calendar?view=week&day=${day(2)}`);
  await page.getByRole("button", { name: "Xếp lại phiên" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Áp dụng" }).click();
  await expect(page.getByText("vẫn nằm trong ngày đã chặn")).toBeHidden();
  await page.keyboard.press("Escape");
  await chips.getByRole("button", { name: /^Bỏ chặn/ }).click();
  await expect(chips).toBeHidden();
});

test("a hub warns when a deadline falls on a day that who does it has blocked", async ({ page, browser, baseURL }) => {
  const [an, binh] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const { id: hub } = await hubOf([an!, binh!]);
  await page.context().addCookies(await an!.context.cookies());
  await call(binh!, "POST", "/availability/exceptions", { kind: "busy", date: day(3) });
  await open(page, `/hubs/${hub}?tab=board`);
  await page.getByRole("button", { name: "Thêm task đầu tiên" }).click();
  const sheet = page.getByRole("dialog", { name: "Thêm task cho nhóm" });
  await sheet.getByLabel("Tên task").fill("Viết báo cáo");
  await sheet.getByRole("checkbox", { name: "Trần Bình" }).click();
  await sheet.getByLabel("Hạn", { exact: true }).fill(typed(2));
  await sheet.getByLabel("Tên task").focus();
  await expect(sheet.getByText("bận đúng ngày hạn này")).toHaveCount(0);
  await sheet.getByLabel("Hạn", { exact: true }).fill(typed(3));
  await sheet.getByLabel("Tên task").focus();
  await expect(sheet.getByText("Trần Bình bận đúng ngày hạn này. Bạn vẫn lưu được, hoặc chọn ngày khác.")).toBeVisible();
  await sheet.getByText("bận đúng ngày hạn này").scrollIntoViewIfNeeded();
  await sheet.getByRole("button", { name: "Lưu task" }).click();
  await expect(sheet).toBeHidden();
  const card = page.locator("[data-task]").filter({ hasText: "Viết báo cáo" });
  await expect(card.getByText("Hạn vào ngày bận")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, `/hubs/${hub}?tab=board`);
    await expect(card.getByText("Hạn vào ngày bận")).toBeVisible();
    await looksRight(page, `board ${scheme}`);
  }
  await card.locator("button").first().click();
  await expect(page.getByRole("dialog", { name: "Viết báo cáo" }).getByText("Trần Bình bận đúng ngày hạn này.")).toBeVisible();
});
