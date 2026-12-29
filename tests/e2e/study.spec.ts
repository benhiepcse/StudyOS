import { expect, test, type Page } from "@playwright/test";
import type { EventDTO } from "../../src/modules/calendar/domain";
import type { ExamDTO } from "../../src/modules/exams/domain";
import type { GoalDTO } from "../../src/modules/goals/domain";
import type { SubjectGradesDTO } from "../../src/modules/grades/domain";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Exams, grades and goals, on the production build with the real API. The device is a night away from the profile.
const ZONE = "Asia/Ho_Chi_Minh";
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/settings");
});

/** The day `n` days from now, "2026-12-28". */
const day = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() + n * 86_400_000);
const shown = (iso: string) => iso.split("-").reverse().join("/");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const toast = (page: Page) => page.locator(".toast");
const subject = (page: Page, name = "Toán cao cấp", more = {}) => call<{ id: string; version: number }>(page, "POST", "/subjects", { name, color: "courses", newSemester: { name: "Học kỳ 1, 2026–2027" }, ...more });
const makeExam = (page: Page, subjectId: string, title: string, date: string, more = {}) => call<ExamDTO>(page, "POST", "/exams", { subjectId, title, start: { date, time: "07:30" }, durationMin: 90, ...more });
const makeTask = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const makeGoal = (page: Page, title: string, more = {}) => call<GoalDTO>(page, "POST", "/goals", { title, period: "week", dueOn: day(5), ...more });
const finish = (page: Page, { id, version }: TaskDTO) => call<TaskDTO>(page, "POST", `/tasks/${id}/transition`, { to: "completed" }, version);
const saveParts = (page: Page, id: string, version: number, parts: object[]) => call<SubjectGradesDTO>(page, "PUT", `/subjects/${id}/grades`, { mode: "parts", parts }, version);
const THREE = [{ name: "Điểm trong lớp", weight: 10, score: 9 }, { name: "Giữa kỳ", weight: 40, score: 7 }, { name: "Cuối kỳ", weight: 50, score: null }];
async function choose(page: Page, field: string, option: string) {
  await page.getByRole("dialog").getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

// Exams ---------------------------------------------------------------------------

test("an exam is added with the keyboard, counts the days, and is on the calendar at the time of the profile", async ({ page }) => {
  const { id } = await subject(page);
  await open(page, "/exams");
  await expect(page.getByText("Chưa có lịch thi nào")).toBeVisible();
  const sent = writes(page);
  await button(page, "Thêm lịch thi").first().focus();
  await page.keyboard.press("Enter");
  const form = dialog(page, "Thêm lịch thi");
  await expect(form.getByRole("combobox", { name: "Môn học" })).toBeFocused();
  await form.getByLabel("Tên kỳ thi").focus();
  await page.keyboard.press("Enter");
  await expect(form.getByRole("combobox", { name: "Môn học" })).toBeFocused();
  await expect(form.getByRole("combobox", { name: "Môn học" })).toHaveAccessibleDescription("Chọn môn học.");
  await expect(form.getByLabel("Thời gian (phút)")).toHaveAccessibleDescription("Nhập số phút, từ 1 đến 1440.");
  expect(sent).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Toán cao cấp" })).toBeFocused();
  await page.keyboard.press("Enter");
  await form.getByLabel("Tên kỳ thi").fill("Thi cuối kỳ");
  await form.getByRole("textbox", { name: "Ngày thi" }).fill(shown(day(12)));
  await form.getByRole("textbox", { name: "Giờ thi" }).fill("7h30");
  await form.getByLabel("Thời gian (phút)").fill("90");
  await form.getByLabel("Địa điểm").fill("Phòng A101");
  await page.keyboard.press("Enter");
  await expect(form).toHaveCount(0);
  const card = page.getByRole("button", { name: /Thi cuối kỳ/ });
  await expect(card).toContainText("Còn 12 ngày");
  await expect(card).toContainText("07:30–09:00");
  await expect(card).toContainText("Toán cao cấp");
  await expect(card).toContainText("Phòng A101");
  expect(sent.map(({ method, path, body }) => ({ method, path, body }))).toEqual([{ method: "POST", path: "/exams",
    body: { subjectId: id, title: "Thi cuối kỳ", start: { date: day(12), time: "07:30" }, durationMin: 90, location: "Phòng A101", notes: "" } }]);
  const [event] = await call<EventDTO[]>(page, "GET", `/events?from=${day(12)}&to=${day(12)}`);
  expect(event).toMatchObject({ kind: "exam", locked: true, startAt: new Date(`${day(12)}T07:30:00+07:00`).toISOString() });
});

test("the closest exam is first, and those that are over are apart", async ({ page }) => {
  const { id } = await subject(page);
  for (const [title, n] of [["Xa", 30], ["Gần", 1], ["Đã xong", -3]] as const) await makeExam(page, id, title, day(n));
  await open(page, "/exams");
  await expect(page.getByRole("region", { name: "Sắp thi" }).getByRole("button")).toHaveText([/Ngày mai.*Gần/, /Còn 30 ngày.*Xa/]);
  await expect(page.getByRole("region", { name: "Đã thi" }).getByRole("button")).toHaveText([/Đã xong/]);
});

test("in the calendar an exam does not move, says where to change it, and opens the same form, which does move it", async ({ page }) => {
  const { id } = await subject(page), exam = await makeExam(page, id, "Thi giữa kỳ", "2035-01-08");
  await open(page, "/calendar?view=week&day=2035-01-08");
  const item = page.locator("[data-item]").filter({ hasText: "Thi giữa kỳ" }), sent = writes(page);
  const from = (await item.boundingBox())!, to = (await page.locator('[role=cell][data-date="2035-01-10"]').last().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, from.y + 60, { steps: 8 });
  await page.mouse.up();
  await expect(toast(page)).toContainText("Giờ thi luôn khóa trên lịch");
  await expect(page.locator('[data-date="2035-01-08"] [data-item]').filter({ hasText: "07:30–09:00" })).toHaveCount(1);
  expect(sent).toEqual([]);
  await toast(page).getByRole("button", { name: "Mở form" }).click();
  const form = dialog(page, "Sửa lịch thi");
  await form.getByRole("textbox", { name: "Ngày thi" }).fill("09/01/2035");
  await button(page, "Lưu thay đổi").click();
  await expect(form).toHaveCount(0);
  await expect(page.locator('[data-date="2035-01-09"] [data-item]').filter({ hasText: "07:30–09:00" })).toHaveCount(1);
  expect(sent.map(({ path, body }) => [path, body])).toEqual([[`/exams/${exam.id}`, { start: { date: "2035-01-09", time: "07:30" } }]]);
});

test("an exam changed elsewhere: what was typed stays, then it is saved, and it can be deleted", async ({ page }) => {
  const { id } = await subject(page), exam = await makeExam(page, id, "Thi giữa kỳ", day(6));
  await open(page, `/exams?exam=${exam.id}`);
  const form = dialog(page, "Sửa lịch thi");
  await form.getByLabel("Tên kỳ thi").fill("Tên của tôi");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/exams");
  await page.getByRole("button", { name: /Thi giữa kỳ/ }).click();
  await expect(form.getByLabel("Tên kỳ thi")).toHaveValue("Tên của tôi");
  await call(page, "PATCH", `/exams/${exam.id}`, { location: "B2" }, exam.version);
  await button(page, "Lưu thay đổi").click();
  await expect(form.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(form.getByLabel("Tên kỳ thi")).toHaveValue("Tên của tôi");
  await expect(form.getByLabel("Địa điểm")).toHaveValue("B2");
  await button(page, "Lưu thay đổi").click();
  await expect(form).toHaveCount(0);
  expect(await call(page, "GET", `/exams/${exam.id}`)).toMatchObject({ title: "Tên của tôi", location: "B2" });
  await page.getByRole("button", { name: /Tên của tôi/ }).last().click();
  await button(page, "Xóa kỳ thi").click();
  await dialog(page, "Xóa kỳ thi này?").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Chưa có lịch thi nào")).toBeVisible();
});

// Grades --------------------------------------------------------------------------

test("the prediction follows every key before anything is saved; commas are fine, and the focus stays after saving", async ({ page }) => {
  const { id } = await subject(page);
  await open(page, `/subjects/${id}`);
  await page.getByRole("link", { name: "Mở bảng điểm" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Toán cao cấp");
  const standing = page.getByRole("region", { name: "Điểm của môn" });
  await expect(standing).toContainText("Chưa có điểm nào");
  const sent = writes(page), rows = page.getByRole("region", { name: "Cần bao nhiêu điểm" }).getByRole("row");
  await button(page, "Dùng mẫu 10 – 40 – 50").click();
  await expect(page.getByLabel("Tên phần").last()).toBeFocused();
  await expect(rows).toHaveText(["MứcCần đạt", "Atừ 8,58,5", "B+từ 88", "Btừ 77"]);
  const score = (part: string) => page.getByRole("group", { name: part }).getByLabel("Điểm", { exact: true });
  await score("Điểm trong lớp").fill("9");
  await expect(rows).toHaveText(["MứcCần đạt", "Atừ 8,58,5", "B+từ 87,9", "Btừ 76,8"]);
  await score("Giữa kỳ").fill("7,");
  await expect(rows).toHaveText(["MứcCần đạt", "Atừ 8,59,6", "B+từ 88,6", "Btừ 76,6"]);
  await expect(page.getByText("Phần Cuối kỳ cần ít nhất:")).toBeVisible();
  await score("Giữa kỳ").fill("2,5");
  await expect(rows).toHaveText([/Mức/, "Atừ 8,5Không còn đạt được", "B+từ 8Không còn đạt được", "Btừ 7Không còn đạt được"]);
  await score("Giữa kỳ").fill("85");
  await expect(score("Giữa kỳ")).toHaveAccessibleDescription("Nhập số từ 0 đến 10, ví dụ 8,5.");
  await expect(page.getByText("Có ô chưa đúng.")).toBeVisible();
  expect(sent).toEqual([]);
  await page.keyboard.press("Enter");
  expect(sent).toEqual([]);
  await score("Giữa kỳ").fill("8,5");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await expect(score("Giữa kỳ")).toBeFocused();
  await expect(score("Giữa kỳ")).toHaveValue("8,5");
  expect(sent.map(({ method, path, body }) => ({ method, path, body }))).toEqual([{ method: "PUT", path: `/subjects/${id}/grades`,
    body: { mode: "parts", parts: [{ name: "Điểm trong lớp", weight: 10, score: 9 }, { name: "Giữa kỳ", weight: 40, score: 8.5 }, { name: "Cuối kỳ", weight: 50, score: null }] } }]);
  await score("Cuối kỳ").fill("8");
  await expect(standing).toContainText("8,3B+");
  await button(page, "Lưu điểm").click();
  await expect.poll(() => sent.length).toBe(2);
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await page.getByRole("link", { name: "Tất cả môn" }).click();
  await expect(page.locator("main")).toContainText("Điểm tổng kết: 8,3 · B+");
});

test("shares that do not add up to 100 are told and can still be saved, and a part is taken out with the keyboard", async ({ page }) => {
  const { id } = await subject(page);
  await open(page, `/grades/${id}`);
  await button(page, "Dùng mẫu 10 – 40 – 50").click();
  const main = page.locator("main");
  await expect(main).toContainText("Tổng 100%");
  await button(page, "Bỏ Giữa kỳ").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Bỏ Cuối kỳ")).toBeFocused();
  await expect(main).toContainText("Tổng 60%. Còn thiếu 40%");
  await expect(main).toContainText("Các phần mới được 60%.");
  await page.keyboard.press("Enter");
  await expect(button(page, "Bỏ Điểm trong lớp")).toBeFocused();
  await page.getByLabel("Phần trăm").fill("100,5");
  await expect(page.getByLabel("Phần trăm")).toHaveAccessibleDescription("Nhập số từ 0,01 đến 100.");
  await page.getByLabel("Phần trăm").fill("60");
  await button(page, "Lưu điểm").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  expect((await call<SubjectGradesDTO>(page, "GET", `/subjects/${id}/grades`)).parts).toMatchObject([{ name: "Điểm trong lớp", weight: 60, score: null }]);
  await open(page, "/grades"); // the old address of the list
  await expect(page).toHaveURL("/subjects");
  await expect(page.locator("main")).toContainText("Phần trăm: còn thiếu 40%");
});

test("a final score replaces the parts only after a question", async ({ page }) => {
  const { id, version } = await subject(page);
  await saveParts(page, id, version, THREE);
  await open(page, `/grades/${id}`);
  await page.getByRole("radio", { name: "Nhập điểm cuối" }).click();
  await page.getByLabel("Điểm tổng kết").fill("8,49");
  await expect(page.getByRole("region", { name: "Điểm của môn" })).toContainText("8,49B+");
  const sent = writes(page);
  await button(page, "Lưu điểm").click();
  const question = dialog(page, "Bỏ các phần điểm?");
  await expect(question).toContainText("3 phần đang có và điểm của chúng sẽ bị xóa.");
  await question.getByRole("button", { name: "Hủy" }).click();
  await expect(question).toHaveCount(0);
  expect(sent).toEqual([]);
  await button(page, "Lưu điểm").click();
  await question.getByRole("button", { name: "Bỏ và lưu" }).click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  expect(sent.map(({ body }) => body)).toEqual([{ mode: "final", finalScore: 8.49, drop: "parts" }]);
  expect(await call(page, "GET", `/subjects/${id}/grades`)).toMatchObject({ finalScore: 8.49, parts: [] });
});

test("scores that are not saved: leaving asks, and a change elsewhere keeps what was typed", async ({ page }) => {
  const { id, version } = await subject(page), first = await saveParts(page, id, version, THREE);
  await open(page, `/grades/${id}`);
  const score = page.getByRole("group", { name: "Cuối kỳ" }).getByLabel("Điểm", { exact: true });
  await score.fill("9,25");
  let asked = 0;
  page.once("dialog", (question) => { asked++; void question.dismiss(); });
  await page.getByRole("navigation", { name: "Phần của môn học" }).getByRole("link", { name: "Tổng quan" }).click();
  expect(asked).toBe(1);
  await expect(score).toHaveValue("9,25");
  // Elsewhere the first part goes. Kept here, it comes back as a new one.
  await saveParts(page, id, first.version, first.parts.slice(1));
  await button(page, "Lưu điểm").click();
  await expect(page.getByRole("alert").filter({ hasText: "Dữ liệu đã đổi ở nơi khác" })).toBeVisible();
  await expect(score).toHaveValue("9,25");
  await button(page, "Giữ nội dung của tôi").click();
  await button(page, "Lưu điểm").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  const { parts } = await call<SubjectGradesDTO>(page, "GET", `/subjects/${id}/grades`);
  expect(parts.map(({ name, score }) => [name, score])).toEqual([["Điểm trong lớp", 9], ["Giữa kỳ", 7], ["Cuối kỳ", 9.25]]);
});

test("the letters are changed in the settings, and the prediction uses them", async ({ page }) => {
  const { id, version } = await subject(page);
  await saveParts(page, id, version, THREE);
  await open(page, `/grades/${id}`);
  await page.getByRole("link", { name: "Sửa mức điểm" }).click();
  const form = page.getByRole("form", { name: "Mức điểm" });
  await form.getByRole("button", { name: "Thêm mức" }).click();
  await expect(form.getByLabel("Mức", { exact: true }).last()).toBeFocused();
  await page.keyboard.type("C");
  await page.keyboard.press("Tab");
  await page.keyboard.type("7");
  await page.keyboard.press("Enter");
  await expect(form.getByLabel("Từ điểm").last()).toHaveAccessibleDescription("Hai mức không được cùng một mốc điểm.");
  await form.getByLabel("Từ điểm").last().fill("5,5");
  await page.keyboard.press("Enter");
  await expect(form.getByText("Đã lưu.")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("region", { name: "Cần bao nhiêu điểm" }).getByRole("row").last()).toHaveText("Ctừ 5,53,6");
});

// Goals ---------------------------------------------------------------------------

test("a goal takes a whole subject and single tasks of another, and an edit sends only what changed", async ({ page }) => {
  const ielts = await subject(page, "IELTS"), ml = await subject(page, "Machine Learning", { color: "ai" });
  for (const title of ["Unit 1", "Unit 2"]) await makeTask(page, title, { subjectId: ielts.id });
  const chapter = await makeTask(page, "Chương 1", { subjectId: ml.id });
  await makeTask(page, "Chương 2", { subjectId: ml.id });
  await open(page, "/goals");
  await button(page, "Thêm mục tiêu").first().click();
  const form = dialog(page, "Thêm mục tiêu"), sent = writes(page);
  await expect(form.getByLabel("Tên mục tiêu")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(form.getByLabel("Tên mục tiêu")).toHaveAccessibleDescription("Nhập tên mục tiêu.");
  await page.keyboard.type("Đạt IELTS 7.5");
  await form.getByRole("radio", { name: "Năm" }).click();
  await expect(form.getByRole("textbox", { name: "Ngày cuối" })).toHaveValue(`31/12/${day(0).slice(0, 4)}`);
  await choose(page, "Chọn từ môn", "IELTS");
  await form.getByRole("radio", { name: "Cả môn" }).click();
  await expect(form).toContainText("Cả môn IELTS");
  await choose(page, "Chọn từ môn", "Machine Learning");
  await form.getByRole("checkbox", { name: "Chương 1" }).click();
  await expect(form).toContainText("1 task của Machine Learning");
  await button(page, "Lưu mục tiêu").click();
  await expect(form).toHaveCount(0);
  expect(sent[0]).toMatchObject({ method: "POST", path: "/goals", body: { title: "Đạt IELTS 7.5", period: "year", subjectIds: [ielts.id], taskIds: [chapter.id] } });
  const card = page.getByRole("article", { name: "Đạt IELTS 7.5" });
  await expect(card).toContainText("0/3 task");

  await button(page, "Tùy chọn cho Đạt IELTS 7.5").click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  const edit = dialog(page, "Sửa mục tiêu");
  await edit.getByLabel("Tên mục tiêu").fill("IELTS 8.0");
  await button(page, "Bỏ 1 task của Machine Learning").click();
  await edit.getByRole("checkbox", { name: "Chương 1" }).or(edit.getByText("Gồm mọi task")).first().waitFor();
  await choose(page, "Chọn từ môn", "Machine Learning");
  await edit.getByRole("checkbox", { name: "Chương 1" }).click(); // taken out and picked again: no change
  await button(page, "Lưu thay đổi").click();
  await expect(edit).toHaveCount(0);
  expect(sent[1]).toMatchObject({ method: "PATCH", body: { title: "IELTS 8.0" } });
  expect(Object.keys(sent[1]!.body as object)).toEqual(["title"]);
});

test("the tasks stand in the order to do them, and the screen says why", async ({ page }) => {
  const { id } = await subject(page);
  await makeTask(page, "Không hạn", { subjectId: id });
  await makeTask(page, "Hạn mai", { subjectId: id, due: { date: day(1) } });
  await makeTask(page, "Quan trọng", { subjectId: id, priority: "high" });
  await makeGoal(page, "Ôn thi", { subjectIds: [id] });
  await makeGoal(page, "Trễ hạn", { dueOn: day(-2) });
  await open(page, "/goals");
  await expect(page.getByRole("article").getByRole("heading")).toHaveText(["Trễ hạn", "Ôn thi"]);
  await expect(page.getByRole("article", { name: "Trễ hạn" })).toContainText("Quá hạn");
  await expect(page.getByRole("article", { name: "Trễ hạn" })).toContainText("trễ 2 ngày");
  const rows = page.getByRole("article", { name: "Ôn thi" }).getByRole("listitem");
  await expect(rows).toHaveText([/Hạn mai.*Đứng trước vì hạn sớm hơn/, /Quan trọng.*Đứng trước vì ưu tiên cao hơn/, /Không hạn/]);
});

test("ticking keeps the keyboard in the goal; the last tick finishes it with a way to look back, and undoing brings it back", async ({ page }) => {
  const { id } = await subject(page);
  for (const title of ["Một", "Hai", "Ba"]) await makeTask(page, title, { subjectId: id });
  await makeGoal(page, "Xong chương 1", { subjectIds: [id] });
  await open(page, "/goals");
  const tick = (title: string) => page.getByRole("checkbox", { name: `Xong: ${title}`, exact: true });
  await tick("Một").focus();
  await page.keyboard.press("Space");
  const card = page.getByRole("article", { name: "Xong chương 1" });
  await expect(card).toContainText("1/3 task");
  await expect(card.getByRole("listitem").last()).toContainText("Một");
  await expect(tick("Một")).toBeFocused();
  await tick("Hai").focus();
  await page.keyboard.press("Space");
  await expect(card).toContainText("2/3 task");
  await tick("Ba").focus();
  await page.keyboard.press("Space");
  await expect(card).toHaveCount(0);
  const done = toast(page).filter({ hasText: "Đã hoàn thành mục tiêu “Xong chương 1”" });
  await expect(done).toBeVisible();
  await expect(page.getByText("Không còn mục tiêu nào đang làm")).toBeVisible();
  await done.getByRole("button", { name: "Xem lại" }).click();
  const line = page.getByRole("region", { name: "Đã hoàn thành" }).getByRole("button", { name: /Xong chương 1.*3\/3 task/ });
  await expect(line).toHaveAttribute("aria-expanded", "true");
  await expect(line).toBeFocused();
  await expect(page).toHaveURL("/goals");
  await expect(tick("Hai")).toBeChecked();
  await tick("Hai").click();
  await expect(card).toContainText("2/3 task");
  await expect(page.getByRole("region", { name: "Đã hoàn thành" })).toHaveCount(0);
});

test("a goal without tasks says so and offers to pick; deleting it keeps its tasks", async ({ page }) => {
  const task = await makeTask(page, "Đọc sách");
  await makeGoal(page, "Đọc nhiều hơn");
  await open(page, "/goals");
  await button(page, "Chọn task").click();
  const form = dialog(page, "Sửa mục tiêu");
  await form.getByRole("checkbox", { name: "Đọc sách" }).click();
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("article")).toContainText("0/1 task");
  await button(page, "Tùy chọn cho Đọc nhiều hơn").click();
  await page.getByRole("menuitem", { name: "Xóa mục tiêu" }).click();
  await dialog(page, "Xóa mục tiêu này?").getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByText("Chưa có mục tiêu nào")).toBeVisible();
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ title: "Đọc sách", status: "todo" });
});

test("a goal changed elsewhere keeps what was typed", async ({ page }) => {
  const goal = await makeGoal(page, "Đọc sách");
  await open(page, "/goals");
  await button(page, "Tùy chọn cho Đọc sách").click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  const form = dialog(page, "Sửa mục tiêu");
  await form.getByLabel("Tên mục tiêu").fill("Tên của tôi");
  await call(page, "PATCH", `/goals/${goal.id}`, { period: "month" }, goal.version);
  await button(page, "Lưu thay đổi").click();
  await expect(form.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(form.getByLabel("Tên mục tiêu")).toHaveValue("Tên của tôi");
  await expect(form.getByRole("radio", { name: "Tháng" })).toBeChecked();
  await button(page, "Lưu thay đổi").click();
  await expect(form).toHaveCount(0);
  expect(await call(page, "GET", `/goals/${goal.id}`)).toMatchObject({ title: "Tên của tôi", period: "month" });
});

// All three -----------------------------------------------------------------------

test("loading, an error with a way to try again, and a subject that does not exist", async ({ page }) => {
  for (const [path, url, what, after] of [["/exams", "**/api/v1/exams", "lịch thi", "Chưa có lịch thi nào"], ["/goals", "**/api/v1/goals", "mục tiêu", "Chưa có mục tiêu nào"]] as const) {
    let hold = true;
    await page.route(url, async (route) => {
      while (hold) await new Promise((done) => setTimeout(done, 50));
      await route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN" } } });
    });
    await open(page, path);
    await expect(page.getByRole("status", { name: `Đang tải ${what}` })).toBeVisible();
    hold = false;
    await expect(page.getByText(`Chưa tải được ${what}`)).toBeVisible();
    await page.unroute(url);
    await button(page, "Thử lại").click();
    await expect(page.getByText(after)).toBeVisible();
  }
  await open(page, "/grades/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Không tìm thấy môn này")).toBeVisible();
});

test("on a phone the screens are under Thêm, and everything is reached by the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { id, version } = await subject(page);
  await saveParts(page, id, version, THREE);
  for (const [name, path] of [["Lịch thi", "/exams"], ["Mục tiêu", "/goals"]] as const) {
    await page.locator(".tab-bar").getByRole("button", { name: "Thêm màn hình khác" }).press("Enter");
    await dialog(page, "Màn hình khác").getByRole("link", { name, exact: true }).press("Enter");
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  }
  await open(page, `/grades/${id}`);
  const names = [];
  await page.getByRole("radio", { name: "Chia phần" }).focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    names.push(await page.evaluate(() => { const el = document.activeElement as HTMLInputElement; return el.ariaLabel ?? el.labels?.[0]?.textContent; }));
  }
  expect(names).toEqual(["Tên phần", "Phần trăm", "Điểm", "Bỏ Điểm trong lớp", "Tên phần"]);
});

for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`every screen is readable at ${width}, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(400_000);
    const math = await subject(page), physics = await subject(page, "Vật lý đại cương và thí nghiệm dành cho kỹ sư", { color: "tasks" }), done = await subject(page, "Triết học", { color: "grades" }), ielts = await subject(page, "IELTS", { color: "ai" });
    await saveParts(page, math.id, math.version, THREE);
    await saveParts(page, physics.id, physics.version, [{ name: "Thí nghiệm", weight: 60, score: 8 }]);
    const { version } = await call<SubjectGradesDTO>(page, "PUT", `/subjects/${done.id}/grades`, { mode: "final", finalScore: 8.49 }, done.version);
    await call(page, "PATCH", `/subjects/${done.id}`, { archived: true }, version);
    const exam = await makeExam(page, math.id, "Thi cuối kỳ", day(12), { location: "Phòng A101, cơ sở Thủ Đức", notes: "Được mang một tờ A4." });
    await makeExam(page, physics.id, "Kiểm tra giữa kỳ phần cơ học và nhiệt học", day(1));
    await makeExam(page, done.id, "Thi cuối kỳ", day(-8));
    for (const [title, more] of [["Reading, đề 1", { due: { date: day(-1) } }], ["Listening, đề 1", { due: { date: day(2) }, priority: "high" }], ["Viết Task 2 về môi trường, giáo dục và công nghệ", { priority: "high" }], ["Speaking", {}], ["Từ vựng", { priority: "low" }], ["Ngữ pháp", {}]] as const) await makeTask(page, title, { subjectId: ielts.id, ...more });
    await finish(page, await makeTask(page, "Đăng ký thi", { subjectId: ielts.id }));
    const book = await makeTask(page, "Đọc xong một quyển sách", { subjectId: math.id });
    await makeGoal(page, "Đạt IELTS 7.5", { period: "year", dueOn: day(40), subjectIds: [ielts.id] });
    await makeGoal(page, "Nộp bài tập lớn", { dueOn: day(-2) });
    await makeGoal(page, "Đọc sách", { period: "month", taskIds: [book.id] });
    await finish(page, book);

    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    const wrong: string[] = [];
    const check = (where: string, scope?: string) => looksRight(page, where, scope).catch((error) => wrong.push(`${where}: ${error}`));
    const picture = async (name: string) => {
      if (width === 360 || width === 1440) await page.screenshot({ path: `docs/screenshots/study/${name}-${width}-${colorScheme}.png` });
    };
    await open(page, "/exams");
    await expect(page.getByRole("button", { name: /Còn 12 ngày/ })).toBeVisible();
    await check("exams");
    await picture("exams");
    await open(page, "/subjects");
    await expect(page.locator("main")).toContainText("Cần trung bình");
    await check("subjects");
    await picture("subjects");
    await open(page, `/grades/${done.id}`);
    await expect(page.getByRole("region", { name: "Điểm của môn" })).toContainText("8,49B+");
    await check("grade, final");
    await open(page, `/grades/${math.id}`);
    await expect(page.getByRole("region", { name: "Cần bao nhiêu điểm" })).toContainText("9,6");
    await check("grade");
    await picture("grade");
    if (width === 360) {
      await page.getByRole("region", { name: "Cần bao nhiêu điểm" }).evaluate((el) => { el.scrollIntoView({ block: "center" }); });
      await page.waitForTimeout(500); // the first frame after a jump shows glass that just got its filter with square corners
      await picture("grade-prediction");
    }
    await open(page, `/grades/${physics.id}`);
    await expect(page.getByRole("region", { name: "Cần bao nhiêu điểm" })).toContainText("còn thiếu 40%");
    await check("grade, incomplete");
    await open(page, "/goals");
    await expect(page.getByRole("article", { name: "Đạt IELTS 7.5" })).toContainText("1/7 task");
    await page.getByRole("button", { name: /Đọc sách.*1\/1 task/ }).click();
    await expect(page.getByRole("checkbox", { name: "Xong: Đọc xong một quyển sách" })).toBeChecked();
    // The click scrolled the list, and a button cut in half by its edge would be measured on the rim of the glass.
    await page.evaluate(() => { for (const el of document.querySelectorAll("main *")) el.scrollTop = 0; });
    await check("goals");
    await picture("goals");
    await open(page, `/subjects/${math.id}`);
    await expect(page.getByRole("region", { name: "Điểm", exact: true })).toContainText("Cần trung bình");
    await check("subject");
    await picture("subject");
    if (width === 360 || width === 1440) {
      await open(page, `/exams?exam=${exam.id}`);
      await expect(page.getByRole("dialog").getByLabel("Tên kỳ thi")).toHaveValue("Thi cuối kỳ");
      await picture("exam-form");
      await check("exam form", "[role=dialog]");
      await open(page, "/goals");
      await button(page, "Tùy chọn cho Đạt IELTS 7.5").click();
      await page.getByRole("menuitem", { name: "Sửa" }).click();
      await choose(page, "Chọn từ môn", "Toán cao cấp").catch(() => {});
      await picture("goal-form");
      await check("goal form", "[role=dialog]");
      await open(page, "/settings");
      await expect(page.getByRole("form", { name: "Mức điểm" }).getByLabel("Từ điểm").first()).toHaveValue("8,5");
      await check("settings");
      await picture("settings");
    }
    expect(wrong).toEqual([]);
  });
}
