import { randomUUID } from "node:crypto";
import { detachTopicsFromGoals } from "@/modules/goals/service";
import { createTask, getTask, transitionTask } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { blocks, MAX_NAME, MAX_TOPICS, parseOutline, problemText } from "./outline";
import type { MoveTopicInput, NewTopicInput, PasteTopicsInput, TopicPatch } from "./schema";
import { childrenOf, findLoop, inOrder, lessonEdges, lessonsOf, MAX_LEVELS, moveText, moveTopic as arrange, subtree, TOO_DEEP, type TopicDTO } from "./tree";

// Cây nội dung của môn. Mỗi lệnh ghi đọc cả cây SAU khi khóa, nên hai thiết bị không thể cùng nhau tạo ra vòng hay cấp thứ tư.
// Cây không đổi lịch, nên dùng `plan: false`; tạo hay đánh dấu task của bài thì phần tasks tự lo.

const columns = (tx: Tx) => tx`
  p.id, p.subject_id as "subjectId", p.parent_id as "parentId", p.position, p.name, p.notes, p.duration_min as "durationMin",
  p.difficulty, p.priority, p.link, p.version,
  array(
    select q.needs_id from app.topic_prerequisites q join app.topics n on n.id = q.needs_id
    where q.topic_id = p.id and q.deleted_at is null and n.deleted_at is null order by n.position, n.id
  ) as needs,
  (select json_build_object('id', t.id, 'title', t.title, 'status', t.status, 'version', t.version)
    from app.tasks t where t.id = p.task_id and t.deleted_at is null) as task`;

/** Cả cây, từ trên xuống. */
export async function listTopics(tx: Tx, subjectId: string): Promise<TopicDTO[]> {
  const topics = await tx<TopicDTO[]>`
    select ${columns(tx)} from app.topics p where p.subject_id = ${subjectId} and p.deleted_at is null`;
  return inOrder([...topics]).map(({ level: _, hasChildren: __, ...topic }) => topic);
}

export async function getTopic(tx: Tx, id: string): Promise<TopicDTO> {
  const [topic] = await tx<TopicDTO[]>`select ${columns(tx)} from app.topics p where p.id = ${id} and p.deleted_at is null`;
  if (!topic) throw new ApiError("NOT_FOUND", 404);
  return topic;
}

/** Chủ đề đúng phiên bản, cùng cả cây của nó. */
async function treeAt(tx: WriteTx, id: string, version?: number): Promise<{ topic: TopicDTO; topics: TopicDTO[] }> {
  const topic = await getTopic(tx, id);
  if (version !== undefined && topic.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  return { topic, topics: await listTopics(tx, topic.subjectId) };
}

const NO_ROOM = `Mỗi môn có tối đa ${MAX_TOPICS} chương, mục và bài.`;

/**
 * Nơi sắp nhận thêm con: phải thuộc cây này và còn chỗ cho ít nhất một cấp nữa. Nơi đó đang là bài có task thì nó sắp thôi là
 * bài: `moveTask` là người dùng đã đồng ý chuyển task sang bài con đầu tiên. Trả số cấp còn chỗ và task cần chuyển.
 */
function placeUnder(topics: TopicDTO[], parentId: string | null, moveTask: boolean): { levels: number; task: string | null } {
  if (parentId === null) return { levels: MAX_LEVELS, task: null };
  const parent = inOrder(topics).find(({ id }) => id === parentId);
  if (!parent) throw invalid({ parentId: ["Không tìm thấy chương hoặc mục này. Hãy tải lại."] });
  if (parent.level + 1 >= MAX_LEVELS) throw invalid({ parentId: [TOO_DEEP] });
  if (!parent.hasChildren && parent.task && !moveTask) throw new ApiError("LESSON_HAS_TASK", 409);
  return { levels: MAX_LEVELS - parent.level - 1, task: parent.hasChildren ? null : (parent.task?.id ?? null) };
}

/** Bài con nào cũng đã có task thì task của cha thành task riêng, không mất. */
async function handOver(tx: WriteTx, task: string | null, parentId: string | null): Promise<void> {
  if (!task || !parentId) return;
  await tx`update app.topics set task_id = null where id = ${parentId}`;
  const topics = await listTopics(tx, (await getTopic(tx, parentId)).subjectId);
  const heir = lessonsOf(topics, parentId).find((lesson) => !lesson.task);
  if (heir) await tx`update app.topics set task_id = ${task} where id = ${heir.id}`;
}

/** Ghi thứ tự mới; chỉ đụng tới dòng thật sự đổi chỗ. Không tăng `version`: người đang sửa tên bài khác không bị báo xung đột. */
async function saveOrder(tx: WriteTx, ids: string[]): Promise<void> {
  await tx`
    update app.topics t set position = o.position - 1
    from unnest(${ids}::uuid[]) with ordinality as o (id, position)
    where t.id = o.id and t.position <> o.position - 1`;
}

type NewRow = { id: string; parentId: string | null; position: number; name: string } & Partial<Pick<TopicDTO, "notes" | "durationMin" | "difficulty" | "priority" | "link">>;
async function insertRows(tx: WriteTx, subjectId: string, rows: NewRow[]): Promise<void> {
  const full = rows.map(({ notes = null, durationMin = null, difficulty = "medium", priority = "medium", link = null, ...row }) =>
    ({ ...row, notes, durationMin, difficulty, priority, link }));
  await tx`
    insert into app.topics (id, user_id, subject_id, parent_id, position, name, notes, duration_min, difficulty, priority, link)
    select id, app.actor_id(), ${subjectId}, "parentId", position, name, notes, "durationMin", difficulty, priority, link
    from jsonb_to_recordset(${tx.json(full)}) as r
      (id uuid, "parentId" uuid, position int, name text, notes text, "durationMin" int, difficulty text, priority text, link text)`;
}

export async function createTopic(tx: Tx, input: NewTopicInput): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { subjectId, parentId = null, index, moveTask = false, needs = [], ...fields } = input;
  await existingSubject(locked, subjectId);
  const topics = await listTopics(tx, subjectId);
  if (topics.length >= MAX_TOPICS) throw invalid({ _: [NO_ROOM] });
  const { task } = placeUnder(topics, parentId, moveTask);
  const siblings = childrenOf(topics, parentId).map(({ id }) => id), id = randomUUID();
  const at = Math.min(index ?? siblings.length, siblings.length);
  await insertRows(locked, subjectId, [{ id, parentId, position: at, ...fields }]);
  await saveOrder(locked, siblings.toSpliced(at, 0, id));
  await handOver(locked, task, parentId);
  if (needs.length) await setNeeds(locked, id, needs);
  return getTopic(tx, id);
}

/** Thêm cả danh sách vào cuối `parentId`, hoặc vào cuối môn. Trả cả cây. */
export async function pasteTopics(tx: Tx, { subjectId, parentId = null, text, moveTask = false }: PasteTopicsInput): Promise<TopicDTO[]> {
  const locked = await beginWrite(tx, { plan: false });
  await existingSubject(locked, subjectId);
  const topics = await listTopics(tx, subjectId);
  const { levels, task } = placeUnder(topics, parentId, moveTask);
  const { items, problems } = parseOutline(text, levels, MAX_TOPICS - topics.length);
  const wrong = problems.filter(blocks);
  if (wrong.length) throw invalid({ text: wrong.map(problemText) });
  const next = new Map<string | null, number>([[parentId, childrenOf(topics, parentId).length]]);
  const path: string[] = [];
  const rows = items.map(({ name, level }): NewRow => {
    const id = randomUUID(), parent = level ? path[level - 1]! : parentId, position = next.get(parent) ?? 0;
    next.set(parent, position + 1);
    path.splice(level, path.length, id);
    return { id, parentId: parent, position, name };
  });
  await insertRows(locked, subjectId, rows);
  await handOver(locked, task, parentId);
  return listTopics(tx, subjectId);
}

/** Đổi tên bài thì task của nó đổi tên theo, trừ khi người dùng đã đặt tên riêng cho task. */
export async function updateTopic(tx: Tx, id: string, version: number, input: TopicPatch): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const [before] = await tx<{ name: string }[]>`select name from app.topics where id = ${id} and deleted_at is null`;
  const same = <T>(value: T | undefined, column: string) => (value === undefined ? tx(column) : value);
  const { count } = await tx`
    update app.topics set
      name = ${same(input.name, "name")},
      notes = ${same(input.notes, "notes")},
      duration_min = ${same(input.durationMin, "duration_min")},
      difficulty = ${same(input.difficulty, "difficulty")},
      priority = ${same(input.priority, "priority")},
      link = ${same(input.link, "link")},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "topics", id);
  if (input.name && input.name !== before.name) {
    await tx`
      update app.tasks t set title = ${input.name}, version = t.version + 1, updated_at = now()
      from app.topics p where p.id = ${id} and t.id = p.task_id and t.title = ${before.name} and t.deleted_at is null`;
  }
  if (input.needs) await setNeeds(locked, id, input.needs);
  return getTopic(tx, id);
}

/** Thay cả danh sách "cần học trước". Vòng được tìm trên các bài, vì điều kiện của chương áp dụng cho mọi bài bên trong. */
async function setNeeds(tx: WriteTx, id: string, needs: string[]): Promise<void> {
  const { topic, topics } = await treeAt(tx, id);
  const wanted = [...new Set(needs)], known = new Set(topics.map((one) => one.id));
  if (wanted.some((need) => !known.has(need))) throw invalid({ needs: ["Không tìm thấy bài cần học trước. Hãy tải lại."] });
  const inside = new Set(subtree(topics, id).map((one) => one.id));
  if (wanted.some((need) => inside.has(need) || subtree(topics, need).some((one) => one.id === topic.id))) {
    throw invalid({ needs: ["Không chọn được chính nó, chương chứa nó hay bài bên trong nó."] });
  }
  const loop = findLoop(lessonEdges(topics.map((one) => (one.id === id ? { ...one, needs: wanted } : one))));
  if (loop) {
    const names = new Map(topics.map(({ id: key, name }) => [key, name]));
    throw invalid({ needs: [`Các bài sẽ phải học trước lẫn nhau: ${loop.map((one) => `“${names.get(one)}”`).join(" ← ")}.`] });
  }
  await tx`
    update app.topic_prerequisites set deleted_at = now()
    where topic_id = ${id} and deleted_at is null and needs_id <> all(${wanted}::uuid[])`;
  await tx`
    insert into app.topic_prerequisites (topic_id, needs_id, user_id)
    select ${id}, need, app.actor_id() from unnest(${wanted}::uuid[]) as need
    on conflict (topic_id, needs_id) do update set deleted_at = null`;
}

export async function moveTopic(tx: Tx, id: string, version: number, { parentId, index, moveTask = false }: MoveTopicInput): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { topic, topics } = await treeAt(locked, id, version);
  const result = arrange(topics, id, parentId, index);
  if ("reason" in result) throw invalid({ [result.reason === "order" ? "index" : "parentId"]: [moveText(topics, result)] });
  const { task } = parentId === topic.parentId ? { task: null } : placeUnder(topics, parentId, moveTask);
  await tx`update app.topics set parent_id = ${parentId}, version = version + 1, updated_at = now() where id = ${id}`;
  await saveOrder(locked, childrenOf(result, topic.parentId).map((one) => one.id));
  await saveOrder(locked, childrenOf(result, parentId).map((one) => one.id));
  await handOver(locked, task, parentId);
  return getTopic(tx, id);
}

/** Bản sao đứng ngay sau bản gốc, có cả các bài bên trong nhưng không có task nào. */
export async function duplicateTopic(tx: Tx, id: string): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { topic, topics } = await treeAt(locked, id);
  const originals = subtree(topics, id), copies = new Map(originals.map((one) => [one.id, randomUUID() as string]));
  if (topics.length + originals.length > MAX_TOPICS) throw invalid({ _: [NO_ROOM] });
  const siblings = childrenOf(topics, topic.parentId).map((one) => one.id), at = siblings.indexOf(id) + 1, copy = copies.get(id)!;
  const suffix = " (bản sao)";
  await insertRows(locked, topic.subjectId, originals.map((one) => ({
    ...one, id: copies.get(one.id)!, parentId: one.id === id ? topic.parentId : copies.get(one.parentId!)!, position: one.id === id ? at : one.position,
    name: one.id === id ? one.name.slice(0, MAX_NAME - suffix.length).trimEnd() + suffix : one.name,
  })));
  await saveOrder(locked, siblings.toSpliced(at, 0, copy));
  const needs = originals.flatMap((one) => one.needs.map((need) => ({ topic: copies.get(one.id)!, need: copies.get(need) ?? need })));
  await tx`
    insert into app.topic_prerequisites (topic_id, needs_id, user_id)
    select topic, need, app.actor_id() from jsonb_to_recordset(${tx.json(needs)}) as r (topic uuid, need uuid)`;
  return getTopic(tx, copy);
}

/** Xóa cả những gì bên trong. Task của các bài vẫn còn, và mục tiêu đang gồm chương này giữ lại các task đó. */
export async function deleteTopic(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { topics } = await treeAt(locked, id, version);
  const ids = subtree(topics, id).map((one) => one.id);
  await detachTopicsFromGoals(locked, ids);
  await tx`
    update app.topics set deleted_at = now(), version = version + 1, updated_at = now() where id = any(${ids}::uuid[])`;
}

/** Task của một bài: tạo khi chưa có. `done` là giá trị muốn có, nên gửi lại bao nhiêu lần cũng ra cùng kết quả. */
export async function lessonTask(tx: Tx, id: string, { done }: { done?: boolean }): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { topic, topics } = await treeAt(locked, id);
  if (childrenOf(topics, id).length) throw invalid({ _: ["Chỉ bài mới có task. Hãy chọn một bài bên trong."] });
  const taskId = topic.task?.id ?? await addTask(locked, topic);
  const task = await getTask(tx, taskId);
  if (done !== undefined && done !== (task.status === "completed")) await transitionTask(tx, taskId, task.version, done ? "completed" : "todo");
  return getTopic(tx, id);
}

/** Mô tả của task được tạo từ một bài. */
export const taskText = ({ notes, link }: Pick<TopicDTO, "notes" | "link">) => [notes, link].filter(Boolean).join("\n\n").slice(0, 5000) || null;

/** Bài phải đang chưa có task. Trả mã của task mới. */
async function addTask(tx: WriteTx, topic: TopicDTO): Promise<string> {
  const { id, subjectId, name, priority, durationMin } = topic;
  const task = await createTask(tx, { title: name, subjectId, priority, description: taskText(topic), estimatedMin: durationMin });
  await tx`update app.topics set task_id = ${task.id} where id = ${id}`;
  return task.id;
}
