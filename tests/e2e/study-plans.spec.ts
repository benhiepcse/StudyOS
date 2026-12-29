import { expect, test, type Page } from "@playwright/test";
import type { SessionDTO, StudyPlanDTO } from "@/modules/study-plan/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call, everySize, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// A plan for learning a subject: three steps, what became of each session, and a new arrangement, on the real API.
test.afterAll(removeUsers);
test.beforeEach(async ({ context, baseURL }) => signIn(context, baseURL!));
const SHOTS = "docs/screenshots/dot-12", shoot = process.env.SHOTS === "1";
const button = (page: Page, name: string | RegExp) => page.locator("main").getByRole("button", { name, exact: true });
const step = (page: Page, nr: number) => page.getByRole("group", { name: new RegExp(`^Bước ${nr} trên 3`) });
const OUTLINE = "Chương 1. Tập hợp và logic\n  Mệnh đề\n  Tập hợp\n  Quan hệ\nChương 2. Đồ thị\n  Khái niệm đồ thị\n  Đường đi và chu trình\n  Cây";
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function seed(page: Page, { outline = OUTLINE as string | null, exam = false } = {}) {
  await open(page, "/subjects");
  await call(page, "PATCH", "/availability", { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "08:00", localEnd: "22:00", kind: "available" })), limits: { dailyCapMin: 600, minSessionMin: 25, maxSessionMin: 120, breakMin: 0 } }, 1);
  const { id } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán rời rạc", color: "courses", newSemester: { name: "Học kỳ 1" } });
  if (outline) await call(page, "POST", "/topics/paste", { subjectId: id, text: outline });
  if (exam) await call(page, "POST", "/exams", { title: "Thi cuối kỳ", subjectId: id, start: { date: day(20), time: "09:00" }, durationMin: 90 });
  return id;
}
/** From the subject to the plan, all steps with what they start with. */
async function make(page: Page, subjectId: string): Promise<string> {
  await open(page, `/study-plans/new?subject=${subjectId}`);
  await expect(page.getByText("Đã chọn 6 trên 6 bài.")).toBeVisible();
  await button(page, "Tiếp tục").click();
  await button(page, "Xem trước").click();
  await expect(page.getByRole("heading", { name: /^\d+ phiên, / })).toBeVisible();
  await button(page, "Lưu kế hoạch").click();
  await page.waitForURL(/\/study-plans\/[0-9a-f-]{36}$/);
  return page.url().split("/").at(-1)!;
}
const planOf = (page: Page, id: string) => call<StudyPlanDTO>(page, "GET", `/study-plans/${id}`);
/** As if these sessions had ended a minute ago, one before the other. */
async function end(sessions: SessionDTO[]) {
  for (const [i, one] of [...sessions].reverse().entries()) {
    const minutes = (Date.parse(one.endAt) - Date.parse(one.startAt)) / 60_000, until = new Date(Date.now() - (1 + i * 60) * 60_000);
    await admin`update app.time_blocks set start_at = ${new Date(until.getTime() - minutes * 60_000)}, end_at = ${until} where id = ${one.id}`;
  }
}

test("three steps make a plan: nothing is written before the last one, and back keeps what was chosen", async ({ page }) => {
  const id = await seed(page), sent = writes(page);
  await open(page, "/study-plans");
  await expect(page.getByText("Chưa có kế hoạch học nào")).toBeVisible();
  await page.locator("main").getByRole("link", { name: "Tạo kế hoạch" }).first().click();
  await expect(step(page, 1)).toBeVisible();
  await button(page, "Tiếp tục").click();
  await expect(step(page, 1)).toBeVisible(); // nothing chosen yet
  await page.getByRole("combobox", { name: "Môn hoặc dự án" }).click();
  await page.getByRole("option", { name: "Toán rời rạc" }).click();
  await page.getByRole("checkbox", { name: "Chương 1. Tập hợp và logic" }).click();
  await expect(page.getByText("Đã chọn 3 trên 6 bài.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Chọn tất cả" })).toHaveAttribute("aria-checked", "mixed");
  await page.getByRole("checkbox", { name: "Cây" }).click();
  await page.getByRole("radio", { name: "Lý thuyết và bài tập" }).click();
  await button(page, "Tiếp tục").click();

  await expect(step(page, 2)).toBeFocused();
  await expect(page.getByLabel("Tên kế hoạch")).toHaveValue("Học Toán rời rạc");
  await page.getByLabel("Tên kế hoạch").fill("");
  await button(page, "Xem trước").click();
  await expect(page.getByText("Nhập tên kế hoạch.")).toBeVisible();
  await expect(page.getByLabel("Tên kế hoạch")).toBeFocused();
  await page.getByLabel("Tên kế hoạch").fill("Đồ thị trong tháng này");
  await button(page, "Tùy chỉnh thêm").click();
  await expect(page.getByRole("combobox", { name: "Dành cho luyện tập" })).toContainText("35%");
  await button(page, "Xem trước").click();

  await expect(page.getByRole("heading", { name: /^\d+ phiên, / })).toBeVisible();
  await expect(page.getByText("Chưa có gì được lưu.")).toBeVisible();
  await expect(page.getByText("Luyện tập", { exact: true }).first()).toBeVisible();
  await button(page, "Quay lại").click();
  await expect(page.getByLabel("Tên kế hoạch")).toHaveValue("Đồ thị trong tháng này");
  await button(page, "Xem trước").click();
  expect(sent.filter(({ path }) => path !== "/study-plans/preview")).toEqual([]);
  await button(page, "Lưu kế hoạch").click();
  await page.waitForURL(/\/study-plans\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Đồ thị trong tháng này", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /Chương 2\. Đồ thị/ })).toContainText("0/2 bài");
  expect(sent.filter(({ path, method }) => path === "/study-plans" && method === "POST")).toHaveLength(1);

  // A second plan for the same subject does not take the same lessons.
  await open(page, `/study-plans/new?subject=${id}`);
  await expect(page.getByText("Đã chọn 4 trên 6 bài.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Đường đi và chu trình/ })).toBeDisabled();
});

test("a subject without lessons takes a pasted list in the middle of the first step", async ({ page }) => {
  const id = await seed(page, { outline: null });
  await open(page, `/study-plans/new?subject=${id}`);
  await expect(page.getByText("Môn này chưa có bài nào.")).toBeVisible();
  await button(page, "Dán danh sách").click();
  await page.getByRole("dialog").getByLabel("Danh sách").fill(OUTLINE);
  await page.getByRole("dialog").getByRole("button", { name: "Thêm 8 mục" }).click();
  await expect(page.getByText("Đã chọn 6 trên 6 bài.")).toBeVisible();
});

test("what does not fit is said in minutes with ways out, and one press takes one", async ({ page }) => {
  const id = await seed(page);
  await open(page, `/study-plans/new?subject=${id}`);
  await expect(page.getByText("Đã chọn 6 trên 6 bài.")).toBeVisible();
  await button(page, "Tiếp tục").click();
  await button(page, "Xem trước").click();
  await page.getByRole("radio", { name: "Từng bài" }).click();
  for (const name of ["Mệnh đề", "Cây"]) {
    await button(page, new RegExp(`^${name}`)).click();
    await page.getByRole("dialog").getByLabel("Số phút học và luyện tập").fill("900");
    await page.getByRole("dialog").getByRole("button", { name: "Dùng số này" }).click();
    await expect(button(page, new RegExp(`^${name}`))).toContainText("Tự đặt: 15 giờ");
  }
  const missing = page.getByRole("region", { name: /^Còn thiếu/ });
  await expect(missing).toContainText("App không tự xếp quá số giờ bạn chọn.");
  await expect(missing).toContainText(/tuần \d{2}\/\d{2}/);
  await expect(missing).toContainText(/Dự kiến học xong hết 6 bài\D+, \d{2}\/\d{2}\/\d{4}/);
  if (shoot) await page.screenshot({ path: `${SHOTS}/xem-truoc-thieu-gio.png` });
  await missing.getByRole("button", { name: /^(Học lâu hơn mỗi ngày|Kết thúc muộn hơn)/ }).first().click();
  await expect(missing).toHaveCount(0);
});

test("an exam brings its own plan: before the exam, with the template for it", async ({ page }) => {
  await seed(page, { exam: true });
  await open(page, "/exams");
  await page.getByRole("link", { name: /^Lập kế hoạch ôn thi/ }).click();
  await expect(page.getByRole("radio", { name: "Ôn thi gấp" })).toBeChecked();
  await expect(page.getByText("Đã chọn 6 trên 6 bài.")).toBeVisible();
  await button(page, "Tiếp tục").click();
  await expect(page.getByLabel("Tên kế hoạch")).toHaveValue("Ôn thi Toán rời rạc");
  await expect(page.getByRole("combobox", { name: "Kỳ thi" })).toContainText("Thi cuối kỳ");
  await button(page, "Xem trước").click();
  await page.getByRole("radio", { name: "Lịch" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await button(page, "Lưu kế hoạch").click();
  await expect(page.getByText("Ngày thi")).toBeVisible();
  const plan = await planOf(page, page.url().split("/").at(-1)!);
  expect(plan.sessions.every(({ endAt }) => endAt < plan.examAt!)).toBe(true);
  expect(plan.sessions.some(({ kind }) => kind === "final")).toBe(true);
});

test("after a session the person says what became of it; what is missing is placed again, and can be undone", async ({ page }) => {
  test.slow();
  const id = await make(page, await seed(page)), before = await planOf(page, id);
  const gone = before.sessions.filter(({ kind }) => kind === "learn").slice(0, 3);
  await end(gone);
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Phiên học vừa rồi thế nào?" });
  await expect(card.getByRole("listitem")).toHaveCount(3);
  if (shoot) await page.screenshot({ path: `${SHOTS}/hoi-sau-phien.png` });
  // Newest first: the last of the three is done, the second lacks 30 minutes, the first was not done at all.
  await card.getByRole("listitem").nth(0).getByRole("button", { name: "Đã học xong" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(2);
  await card.getByRole("listitem").nth(0).getByRole("button", { name: "Còn thiếu" }).click();
  await card.getByRole("combobox", { name: "Còn thiếu bao lâu?" }).click();
  await page.getByRole("option", { name: "30 phút" }).click();
  await card.getByRole("button", { name: "Ghi lại" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(1);
  await card.getByRole("button", { name: "Chưa học" }).click();
  const late = page.getByRole("region", { name: "Kế hoạch học cần xếp lại" });
  await expect(late).toContainText("2 phiên chưa học đủ");
  await late.getByRole("button", { name: "Xếp lại" }).click();

  const sheet = page.getByRole("dialog", { name: "Xếp lại kế hoạch học" });
  await expect(sheet.getByRole("heading", { name: "Thay đổi" })).toBeVisible();
  if (shoot) await sheet.screenshot({ path: `${SHOTS}/xep-lai.png` });
  await sheet.getByRole("button", { name: /^Áp dụng \d+ thay đổi/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(late).toHaveCount(0);
  expect((await planOf(page, id)).attention).toMatchObject({ behindMin: 0, missed: 0 });
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(late).toBeVisible();
  expect((await planOf(page, id)).attention.missed).toBe(2);
});

test("the page of a plan: chapters, answers that can change, a mark for what is mastered, edit and stop", async ({ page }) => {
  test.slow();
  const id = await make(page, await seed(page)), plan = await planOf(page, id), first = plan.items[0]!;
  await end(plan.sessions.filter(({ taskId, kind }) => taskId === first.taskId && (kind === "learn" || kind === "practice")));
  await open(page, `/study-plans/${id}`);
  const sessions = page.getByRole("region", { name: "Các phiên" });
  await expect(sessions.getByRole("radio", { name: "Đã qua" })).toBeChecked();
  for (;;) {
    const ask = sessions.getByRole("button", { name: /^Trả lời/ }), left = await ask.count();
    if (!left) break;
    await ask.first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Đã học xong" }).click();
    await expect(ask).toHaveCount(left - 1);
  }
  const row = page.getByRole("button", { name: /Chương 1\. Tập hợp và logic/ });
  await expect(row).toContainText("1/3 bài");
  await page.getByRole("checkbox", { name: `Đã nắm: ${first.title}` }).click();
  await expect.poll(async () => (await planOf(page, id)).items[0]!.mastered).toBe(true);
  if (shoot) for (const theme of ["light", "dark"] as const) { await page.emulateMedia({ colorScheme: theme }); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/ke-hoach-${theme}.png` }); }

  await button(page, "Sửa").click();
  const sheet = page.getByRole("dialog", { name: "Sửa kế hoạch" });
  await sheet.getByLabel("Tên kế hoạch").fill("Toán, học kỳ này");
  await sheet.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Toán, học kỳ này", level: 1 })).toBeVisible();

  await button(page, "Tùy chọn khác").click();
  await page.getByRole("menuitem", { name: "Dừng kế hoạch" }).click();
  await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: /Dừng|Xóa/ }).click();
  await page.waitForURL(/\/study-plans$/);
  await expect(page.getByText("Chưa có kế hoạch học nào")).toBeVisible();
  expect((await call<{ items: unknown[] }>(page, "GET", "/tasks")).items.length).toBeGreaterThan(0);
});

test("the add button leads to every kind of plan, and a plain task still takes one line", async ({ page }) => {
  await open(page, "/today");
  const add = page.locator(".top-bar").getByRole("button", { name: "Thêm nhanh" }), sheet = page.getByRole("dialog", { name: "Thêm nhanh" });
  await add.click();
  await expect(sheet.getByLabel("Tên task")).toBeFocused();
  await looksRight(page, "quick add", "[role=dialog]");
  const big = sheet.getByRole("button", { name: /^Việc lớn/ });
  await big.click();
  await looksRight(page, "quick add, plans", "[role=dialog]");
  await sheet.getByRole("link", { name: /^Mục tiêu dài hạn/ }).click();
  await expect(page.getByRole("dialog", { name: "Thêm mục tiêu" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await add.click();
  await big.click();
  await sheet.getByRole("link", { name: /^Dự án cá nhân/ }).click();
  await expect(page.getByRole("radio", { name: "Học qua dự án" })).toBeChecked();
});

test("the list and the first step fit every size, at both ends of the glass", async ({ page }) => {
  test.slow();
  const subjectId = await seed(page, { exam: true });
  await make(page, subjectId);
  await everySize(page, "/study-plans", () => expect(page.getByRole("link", { name: /Học Toán rời rạc/ })).toBeVisible());
  await everySize(page, `/study-plans/new?subject=${subjectId}`, () => expect(page.getByText("Đã chọn 0 trên 6 bài.")).toBeVisible());
});

test("the settings and the preview fit every size", async ({ page }) => {
  test.slow();
  const subjectId = await seed(page);
  for (const size of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width: size, height: size === 360 ? 780 : 900 });
    await open(page, `/study-plans/new?subject=${subjectId}`);
    await expect(page.getByText("Đã chọn 6 trên 6 bài.")).toBeVisible();
    await button(page, "Tiếp tục").click();
    await button(page, "Tùy chỉnh thêm").click();
    await looksRight(page, `settings ${size} px`);
    await button(page, "Xem trước").click();
    await expect(page.getByRole("heading", { name: /^\d+ phiên, / })).toBeVisible();
    if (shoot) await page.screenshot({ path: `${SHOTS}/xem-truoc-${size}.png` });
    await page.getByRole("radio", { name: "Lịch" }).click();
    await looksRight(page, `preview ${size} px`);
  }
});

test("the page of a plan fits every size", async ({ page }) => {
  test.slow();
  const id = await make(page, await seed(page)), plan = await planOf(page, id);
  await end(plan.sessions.filter(({ kind }) => kind === "learn").slice(0, 2));
  await everySize(page, `/study-plans/${id}`, () => expect(page.getByRole("region", { name: "Các phiên" })).toBeVisible());
});
