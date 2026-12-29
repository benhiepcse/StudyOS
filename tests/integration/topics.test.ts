import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as goalRoute from "@/app/api/v1/goals/[id]/route";
import * as goalsRoute from "@/app/api/v1/goals/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as transitionRoute from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import * as duplicateRoute from "@/app/api/v1/topics/[id]/duplicate/route";
import * as moveRoute from "@/app/api/v1/topics/[id]/move/route";
import * as topicRoute from "@/app/api/v1/topics/[id]/route";
import * as topicTaskRoute from "@/app/api/v1/topics/[id]/task/route";
import * as pasteRoute from "@/app/api/v1/topics/paste/route";
import * as topicsRoute from "@/app/api/v1/topics/route";
import { inOrder, type TopicDTO } from "@/modules/academic/tree";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

// Cây nội dung của môn, task của bài, và mục tiêu gồm cả chương.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, {
  "/subjects": subjectsRoute, "/subjects/:id": subjectRoute, "/topics": topicsRoute, "/topics/paste": pasteRoute, "/topics/:id": topicRoute,
  "/topics/:id/move": moveRoute, "/topics/:id/duplicate": duplicateRoute, "/topics/:id/task": topicTaskRoute,
  "/tasks": tasksRoute, "/tasks/:id": taskRoute, "/tasks/:id/transition": transitionRoute, "/goals": goalsRoute, "/goals/:id": goalRoute,
} as never);

let a: string, b: string;
beforeAll(async () => { [a, b] = (await createProfiles(["An", "Bình"])) as [string, string]; });
afterAll(cleanup);

const newSubject = async (user = a): Promise<string> =>
  (await ok(user, "POST", "/subjects", { newSemester: { name: "HK1" }, name: "Toán rời rạc", color: "courses" })).id;
const list = (subjectId: string): Promise<TopicDTO[]> => ok(a, "GET", `/topics?subjectId=${subjectId}`);
const shape = (topics: TopicDTO[]) => inOrder(topics).map(({ level, name }) => `${level} ${name}`);
const LIST = "Chương 1\n- Tập hợp\n- Quan hệ\nChương 2\n- Đồ thị\n- Cây";
/** Môn có hai chương, mỗi chương hai bài. */
async function course(text = LIST) {
  const subjectId = await newSubject(), topics: TopicDTO[] = await ok(a, "POST", "/topics/paste", { subjectId, text });
  const of = (name: string) => topics.find((topic) => topic.name === name)!;
  return { subjectId, of, id: (name: string) => of(name).id };
}

describe("cây", () => {
  it("dán danh sách, rồi thêm, chèn, chuyển, nhân bản và xóa", async () => {
    const { subjectId, of, id } = await course();
    expect(shape(await list(subjectId))).toEqual(["0 Chương 1", "1 Tập hợp", "1 Quan hệ", "0 Chương 2", "1 Đồ thị", "1 Cây"]);

    await measured(a, false, () => ok(a, "POST", "/topics", { subjectId, parentId: id("Chương 1"), index: 1, name: "Hàm", durationMin: 90, difficulty: "hard", link: "a.vn/x" }));
    const moved = await measured(a, false, () => ok(a, "POST", `/topics/${id("Cây")}/move`, { parentId: id("Chương 1"), index: 0 }, { version: 1 }));
    expect(moved).toMatchObject({ parentId: id("Chương 1"), position: 0, version: 2 });
    expect(shape(await list(subjectId))).toEqual(["0 Chương 1", "1 Cây", "1 Tập hợp", "1 Hàm", "1 Quan hệ", "0 Chương 2", "1 Đồ thị"]);
    expect((await list(subjectId)).find(({ name }) => name === "Hàm")).toMatchObject({ durationMin: 90, difficulty: "hard", link: "https://a.vn/x", version: 1 });

    const copy = await measured(a, false, () => ok(a, "POST", `/topics/${id("Chương 1")}/duplicate`));
    expect(copy).toMatchObject({ name: "Chương 1 (bản sao)", position: 1, version: 1 });
    expect(shape(await list(subjectId))).toEqual([
      "0 Chương 1", "1 Cây", "1 Tập hợp", "1 Hàm", "1 Quan hệ", "0 Chương 1 (bản sao)", "1 Cây", "1 Tập hợp", "1 Hàm", "1 Quan hệ", "0 Chương 2", "1 Đồ thị"]);
    await measured(a, false, () => ok(a, "DELETE", `/topics/${of("Chương 1").id}`, undefined, { version: 1 }));
    expect(shape(await list(subjectId))).toEqual(["0 Chương 1 (bản sao)", "1 Cây", "1 Tập hợp", "1 Hàm", "1 Quan hệ", "0 Chương 2", "1 Đồ thị"]);
    expect(await call(a, "GET", `/topics/${id("Tập hợp")}`)).toMatchObject(NOT_FOUND);
  });

  it("dán vào trong một chương; quá sâu thì về cấp cuối", async () => {
    const { subjectId, id } = await course();
    const topics = await ok(a, "POST", "/topics/paste", { subjectId, parentId: id("Chương 2"), text: "Đường đi\n  Euler\n    Định lý" });
    expect(shape(topics).slice(3)).toEqual(["0 Chương 2", "1 Đồ thị", "1 Cây", "1 Đường đi", "2 Euler", "2 Định lý"]);
  });

  it("dán hỏng thì không thêm dòng nào và nói rõ dòng nào", async () => {
    const subjectId = await newSubject();
    expect(await call(a, "POST", "/topics/paste", { subjectId, text: " \n" })).toMatchObject(invalidAt("text", "Chưa có dòng nào để thêm."));
    expect(await call(a, "POST", "/topics/paste", { subjectId, text: `A\n${"x".repeat(121)}` })).toMatchObject(invalidAt("text", "Dòng 2: tên dài quá 120 ký tự. Hãy rút ngắn."));
    expect((await call(a, "POST", "/topics/paste", { subjectId, text: Array.from({ length: 501 }, (_, i) => `Bài số ${i}`).join("\n") })).status).toBe(422);
    expect(await list(subjectId)).toEqual([]);
  });

  it("không có cấp thứ tư, không vào trong chính nó, không sang môn khác", async () => {
    const { subjectId, id } = await course("A\n- B\nC\n  D\n    E");
    const move = (name: string, parentId: string | null) => call(a, "POST", `/topics/${id(name)}/move`, { parentId, index: 0 }, { version: 1 });
    expect(await move("C", id("A"))).toMatchObject(invalidAt("parentId", "Mỗi môn có tối đa 3 cấp: chương, mục, bài."));
    expect(await move("C", id("D"))).toMatchObject(invalidAt("parentId", "Không chuyển được vào bên trong chính nó."));
    expect(await call(a, "POST", "/topics", { subjectId, parentId: id("E"), name: "x" })).toMatchObject(invalidAt("parentId"));
    const other = await course();
    expect(await move("B", other.id("Chương 1"))).toMatchObject(invalidAt("parentId"));
    expect(await call(a, "POST", "/topics", { subjectId, parentId: other.id("Chương 1"), name: "x" })).toMatchObject(invalidAt("parentId"));
    expect(await call(a, "POST", `/topics/${id("B")}/move`, { parentId: null, index: 0 }, { version: 9 })).toMatchObject(CONFLICT);
  });

  it("cần học trước: từ chối vòng, từ chối kéo sai thứ tự và nêu tên bài", async () => {
    const { id, of } = await course();
    expect((await ok(a, "PATCH", `/topics/${id("Chương 2")}`, { needs: [id("Quan hệ")] }, { version: 1 })).needs).toEqual([id("Quan hệ")]);
    expect(await call(a, "PATCH", `/topics/${id("Quan hệ")}`, { needs: [id("Cây")] }, { version: 1 }))
      .toMatchObject(invalidAt("needs", expect.stringMatching(/học trước lẫn nhau: “.+” ← “.+” ← “.+”/)));
    expect(await call(a, "PATCH", `/topics/${id("Quan hệ")}`, { needs: [id("Chương 1")] }, { version: 1 })).toMatchObject(invalidAt("needs"));
    expect(await call(a, "PATCH", `/topics/${id("Quan hệ")}`, { needs: [randomUUID()] }, { version: 1 })).toMatchObject(invalidAt("needs"));
    expect(await call(a, "POST", `/topics/${id("Chương 2")}/move`, { parentId: null, index: 0 }, { version: 2 }))
      .toMatchObject(invalidAt("index", "“Quan hệ” phải học trước “Đồ thị”, nên không chuyển tới đây được."));
    // Bỏ điều kiện rồi thì chuyển được.
    await ok(a, "PATCH", `/topics/${id("Chương 2")}`, { needs: [] }, { version: 2 });
    await ok(a, "POST", `/topics/${id("Chương 2")}/move`, { parentId: null, index: 0 }, { version: 3 });
    expect((await list(of("Cây").subjectId))[0]!.name).toBe("Chương 2");
  });

  it("nhân bản giữ điều kiện bên trong nó, và điều kiện với bài ở ngoài", async () => {
    const { subjectId, id } = await course();
    await ok(a, "PATCH", `/topics/${id("Cây")}`, { needs: [id("Đồ thị"), id("Tập hợp")] }, { version: 1 });
    const copy = await ok(a, "POST", `/topics/${id("Chương 2")}/duplicate`);
    const [graph, tree] = (await list(subjectId)).filter(({ parentId }) => parentId === copy.id);
    expect(tree!.needs.sort()).toEqual([graph!.id, id("Tập hợp")].sort());
  });

  it("hai thiết bị cùng thêm điều kiện ngược nhau: chỉ một lệnh thành công", async () => {
    const { id } = await course();
    const needs = (name: string, need: string) => () => call(a, "PATCH", `/topics/${id(name)}`, { needs: [id(need)] }, { version: 1 });
    const answers = await queued((tx) => tx`select 1 from app.user_state where user_id = ${a} for update`, [needs("Cây", "Tập hợp"), needs("Tập hợp", "Cây")]);
    expect(answers.map(({ status }) => status)).toEqual([200, 422]);
  });
});

describe("task của bài", () => {
  it("tạo task, đánh dấu xong từ cây và từ task đều cho cùng một kết quả", async () => {
    const { subjectId, id } = await course();
    await ok(a, "PATCH", `/topics/${id("Cây")}`, { durationMin: 60, notes: "Đọc kỹ", link: "https://a.vn", priority: "high" }, { version: 1 });
    const { task } = await ok(a, "POST", `/topics/${id("Cây")}/task`, {});
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toMatchObject({ title: "Cây", subjectId, estimatedMin: 60, priority: "high", description: "Đọc kỹ\n\nhttps://a.vn", status: "todo" });
    expect((await ok(a, "POST", `/topics/${id("Cây")}/task`, {})).task).toEqual(task); // không tạo hai lần
    for (const done of [true, true, false]) {
      expect((await ok(a, "POST", `/topics/${id("Cây")}/task`, { done })).task).toMatchObject({ id: task.id, status: done ? "completed" : "todo" });
    }
    const { version } = await ok(a, "GET", `/tasks/${task.id}`);
    await ok(a, "POST", `/tasks/${task.id}/transition`, { to: "completed" }, { version });
    expect((await ok(a, "GET", `/topics/${id("Cây")}`)).task.status).toBe("completed");
    // Task bị xóa thì bài trở lại như chưa có task, và tạo lại được.
    await ok(a, "DELETE", `/tasks/${task.id}`, undefined, { version: version + 1 });
    expect((await ok(a, "GET", `/topics/${id("Cây")}`)).task).toBeNull();
    expect((await ok(a, "POST", `/topics/${id("Cây")}/task`, { done: true })).task.status).toBe("completed");
    expect(await call(a, "POST", `/topics/${id("Chương 1")}/task`, {})).toMatchObject(invalidAt("_"));
  });

  it("đổi tên bài đổi tên task, trừ khi task có tên riêng", async () => {
    const { id } = await course();
    const { task } = await ok(a, "POST", `/topics/${id("Cây")}/task`, {});
    await ok(a, "PATCH", `/topics/${id("Cây")}`, { name: "Cây khung" }, { version: 1 });
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toMatchObject({ title: "Cây khung", version: 2 });
    await ok(a, "PATCH", `/tasks/${task.id}`, { title: "Của tôi" }, { version: 2 });
    await ok(a, "PATCH", `/topics/${id("Cây")}`, { name: "Cây nhị phân" }, { version: 2 });
    expect(await ok(a, "GET", `/tasks/${task.id}`)).toMatchObject({ title: "Của tôi", version: 3 });
  });

  it("bài có task được thêm bài con: hỏi trước, rồi task chuyển sang bài con đầu tiên", async () => {
    const { subjectId, id } = await course();
    const { task } = await ok(a, "POST", `/topics/${id("Cây")}/task`, { done: true });
    const HAS_TASK = failure(409, "LESSON_HAS_TASK");
    expect(await call(a, "POST", "/topics", { subjectId, parentId: id("Cây"), name: "Cây khung" })).toMatchObject(HAS_TASK);
    expect(await call(a, "POST", "/topics/paste", { subjectId, parentId: id("Cây"), text: "x\ny" })).toMatchObject(HAS_TASK);
    expect(await call(a, "POST", `/topics/${id("Tập hợp")}/move`, { parentId: id("Cây"), index: 0 }, { version: 1 })).toMatchObject(HAS_TASK);
    const [, , , , , parent, first, second] = await ok(a, "POST", "/topics/paste", { subjectId, parentId: id("Cây"), text: "Một\nHai", moveTask: true });
    expect([parent.task, first.task?.id, second.task]).toEqual([null, task.id, null]);
    // Bài con chuyển đến đã có task của nó: task của cha thành task riêng, không mất.
    const own = (await ok(a, "POST", `/topics/${id("Đồ thị")}/task`, {})).task, extra = (await ok(a, "POST", `/topics/${id("Tập hợp")}/task`, {})).task;
    await ok(a, "POST", `/topics/${id("Tập hợp")}/move`, { parentId: id("Đồ thị"), index: 0, moveTask: true }, { version: 1 });
    expect((await ok(a, "GET", `/topics/${id("Tập hợp")}`)).task.id).toBe(extra.id);
    expect((await ok(a, "GET", `/topics/${id("Đồ thị")}`)).task).toBeNull();
    expect(await ok(a, "GET", `/tasks/${own.id}`)).toMatchObject({ title: "Đồ thị" });
  });
});

describe("mục tiêu gồm cả chương", () => {
  const goal = (topicIds: string[], more = {}) => ok(a, "POST", "/goals", { title: "Xong chương 2", period: "week", dueOn: "2030-01-06", topicIds, ...more });

  it("đếm cả bài chưa có task, gồm cả bài thêm sau, và mỗi task một lần", async () => {
    const { subjectId, id } = await course();
    const { task } = await ok(a, "POST", `/topics/${id("Cây")}/task`, { done: true });
    const made = await goal([id("Chương 2"), id("Cây")], { taskIds: [task.id] });
    expect(made).toMatchObject({ done: 1, total: 2, lessonsLeft: 1, finished: false, tasks: [{ id: task.id }] });
    await ok(a, "POST", `/topics/${id("Đồ thị")}/task`, { done: true });
    expect(await ok(a, "GET", `/goals/${made.id}`)).toMatchObject({ done: 2, total: 2, lessonsLeft: 0, finished: true });
    await ok(a, "POST", "/topics", { subjectId, parentId: id("Chương 2"), name: "Euler" });
    expect(await ok(a, "GET", `/goals/${made.id}`)).toMatchObject({ done: 2, total: 3, lessonsLeft: 1, finished: false });
    expect(await ok(a, "PATCH", `/goals/${made.id}`, { topicIds: [] }, { version: 1 })).toMatchObject({ topicIds: [], total: 1 });
  });

  it("xóa chương hay xóa môn: các task của nó ở lại trong mục tiêu", async () => {
    const { subjectId, id } = await course();
    const tasks = [(await ok(a, "POST", `/topics/${id("Cây")}/task`, {})).task.id, (await ok(a, "POST", `/topics/${id("Tập hợp")}/task`, { done: true })).task.id];
    const made = await goal([id("Chương 2"), id("Chương 1")]);
    await ok(a, "DELETE", `/topics/${id("Chương 2")}`, undefined, { version: 1 });
    expect(await ok(a, "GET", `/goals/${made.id}`)).toMatchObject({ topicIds: [id("Chương 1")], taskIds: [tasks[0]], total: 3, lessonsLeft: 1, version: 2 });
    await ok(a, "DELETE", `/subjects/${subjectId}`, undefined, { version: 1 });
    const after = await ok(a, "GET", `/goals/${made.id}`);
    expect(after).toMatchObject({ topicIds: [], done: 1, total: 2, lessonsLeft: 0 });
    expect(after.taskIds.sort()).toEqual([...tasks].sort());
  });

  it("không nhận chương của người khác", async () => {
    const { id } = await course();
    expect(await call(b, "POST", "/goals", { title: "x", period: "week", dueOn: "2030-01-06", topicIds: [id("Chương 1")] })).toMatchObject(invalidAt("topicIds"));
  });
});

it("database chặn cha ở môn khác và liên kết không phải web", async () => {
  const [one, two] = [await course(), await course()];
  await expect(admin`update app.topics set parent_id = ${two.id("Chương 1")} where id = ${one.id("Cây")}`).rejects.toMatchObject({ code: "23503" });
  await expect(admin`update app.topics set link = 'javascript:alert(1)' where id = ${one.id("Cây")}`).rejects.toMatchObject({ code: "23514" });
  expect(await call(a, "PATCH", `/topics/${one.id("Cây")}`, { link: "javascript:alert(1)" }, { version: 1 })).toMatchObject(invalidAt("link"));
});
