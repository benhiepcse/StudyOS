import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { CommentDTO, HubTaskDetailDTO, HubTaskDTO, LabelDTO, WorkDTO } from "../../src/modules/hub-tasks/domain";
import { addDays, localParts } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";

test.afterAll(removeUsers);

const TASK = "Gửi dữ liệu qua MQTT";
const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const panel = (page: Page) => page.getByRole("dialog", { name: TASK });
const part = (page: Page, name: string) => panel(page).getByRole("region", { name });
const card = (page: Page, title = TASK) => page.locator("[data-task]").filter({ hasText: title });
const menuItem = (page: Page, name: string) => page.getByRole("menuitem", { name });

/** Two people, a hub with one task, and the browser of the first with the task open. */
async function scene(page: Page, browser: Browser, baseURL: string) {
  const [a, b] = await people(browser, baseURL, ["Lê An", "Trần Bình"]) as [Person, Person];
  const { id: hub } = await hubOf([a, b], "Đồ án Nhúng K68");
  const { id: task } = await call<HubTaskDTO>(a, "POST", `/hubs/${hub}/tasks`, { title: TASK });
  await page.context().addCookies(await a.context.cookies());
  return {
    a, b, hub, task, path: `/hubs/${hub}?tab=board&task=${task}`,
    work: () => call<WorkDTO>(a, "GET", `/hubs/${hub}/work`),
    detail: () => call<HubTaskDetailDTO>(a, "GET", `/hub-tasks/${task}`),
  };
}
/** Opens a page, and waits until it hears of changes. */
async function listen(page: Page, path: string) {
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, path);
  await listening;
}

test("small steps with the keyboard: add, tick, rename and delete; the card counts them", async ({ page, browser, baseURL }) => {
  const { path, detail } = await scene(page, browser, baseURL!);
  await open(page, path);
  const steps = part(page, "Việc nhỏ"), field = steps.getByLabel("Việc nhỏ mới");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription("Nhập tên việc nhỏ.");
  for (const [i, title] of ["Tạo kết nối", "Gửi nhiệt độ", "Đo độ trễ"].entries()) {
    await field.fill(title);
    await field.press("Enter");
    await expect(steps.getByRole("checkbox")).toHaveCount(i + 1);
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  // Two quick ticks: both show at once, and both are saved.
  await steps.getByRole("checkbox", { name: "Tạo kết nối" }).press("Space");
  await steps.getByRole("checkbox", { name: "Gửi nhiệt độ" }).press("Space");
  await expect(steps.getByRole("heading")).toHaveText("Việc nhỏ2/3 đã xong");
  await expect.poll(async () => (await detail()).checklist.map(({ done }) => done)).toEqual([true, true, false]);
  await expect(card(page)).toContainText("Việc nhỏ đã xong: 2/3");

  await button(steps, "Tùy chọn cho Đo độ trễ").press("Enter");
  await menuItem(page, "Đổi tên").press("Enter");
  const rename = page.getByRole("dialog", { name: "Đổi tên việc nhỏ" });
  await rename.getByLabel("Tên việc nhỏ").fill("Đo độ trễ 100 lần");
  await rename.getByLabel("Tên việc nhỏ").press("Enter");
  await expect(rename).toHaveCount(0);
  await expect(steps.getByRole("checkbox", { name: "Đo độ trễ 100 lần" })).toBeVisible();

  await button(steps, "Tùy chọn cho Tạo kết nối").press("Enter");
  await menuItem(page, "Xóa việc nhỏ").press("Enter");
  await expect(steps.getByRole("checkbox")).toHaveCount(2);
  await expect(button(steps, "Tùy chọn cho Gửi nhiệt độ")).toBeFocused();
  await expect(card(page)).toContainText("Việc nhỏ đã xong: 1/2");
});

test("a step whose answer is lost keeps its text, and sending it again does not make two", async ({ page, browser, baseURL }) => {
  const { path, detail } = await scene(page, browser, baseURL!);
  await open(page, path);
  const steps = part(page, "Việc nhỏ"), field = steps.getByLabel("Việc nhỏ mới"), sent = writes(page);
  await page.route("**/checklist", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await field.fill("Tạo kết nối");
  await field.press("Enter");
  await expect(steps.getByRole("alert").last()).toContainText("Không kết nối được");
  await expect(field).toHaveValue("Tạo kết nối");
  await button(steps, "Thêm").click();
  await expect(field).toHaveValue("");
  await expect(steps.getByRole("checkbox")).toHaveCount(1);
  expect(sent.map(({ key }) => key)).toEqual([sent[0]!.key, sent[0]!.key]);
  expect((await detail()).checklist).toHaveLength(1);

  // A tick that is refused goes back, and says so.
  await page.route("**/hub-checklist/*", (route) => route.abort(), { times: 1 });
  await steps.getByRole("checkbox").click();
  await expect(page.getByText("Chưa lưu được việc nhỏ").first()).toBeVisible();
  await expect(steps.getByRole("checkbox")).not.toBeChecked();
});

test("links: only real addresses, the true host beside the name, opened without telling where from", async ({ page, browser, baseURL }) => {
  const { a, path, task, detail } = await scene(page, browser, baseURL!);
  await call(a, "POST", `/hub-tasks/${task}/links`, { url: "https://drive.google.com@evil.example/x", title: "Google Drive của nhóm" });
  await open(page, path);
  const links = part(page, "Liên kết");
  await expect(links.getByRole("link")).toContainText("evil.example");
  await button(links, "Thêm link").press("Enter");
  await expect(links.getByLabel("Địa chỉ")).toBeFocused();
  await links.getByLabel("Địa chỉ").fill("javascript:alert(1)");
  await links.getByLabel("Địa chỉ").press("Enter");
  await expect(links.getByLabel("Địa chỉ")).toHaveAccessibleDescription(/chưa đúng/);
  await expect(links.getByLabel("Tên link")).toHaveAccessibleDescription("Nhập tên link.");
  await links.getByLabel("Địa chỉ").fill("docs.oasis-open.org/mqtt");
  await links.getByLabel("Tên link").fill("Chuẩn MQTT 5");
  await links.getByLabel("Tên link").press("Enter");
  const added = links.getByRole("link", { name: /Chuẩn MQTT 5/ });
  await expect(added).toContainText("docs.oasis-open.org");
  await expect(added).toHaveAttribute("href", "https://docs.oasis-open.org/mqtt");
  await expect(added).toHaveAttribute("rel", "noopener noreferrer");
  await expect(added).toHaveAttribute("target", "_blank");
  await expect(button(links, "Thêm link")).toBeFocused();
  await expect(card(page)).toContainText("2 link");

  await button(links, "Xóa link Google Drive của nhóm").press("Enter");
  await button(page.getByRole("dialog", { name: "Xóa link này?" }), "Xóa").click();
  await expect(links.getByRole("link")).toHaveCount(1);
  await expect(links).toBeFocused();
  expect((await detail()).links.map(({ title }) => title)).toEqual(["Chuẩn MQTT 5"]);
});

test("labels: make one on a task, pick, rename, filter by it, and delete it; somebody else's change is kept", async ({ page, browser, baseURL }) => {
  const { a, b, hub, task, path, work } = await scene(page, browser, baseURL!);
  await call(a, "POST", `/hubs/${hub}/tasks`, { title: "Task khác" });
  await open(page, path);
  await button(panel(page), "Gắn nhãn").press("Enter");
  await button(page.getByRole("dialog", { name: "Nhãn của task" }), "Tạo nhãn").press("Enter");
  const make = page.getByRole("dialog", { name: "Tạo nhãn" });
  await make.getByLabel("Tên nhãn").fill("Phần mềm");
  await make.getByRole("radio", { name: "Hổ phách" }).click();
  await button(make, "Tạo nhãn").click();
  await expect(make).toHaveCount(0);
  await expect(button(panel(page), "Đổi nhãn")).toBeFocused();
  await expect(card(page)).toContainText("Nhãn: Phần mềm");
  const { labels: [soft] } = await work();
  expect(soft).toMatchObject({ name: "Phần mềm", color: "tasks" });

  // Somebody else has just put another label on it, and this page has not heard of it.
  const urgent = await call<LabelDTO>(b, "POST", `/hubs/${hub}/labels`, { name: "Gấp", color: "exams" });
  const demo = await call<LabelDTO>(b, "POST", `/hubs/${hub}/labels`, { name: "Demo", color: "focus" });
  await expect(async () => {
    await button(panel(page), "Đổi nhãn").click();
    await expect(page.getByRole("checkbox", { name: "Demo" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.route("**/work", (route) => route.abort());
  await call(b, "PUT", `/hub-tasks/${task}/labels`, { labelIds: [soft!.id, urgent.id] }, (await work()).tasks.find(({ id }) => id === task)!.version);
  await page.unroute("**/work");
  await page.getByRole("checkbox", { name: "Demo" }).press("Space");
  await expect.poll(async () => (await work()).tasks.find(({ id }) => id === task)!.labelIds.toSorted()).toEqual([soft!.id, urgent.id, demo.id].toSorted());
  await expect(page.getByRole("checkbox", { name: "Gấp" })).toBeChecked();

  // The same name twice is refused in the form.
  await button(page, "Sửa nhãn Demo").click();
  const edit = page.getByRole("dialog", { name: "Sửa nhãn" });
  await edit.getByLabel("Tên nhãn").fill("gấp");
  await button(edit, "Lưu nhãn").click();
  await expect(edit.getByLabel("Tên nhãn")).toHaveAttribute("aria-invalid", "true");
  await edit.getByLabel("Tên nhãn").fill("Buổi demo");
  await button(edit, "Lưu nhãn").click();
  await expect(edit).toHaveCount(0);
  await expect(card(page)).toContainText("Buổi demo");

  // Filtering.
  await button(panel(page), "Đóng").click();
  await expect(panel(page)).toHaveCount(0);
  await button(page, "Lọc").click();
  await page.getByRole("checkbox", { name: "Phần mềm" }).click();
  await expect(card(page, "Task khác")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`label=${soft!.id}`));
  await page.reload();
  await expect(card(page)).toBeVisible();
  await expect(card(page, "Task khác")).toHaveCount(0);

  // Deleting it takes it off the task, and the filter does not hide everything afterwards.
  await card(page).locator("button").first().click();
  await button(panel(page), "Đổi nhãn").click();
  await button(page, "Sửa nhãn Phần mềm").click();
  await button(edit, "Xóa nhãn").click();
  await expect(edit).toHaveCount(0);
  await expect(button(page.getByRole("dialog", { name: "Xóa nhãn “Phần mềm”?" }), "Hủy")).toBeFocused();
  await button(page.getByRole("dialog", { name: "Xóa nhãn “Phần mềm”?" }), "Xóa").click();
  await expect(card(page, "Task khác")).toBeVisible();
  await expect(card(page)).not.toContainText("Phần mềm");
  await expect(button(panel(page), "Đổi nhãn")).toBeFocused();
  expect((await work()).labels.map(({ name }) => name)).toEqual(["Buổi demo", "Gấp"]);
});

test("comments: one's own can be changed, others keep their name after leaving, and the log is below", async ({ page, browser, baseURL }) => {
  const { b, hub, task, path, detail } = await scene(page, browser, baseURL!);
  await call(b, "POST", `/hub-tasks/${task}/comments`, { body: "Mình thử broker Mosquitto rồi, chạy ổn." });
  await listen(page, path);
  const comments = part(page, "Bình luận"), field = comments.getByLabel("Bình luận mới"), rows = comments.getByRole("listitem");
  await expect(rows.first()).toContainText("Trần Bình");
  await expect(rows.first().getByRole("button")).toHaveCount(0);
  await field.fill("Tốt quá.\nMai mình gắn vào mạch.");
  await button(comments, "Gửi").click();
  await expect(field).toHaveValue("");
  await expect(rows.nth(1)).toContainText("Lê An");
  await expect(card(page)).toContainText("2 bình luận");

  await button(rows.nth(1), /^Tùy chọn cho bình luận/).press("Enter");
  await menuItem(page, "Sửa").press("Enter");
  const box = comments.getByRole("textbox", { name: "Sửa bình luận" });
  await expect(box).toBeFocused();
  // Changed on another device in the meantime: the text stays, and the person chooses.
  const mine = (await detail()).comments[1]!;
  await box.fill("Tốt quá. Thứ Hai mình gắn vào mạch.");
  await call<CommentDTO>({ request: page.request, url: () => baseURL! }, "PATCH", `/hub-comments/${mine.id}`, { body: "Từ điện thoại" }, mine.version);
  await button(comments, "Lưu").click();
  await expect(comments.getByText("Dữ liệu đã đổi ở nơi khác")).toBeVisible();
  await expect(box).toHaveValue("Tốt quá. Thứ Hai mình gắn vào mạch.");
  await button(comments, "Giữ nội dung của tôi").click();
  await button(comments, "Lưu").click();
  await expect(rows.nth(1)).toContainText("Thứ Hai mình gắn vào mạch.");
  await expect(rows.nth(1)).toContainText("đã sửa");
  await expect(rows.nth(1)).toBeFocused();

  await call(b, "POST", `/hubs/${hub}/leave`, {});
  await call({ request: page.request, url: () => baseURL! }, "POST", `/hub-tasks/${task}/checklist`, { title: "Thử lại" });
  await expect(part(page, "Lịch sử")).toContainText("Bạn đã thêm việc nhỏ “Thử lại” vào task.");
  await expect(rows.first()).toContainText("Trần Bình");
  await expect(part(page, "Lịch sử")).not.toContainText("bình luận");

  await button(rows.nth(1), /^Tùy chọn cho bình luận/).click();
  await menuItem(page, "Xóa bình luận").click();
  await button(page.getByRole("dialog", { name: "Xóa bình luận này?" }), "Xóa").click();
  await expect(rows).toHaveCount(1);
  await expect(comments).toBeFocused();
});

test("a comment that is being written is still there after a failure, after editing the task, and when the task is deleted", async ({ page, browser, baseURL }) => {
  const { b, task, path } = await scene(page, browser, baseURL!);
  await listen(page, path);
  const comments = part(page, "Bình luận"), field = comments.getByLabel("Bình luận mới"), text = "Broker báo lỗi 5 khi mật khẩu sai.";
  await field.fill(text);
  await page.route("**/comments", (route) => route.abort(), { times: 1 });
  await button(comments, "Gửi").click();
  await expect(comments.getByRole("alert").last()).toContainText("Không kết nối được");
  await expect(field).toHaveValue(text);

  await button(panel(page), "Sửa").click();
  await button(panel(page), "Hủy").click();
  await expect(field).toHaveValue(text);

  page.once("dialog", (question) => void question.dismiss());
  await button(panel(page), "Đóng").click();
  await expect(field).toHaveValue(text);

  await call(b, "DELETE", `/hub-tasks/${task}`, undefined, 1);
  await expect(panel(page).getByText("Task này đã bị xóa ở nơi khác.")).toBeVisible();
  await expect(field).toHaveValue(text);
  await field.fill("");
  await expect(page.getByText("Không tìm thấy task này")).toBeVisible();
});

test("the panel says when its parts cannot be loaded, and tries again", async ({ page, browser, baseURL }) => {
  const { path, task } = await scene(page, browser, baseURL!);
  let down = true;
  await page.route(`**/api/v1/hub-tasks/${task}`, (route) => (down ? route.fulfill({ status: 503, body: "" }) : route.continue()));
  await open(page, path);
  await expect(panel(page).getByRole("status", { name: "Đang tải việc nhỏ và bình luận" })).toBeVisible();
  await expect(panel(page).getByText("Chưa tải được việc nhỏ và bình luận")).toBeVisible({ timeout: 15_000 });
  down = false;
  await button(panel(page), "Thử lại").click();
  await expect(part(page, "Việc nhỏ")).toBeVisible();
});

/** A task in the middle of the work, and a board with every mark on its cards. */
async function realistic(browser: Browser, baseURL: string) {
  const crowd = await people(browser, baseURL, ["Lê Minh An", "Trần Thảo Vy", "Phạm Quốc Huy", "Đỗ Gia Linh"]) as [Person, Person, Person, Person];
  const [an, vy, huy, linh] = crowd, day = localParts(Date.now(), "Asia/Ho_Chi_Minh").date, who = (...list: Person[]) => list.map(({ id }, i) => ({ userId: id, isPrimary: i === 0 }));
  const { id: hub } = await hubOf(crowd, "Đồ án Nhúng K68", { description: "Trạm đo nhiệt độ và độ ẩm" });
  const label = (name: string, color: string) => call<LabelDTO>(an, "POST", `/hubs/${hub}/labels`, { name, color });
  const soft = await label("Phần mềm", "dashboard"), hard = await label("Phần cứng", "tasks"), paper = await label("Báo cáo", "grades"), long = await label("Cần hỏi thầy hướng dẫn trước", "exams");
  async function add(title: string, more: object, labels: LabelDTO[], steps: [string, boolean][] = [], by?: Person, status?: string) {
    const task = await call<HubTaskDTO>(an, "POST", `/hubs/${hub}/tasks`, { title, ...more });
    if (labels.length) await call(an, "PUT", `/hub-tasks/${task.id}/labels`, { labelIds: labels.map(({ id }) => id) }, task.version);
    for (const [step, done] of steps) {
      const { id } = await call<{ id: string }>(an, "POST", `/hub-tasks/${task.id}/checklist`, { title: step });
      if (done) await call(an, "PATCH", `/hub-checklist/${id}`, { done });
    }
    if (status) await call(by!, "POST", `/hub-tasks/${task.id}/move`, { status, before: null });
    return task.id;
  }
  const due = (days: number) => ({ date: addDays(day, days) });
  const mqtt = await add(TASK, { due: due(3), points: 5, priority: "high", estimatedMin: 360, assignees: who(an, vy), description: "Gửi nhiệt độ và độ ẩm mỗi 5 giây.\nMất mạng thì giữ lại, có mạng thì gửi bù." }, [soft, long],
    [["Tạo kết nối tới broker", true], ["Gửi nhiệt độ mỗi 5 giây", true], ["Tự nối lại khi mất mạng", false], ["Đo độ trễ", false]], an, "in_progress");
  await call(an, "POST", `/hub-tasks/${mqtt}/links`, { url: "https://drive.google.com/file/d/1", title: "Tài liệu MQTT trên Google Drive" });
  await call(vy, "POST", `/hub-tasks/${mqtt}/links`, { url: "https://github.com/nhom/tram-do", title: "Mã nguồn" });
  await call(vy, "POST", `/hub-tasks/${mqtt}/comments`, { body: "Mình thử broker Mosquitto trên máy ở nhà rồi, chạy ổn." });
  const mine = await call<CommentDTO>(an, "POST", `/hub-tasks/${mqtt}/comments`, { body: "Tốt quá." });
  await call(an, "PATCH", `/hub-comments/${mine.id}`, { body: "Tốt quá. Thứ Hai mình gắn vào mạch, bạn đo độ trễ giúp mình nhé." }, mine.version);
  await add("Vẽ sơ đồ mạch", { due: due(12), points: 3, assignees: who(huy) }, [hard, soft, paper, long], [["Sơ đồ nguồn", false], ["Sơ đồ cảm biến", false]]);
  await add("Viết phần mở đầu báo cáo", { due: due(4), points: 2, assignees: who(linh) }, [paper], [["Lý do chọn đề tài", false]]);
  await add("Mua linh kiện còn thiếu", { due: due(-2), points: 1, assignees: who(huy) }, [hard], [["Hỏi giá", true], ["Đặt hàng", false]], huy, "in_progress");
  await add("Đọc cảm biến DHT22", { due: due(2), points: 3, assignees: who(vy) }, [soft], [["Đọc nhiệt độ", true], ["Đọc độ ẩm", true]], vy, "review");
  await add("Chia việc", {}, [], [], an, "done");
  const bare = await add("Chọn hộp đựng", { priority: "low" }, []);
  return { an, hub, mqtt, bare };
}

for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`the task and the cards are readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const { an, hub, mqtt, bare } = await realistic(browser, baseURL!);
    await call(an, "POST", "/notifications/read", {});
    await page.context().addCookies(await an.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const size = { width, height: width === 360 ? 780 : width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    const at = (query: string) => open(page, `/hubs/${hub}?${query}`), shown = () => expect(card(page, "Vẽ sơ đồ mạch")).toBeVisible();
    const scrollTo = (name: string) => part(page, name).evaluate((el) => { el.scrollIntoView({ block: "start" }); });
    const DIALOG = "[role=dialog]", POPOVER = "[role=dialog]:not(.side-panel)"; // it covers a part of the panel
    const screens: [string, () => Promise<unknown>, string?][] = [
      ["board", async () => { await at("tab=board&col=in_progress"); await expect(card(page)).toBeVisible(); }],
      ["list", async () => { await at("view=list"); await shown(); }],
      ["panel", async () => { await at(`task=${mqtt}`); await expect(part(page, "Lịch sử")).toBeVisible(); }, DIALOG],
      ["panel-steps", () => scrollTo("Việc nhỏ"), DIALOG],
      ["panel-comments", () => scrollTo("Bình luận"), DIALOG],
      ["panel-forms", async () => { // the forms and what they say when something is wrong
        await button(panel(page), "Thêm link").click();
        await button(panel(page), "Lưu link").click();
        await button(panel(page), /^Tùy chọn cho bình luận/).click();
        await menuItem(page, "Sửa").click();
        await scrollTo("Liên kết");
      }, DIALOG],
      ["labels", async () => { await at(`task=${mqtt}`); await button(panel(page), "Đổi nhãn").click(); await expect(page.getByRole("checkbox", { name: "Báo cáo" })).toBeVisible(); }, POPOVER],
      ["label-form", async () => { await button(page, "Sửa nhãn Phần mềm").click(); await expect(page.getByRole("dialog", { name: "Sửa nhãn" })).toBeVisible(); }, "[data-modal]"],
      ["panel-empty", async () => { await at(`task=${bare}`); await expect(page.getByLabel("Việc nhỏ mới")).toBeVisible(); await page.getByLabel("Việc nhỏ mới").evaluate((el) => { el.scrollIntoView({ block: "center" }); }); }, DIALOG],
      ["filter", async () => { await at("tab=board"); await shown(); await button(page, "Lọc").click(); }, DIALOG],
    ];
    const wrong: string[] = []; // all of them at once, as one run takes minutes
    for (const [name, show, scope] of screens) {
      await show();
      await page.waitForTimeout(400);
      if (width === 390 || width === 1440) await page.screenshot({ path: `docs/screenshots/hub-task/${name}-${width}-${colorScheme}.png` });
      if (width === 390) continue;
      if (scope === DIALOG && await panel(page).count()) {
        const cut = await panel(page).getByRole("region", { name: "Nội dung task" }).evaluateAll((all) => all.map((el) => el.scrollWidth - el.clientWidth));
        expect.soft(cut.every((n) => n <= 0), `${name} ${width} scrolls sideways`).toBe(true);
      }
      await looksRight(page, `${name} ${width}`, scope).catch((error) => wrong.push(`${name} ${width}: ${error}`));
    }
    expect(wrong).toEqual([]);
  });
}

test("on a touch screen everything in the panel can be pressed on at least 44 px", async ({ browser, baseURL }) => {
  const { an, hub, mqtt } = await realistic(browser, baseURL!);
  const phone = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, reducedMotion: "reduce", viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 });
  await phone.addCookies(await an.context.cookies());
  const page = await phone.newPage();
  await open(page, `/hubs/${hub}?tab=board&task=${mqtt}`);
  await expect(part(page, "Lịch sử")).toBeVisible();
  await button(panel(page), "Thêm link").tap();
  const small = () => page.locator("[role=dialog]").locator("button, a[href], input, textarea").evaluateAll((all) => all.filter((el) => el.checkVisibility()).map((el) => {
    const box = el.getBoundingClientRect(), more = getComputedStyle(el, "::before"); // a checkbox takes presses from its whole row
    const height = Math.max(box.height, el.closest(".control-edge")?.getBoundingClientRect().height ?? 0, more.position === "absolute" ? parseFloat(more.height) || 0 : 0);
    return { what: el.getAttribute("aria-label") ?? el.textContent ?? "", height, width: box.width, tick: el.getAttribute("role") === "checkbox" };
  }).filter(({ height, width, tick }) => height < 43.5 || (!tick && width < 43.5)));
  expect(await small()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await button(panel(page), "Đổi nhãn").tap();
  await expect(page.getByRole("checkbox", { name: "Báo cáo" })).toBeVisible();
  expect(await small()).toEqual([]);
  await phone.close();
});
