import { expect, test, type Locator, type Page } from "@playwright/test";
import type { HubTaskDTO, SprintDTO, WorkDTO } from "../../src/modules/hub-tasks/domain";
import { showDate } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";
import { inDays, term } from "./term";

test.afterAll(removeUsers);

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true }).first();
const toast = (page: Page) => page.locator(".toast");
const box = (page: Page, name: string) => part(page, "Nhìn lại Sprint").getByRole("textbox", { name });
const pick = async (page: Page, name: string) => { await button(page, /^Đang xem:/).click(); await page.getByRole("menuitemcheckbox", { name }).click(); };

test("the running sprint: the line, the day under the keyboard and the mouse, the table and the people", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { a, id } = await term(browser, baseURL!);
  await page.context().addCookies(await a.context.cookies());
  await open(page, `/hubs/${id}?tab=insight`);
  const chart = part(page, "Việc còn lại theo ngày"), day = chart.getByRole("slider");
  await expect(button(page, /^Đang xem:/)).toContainText("Sprint 3");
  await expect(chart).toContainText("Còn 4 trong 5 task.");
  await expect(chart.getByRole("table").getByRole("row")).toHaveCount(15); // 14 days and the head
  await expect(chart.locator("[data-end]")).toHaveCount(1);
  await expect(chart).toContainText("Ngày cuối");
  await expect(day).toHaveAttribute("aria-valuetext", /^Hôm nay: Còn 4 task, Đều tay: /);
  await day.focus();
  await page.keyboard.press("Home");
  await expect(chart.locator("[data-tip]")).toContainText("Còn 5 task");
  await expect(day).toHaveAttribute("aria-valuenow", "1");
  await page.keyboard.press("End");
  await expect(chart.locator("[data-tip]")).toContainText("Ngày chưa tới");
  await expect(chart.locator("[data-tip]")).toContainText("Đều tay: 0");
  await page.keyboard.press("Escape");
  await expect(chart.locator("[data-tip]")).toHaveCount(0);
  await day.hover({ position: { x: 2, y: 40 } });
  await expect(chart.locator("[data-tip]")).toContainText("Còn 5 task");
  await chart.getByRole("radio", { name: "Điểm" }).click();
  await expect(chart).toContainText("Còn 13 trong 16 điểm.");

  await expect(part(page, "Xong đúng hạn").getByRole("progressbar", { name: "Sprint này" })).toHaveAttribute("aria-valuetext", "1/1 việc, 100%");
  const load = part(page, "Khối lượng từng người"), names = load.getByRole("table").getByRole("rowheader");
  await expect(names).toHaveText(["Nguyễn Minh An (bạn)", "Trần Thảo Vy", "Lê Quốc Huy", "Phạm Gia Linh"]); // as they joined, whatever they did
  const vy = load.getByRole("img", { name: /^Trần Thảo Vy/ });
  await expect(vy).toHaveAccessibleName("Trần Thảo Vy: 0 đã xong, 1 chưa xong");
  await expect(load).toContainText("Còn khoảng 4 giờ.");
  await expect(load).toContainText("Việc còn lại chưa được ước lượng.");
  await vy.focus();
  await expect(page.getByRole("tooltip")).toContainText("0 đã xong, 1 chưa xong");
  await load.getByRole("radio", { name: "Cả nhóm" }).click();
  await expect(vy).toHaveAccessibleName("Trần Thảo Vy: 2 đã xong, 2 chưa xong");
  const compare = part(page, "Các Sprint đã xong");
  await expect(compare.getByRole("rowheader")).toHaveText(["Sprint 1: Chọn đề tài và linh kiện", "Sprint 2: Mạch nguồn"]);
  await expect(compare).toContainText("6/8 điểm");
  await expect(part(page, "Nhìn lại Sprint")).toContainText("Khi Sprint kết thúc");
  await expect(part(page, "Nhìn lại Sprint").getByRole("textbox")).toHaveCount(0);
});

test("looking back: written, kept when saving fails or somebody was quicker, and asked about before it is left", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { a, b, id, sprints: { one, two } } = await term(browser, baseURL!);
  await page.context().addCookies(await a.context.cookies());
  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await open(page, `/hubs/${id}?tab=insight`);
  await pick(page, "Sprint 2: Mạch nguồn");
  await expect(page).toHaveURL(`/hubs/${id}?tab=insight&of=${two.id}`);
  await expect(part(page, "Việc còn lại theo ngày")).toContainText("Khi kết thúc còn 1 trong 4 task.");
  await expect(part(page, "Xong đúng hạn")).toContainText("Tính trong số việc đã xong và có hạn.");
  const read = async () => (await call<WorkDTO>(a, "GET", `/hubs/${id}/work`)).sprints.find((sprint) => sprint.id === two.id)!, sent = writes(page);
  const save = button(part(page, "Nhìn lại Sprint"), "Lưu phần nhìn lại");
  await box(page, "Điều làm tốt").fill("Hàn mạch nhanh");
  await page.route(`**/sprints/${two.id}/retro`, (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(part(page, "Nhìn lại Sprint").getByRole("alert").last()).toContainText("Không kết nối được");
  await expect(box(page, "Điều làm tốt")).toHaveValue("Hàn mạch nhanh");
  await call(b, "PUT", `/sprints/${two.id}/retro`, { good: null, bad: "Vỏ hộp trễ", next: null }, (await read()).version);
  await save.click();
  await expect(part(page, "Nhìn lại Sprint").getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(box(page, "Điều chưa tốt")).toHaveValue("Vỏ hộp trễ");
  await button(page, "Giữ nội dung của tôi").click();
  // Another sprint is not opened over what is typed.
  page.once("dialog", (question) => question.dismiss());
  await pick(page, "Sprint 1: Chọn đề tài và linh kiện");
  await expect(box(page, "Điều làm tốt")).toHaveValue("Hàn mạch nhanh");
  await save.click();
  await expect(toast(page)).toContainText("Đã lưu phần nhìn lại");
  expect(sent.at(-1)).toMatchObject({ method: "PUT", body: { good: "Hàn mạch nhanh", bad: "Vỏ hộp trễ", next: "" } });
  expect((await read()).retro).toEqual({ good: "Hàn mạch nhanh", bad: "Vỏ hộp trễ", next: null });
  await expect(box(page, "Điều làm tốt")).toHaveValue("Hàn mạch nhanh");
  await pick(page, "Sprint 1: Chọn đề tài và linh kiện"); // nothing to ask about any more
  await expect(page).toHaveURL(new RegExp(`of=${one.id}`));
  await expect(box(page, "Điều làm tốt")).toHaveValue("");
});

test("too little data is said, not drawn", async ({ page, browser, baseURL }) => {
  const [a] = await people(browser, baseURL!, ["Lê An"]) as [Person], { id } = await hubOf([a], "Ôn thi");
  await page.context().addCookies(await a.context.cookies());
  await page.route(`**/hubs/${id}/insight*`, (route) => route.fulfill({ status: 404, json: { error: { code: "INTERNAL" } } }), { times: 1 });
  await open(page, `/hubs/${id}?tab=insight`);
  await expect(page.getByText("Chưa tải được thống kê")).toBeVisible();
  await button(page, "Thử lại").click();
  const chart = part(page, "Việc còn lại theo ngày");
  await expect(chart).toContainText("Chưa có Sprint nào bắt đầu");
  await expect(part(page, "Khối lượng từng người")).toContainText("Chưa giao việc nào cho ai.");
  await expect(part(page, "Xong đúng hạn")).toContainText("chưa có việc nào có hạn được làm xong");
  await expect(part(page, "Các Sprint đã xong")).toContainText("Chưa có Sprint nào đã xong.");
  await expect(page.getByRole("slider")).toHaveCount(0);

  const { id: sprint } = await call<SprintDTO>(a, "POST", `/hubs/${id}/sprints`, { name: "Sprint 1", startOn: inDays(2), endOn: inDays(9) });
  const task = await call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title: "Đọc chương 1", sprintId: sprint });
  await call(a, "POST", `/sprints/${sprint}/start`);
  await open(page, `/hubs/${id}?tab=insight`);
  await expect(chart).toContainText("Chưa tới ngày đầu của Sprint.");
  await call(a, "PATCH", `/sprints/${sprint}`, { startOn: inDays(0) }, (await call<WorkDTO>(a, "GET", `/hubs/${id}/work`)).sprints[0]!.version);
  await call(a, "POST", `/hub-tasks/${task.id}/move`, { sprintId: null });
  await open(page, `/hubs/${id}?tab=insight`);
  await expect(chart).toContainText("Sprint này chưa có task nào.");
  await call(a, "POST", `/hub-tasks/${task.id}/move`, { sprintId: sprint });
  await open(page, `/hubs/${id}?tab=insight`);
  await expect(chart).toContainText("Còn 1 trong 1 task.");
  await expect(chart.getByRole("table")).toContainText(showDate(inDays(9)));
});

for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`the statistics are readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const { a, id, sprints: { two } } = await term(browser, baseURL!);
    await call(a, "PUT", `/sprints/${two.id}/retro`, { good: "Hàn mạch nhanh, chia việc rõ từ đầu.", bad: "Vỏ hộp vẽ trễ vì chờ số đo của mạch.", next: null }, (await call<WorkDTO>(a, "GET", `/hubs/${id}/work`)).sprints.find((one) => one.id === two.id)!.version);
    await page.context().addCookies(await a.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const wrong: string[] = [];
    const check = (where: string, scope?: string) => looksRight(page, where, scope).catch((error) => wrong.push(`${where}: ${error}`));
    const size = (w: number) => page.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
    const shot = async (name: string, full = false) => {
      if (width !== 360 && width !== 1440) return;
      const wide = width === 360 ? 390 : 1440;
      await size(wide);
      await page.waitForTimeout(500);
      if (full) await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await page.screenshot({ path: `docs/screenshots/hub-insight/${name}-${wide}-${colorScheme}.png` });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await size(width);
    };
    await size(width);
    await open(page, `/hubs/${id}?tab=insight`);
    const day = page.getByRole("slider");
    await expect(day).toBeVisible();
    await shot("thong-ke");
    await shot("thong-ke-cuoi", true);
    await check(`statistics ${width}`);
    await day.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("[data-tip]")).toBeVisible();
    await shot("mot-ngay");
    await check(`a day of the chart ${width}`);
    await open(page, `/hubs/${id}?tab=insight&of=${two.id}`);
    await expect(box(page, "Điều làm tốt")).toHaveValue(/Hàn mạch/);
    await shot("sprint-da-xong");
    await shot("nhin-lai", true);
    await check(`a finished sprint ${width}`);
    expect(wrong).toEqual([]);
  });
}
