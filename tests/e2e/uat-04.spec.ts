import { expect, test, type Page } from "@playwright/test";
import type { MemberDTO, VoteDTO } from "../../src/modules/hubs/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";

// UAT-04 and UAT-05, on the production build with the real API and Realtime. Two of the people have a browser.
test.afterAll(removeUsers);
test.setTimeout(90_000);

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const card = (page: Page, name: string) => page.getByRole("article", { name });
/** Opens a page for somebody, and waits until it hears of changes. */
async function browserOf(person: Person, path: string): Promise<Page> {
  const page = await person.context.newPage();
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, path);
  await listening;
  return page;
}
const status = async (as: Person, hub: string, id: string) => (await call<MemberDTO[]>(as, "GET", `/hubs/${hub}/members`)).find(({ userId }) => userId === id)?.status;

test("UAT-04: five people vote C out: C cannot vote, the third yes takes C out at once, and the code does not let C back in", async ({ browser, baseURL }) => {
  const [a, b, c, d, e] = await people(browser, baseURL!, ["Lê An", "Trần Bình", "Ngô Cường", "Phạm Dung", "Đỗ Em"]) as [Person, Person, Person, Person, Person];
  const hub = await hubOf([a, b, c, d, e]);
  const one = await browserOf(a, `/hubs/${hub.id}?tab=members`), other = await browserOf(c, `/hubs/${hub.id}?tab=votes`);
  const title = "Đưa Ngô Cường ra khỏi nhóm";

  await button(one, "Tùy chọn cho Ngô Cường").click();
  await one.getByRole("menuitem", { name: "Đề nghị đưa ra khỏi nhóm" }).click();
  await expect(dialog(one, `${title}?`)).toContainText("Cần 3 trong 4 người có quyền bỏ phiếu đồng ý, trong 72 giờ.");
  await button(one, "Mở biểu quyết").click();
  await expect(one).toHaveURL(`/hubs/${hub.id}?tab=votes`);
  await expect(card(one, title)).toContainText("1/3 phiếu cần có");
  await expect(card(one, title)).toContainText("Đồng ý (1): Bạn");
  await expect(card(one, title)).toContainText(/Còn (3 ngày|2 ngày 23 giờ)/);

  // C hears of it, sees who chose what, and has no buttons.
  const mine = card(other, "Đưa bạn ra khỏi nhóm");
  await expect(mine).toContainText("Bạn không được bỏ phiếu, vì biểu quyết này là về bạn.");
  await expect(mine.getByRole("button")).toHaveCount(0);
  const [vote] = (await call<{ items: VoteDTO[] }>(a, "GET", `/hubs/${hub.id}/votes`)).items;
  await call(b, "PUT", `/votes/${vote!.id}/ballot`, { choice: "yes" });
  await expect(mine).toContainText("2/3 phiếu cần có");
  await expect(mine).toContainText("Đồng ý (2): Lê An, Trần Bình");
  await expect(card(one, title)).toContainText("2/3 phiếu cần có");

  // The third yes, on the screen of D: the button says first that it decides.
  await one.close();
  const third = await browserOf(d, `/hubs/${hub.id}?tab=votes`);
  await expect(third.getByRole("link", { name: /1 đang chờ phiếu của bạn/ })).toBeVisible();
  await expect(card(third, title)).toContainText("Nếu bạn đồng ý thì vừa đủ phiếu, và việc này có hiệu lực ngay.");
  await button(third, "Đồng ý").click();
  await expect(dialog(third, `${title} ngay bây giờ?`)).toContainText("Phiếu của bạn là phiếu quyết định.");
  expect(await status(a, hub.id, c.id)).toBe("active"); // not before the confirmation
  await button(third, "Đồng ý, làm ngay").click();
  await expect(third.locator(".toast")).toContainText(`Đã thông qua: ${title}`);
  await expect(card(third, title)).toContainText("Đã đủ phiếu đồng ý và đã có hiệu lực.");
  await expect(other.getByText("Bạn không còn trong nhóm “Đồ án Web”")).toBeVisible();
  expect(await status(a, hub.id, c.id)).toBe("removed");

  // The old code was revoked with the vote; a new one does not help either.
  await open(other, `/join/${hub.code}`);
  await expect(other.getByText("Mã mời này không dùng được")).toBeVisible();
  const { code } = await call<{ code: string }>(a, "POST", `/hubs/${hub.id}/invites`, {});
  await open(other, `/join/${code}`);
  await expect(other.getByText("Bạn chưa vào lại nhóm này được")).toBeVisible();
  await expect(button(other, "Vào nhóm")).toHaveCount(0);

  // The way back is another vote.
  await third.getByRole("link", { name: "Thành viên" }).click();
  await button(third, "Tùy chọn cho Ngô Cường").click();
  await third.getByRole("menuitem", { name: "Đề nghị nhận lại" }).click();
  await button(third, "Mở biểu quyết").click();
  const back = card(third, "Nhận Ngô Cường trở lại nhóm");
  await expect(back).toContainText("Cần 3 trong 4 người");
  await button(third, "Không đồng ý").click();
  await expect(back).toContainText("Phiếu của bạn: Không đồng ý");
  await button(third, "Rút biểu quyết").click();
  await dialog(third, "Rút biểu quyết này?").getByRole("button", { name: "Rút biểu quyết" }).click();
  await expect(back).toContainText("Người mở đã rút biểu quyết.");
});

test("UAT-05: two people cannot vote each other out, and a vote without enough ballots after 72 hours changes nothing", async ({ browser, baseURL }) => {
  const [a, b, c] = await people(browser, baseURL!, ["Lê An", "Trần Bình", "Ngô Cường"]) as [Person, Person, Person];
  const hub = await hubOf([a, b]);
  const page = await browserOf(a, `/hubs/${hub.id}?tab=members`);
  await expect(page.getByText("Nhóm hai người thì không ai đưa người kia ra được", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tùy chọn cho/ })).toHaveCount(0);

  await call(c, "POST", "/hubs/join", { code: hub.code });
  await expect(button(page, "Tùy chọn cho Trần Bình")).toBeVisible(); // now there are three
  const vote = await call<VoteDTO>(a, "POST", `/hubs/${hub.id}/votes`, { action: "remove_member", targetUserId: b.id });
  await expect(page.getByRole("link", { name: "Đang biểu quyết" })).toBeVisible();
  // 73 hours later.
  await admin`update app.hub_votes set created_at = created_at - interval '73 hours', closes_at = closes_at - interval '73 hours' where id = ${vote.id}`;
  await open(page, `/hubs/${hub.id}?tab=votes`);
  const ended = card(page, "Đưa Trần Bình ra khỏi nhóm");
  await expect(ended).toContainText("Hết giờ mà chưa đủ phiếu đồng ý, nên giữ nguyên như cũ.");
  await expect(ended.getByRole("button")).toHaveCount(0);
  await page.getByRole("link", { name: "Thành viên" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Trần Bình" })).toContainText("Đề nghị đưa ra được sau");
  expect(await status(a, hub.id, b.id)).toBe("active");
});

test("two people close the hub together, and bring it back together", async ({ browser, baseURL }) => {
  const [a, b] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]) as [Person, Person];
  const hub = await hubOf([a, b]);
  const page = await browserOf(a, `/hubs/${hub.id}?tab=members`);
  await button(page, "Tùy chọn khác").click();
  await page.getByRole("menuitem", { name: "Đề nghị xóa nhóm" }).click();
  await expect(dialog(page, "Xóa nhóm?")).toContainText("Cần 2 trong 2 người");
  await button(page, "Mở biểu quyết").click();
  await expect(card(page, "Xóa nhóm")).toContainText("1/2 phiếu cần có");
  const [closing] = (await call<{ items: VoteDTO[] }>(b, "GET", `/hubs/${hub.id}/votes`)).items;
  await call(b, "PUT", `/votes/${closing!.id}/ballot`, { choice: "yes" });
  await expect(page.getByText("Nhóm này đang trong thùng rác")).toBeVisible();

  await button(page, "Đề nghị khôi phục").click();
  await button(page, "Mở biểu quyết").click();
  await expect(card(page, "Khôi phục nhóm")).toContainText("1/2 phiếu cần có");
  const [restoring] = (await call<{ items: VoteDTO[] }>(b, "GET", `/hubs/${hub.id}/votes`)).items;
  await call(b, "PUT", `/votes/${restoring!.id}/ballot`, { choice: "yes" });
  await expect(page.getByRole("link", { name: "Thành viên" })).toBeVisible(); // the hub is open again, on the same page
});
