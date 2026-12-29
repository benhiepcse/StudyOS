import type { Tx } from "@/shared/db/client";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { instantAt } from "@/shared/time/zone";
import { type GoalDTO, type GoalTask, orderTasks } from "./domain";
import type { GoalPatch, NewGoalInput } from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập. Mục tiêu không đổi lịch nên dùng
// `plan: false`. Tiến độ luôn tính từ task lúc đọc, nên task đổi thì mục tiêu đúng ngay mà không phải ghi gì vào nó.

/** Chưa xong trước, theo deadline, nên mục tiêu quá hạn đứng đầu. Đã xong ở cuối, deadline mới nhất trước. Gọi với `snapshot`.
    Mục tiêu đã xong ở lại mãi mãi nên có `tasks` rỗng, chỉ có `done` và `total`; muốn xem task thì gọi getGoal. */
export async function listGoals(tx: Tx): Promise<GoalDTO[]> {
  const goals = await readGoals(tx);
  return [...goals.filter((goal) => !goal.finished), ...goals.filter((goal) => goal.finished).reverse().map((goal) => ({ ...goal, tasks: [] }))];
}

export async function getGoal(tx: Tx, id: string): Promise<GoalDTO> {
  const [goal] = await readGoals(tx, id);
  if (!goal) throw new ApiError("NOT_FOUND", 404);
  return goal;
}

type GoalRow = Pick<GoalDTO, "id" | "title" | "period" | "dueOn" | "subjectIds" | "taskIds" | "topicIds" | "topicNames" | "version"> & { timezone: string; past: boolean };
type TaskRow = Omit<GoalTask, "dueAt" | "reason"> & { goalId: string; dueAt: Date | null };

/** Theo deadline. `id`: chỉ một mục tiêu. */
async function readGoals(tx: Tx, id?: string): Promise<GoalDTO[]> {
  const goals = await tx<GoalRow[]>`
    select g.id, g.title, g.period, g.due_on::text as "dueOn", g.version, p.timezone,
      g.due_on < (now() at time zone p.timezone)::date as past,
      array(
        select l.subject_id from app.goal_subjects l join app.subjects s on s.id = l.subject_id
        where l.goal_id = g.id and l.deleted_at is null and s.deleted_at is null order by s.created_at, s.id
      ) as "subjectIds",
      array(
        select l.task_id from app.goal_tasks l join app.tasks t on t.id = l.task_id
        where l.goal_id = g.id and l.deleted_at is null and t.deleted_at is null order by t.created_at, t.id
      ) as "taskIds",
      array(
        select l.topic_id from app.goal_topics l join app.topics t on t.id = l.topic_id
        where l.goal_id = g.id and l.deleted_at is null and t.deleted_at is null order by t.created_at, t.id
      ) as "topicIds",
      array(
        select t.name from app.goal_topics l join app.topics t on t.id = l.topic_id
        where l.goal_id = g.id and l.deleted_at is null and t.deleted_at is null order by t.created_at, t.id
      ) as "topicNames"
    from app.goals g join app.profiles p on p.id = g.user_id
    where g.deleted_at is null ${id ? tx`and g.id = ${id}` : tx``}
    order by g.due_on, g.created_at, g.id`;
  // UNION bỏ trùng: task vừa thuộc cả môn vừa được chọn riêng chỉ đếm một lần. Thứ tự trong môn là thứ tự được thêm.
  const columns = tx`t.id, t.title, t.subject_id as "subjectId", t.priority, t.status, t.due_at as "dueAt", t.version, t.created_at as "createdAt"`;
  const lessons = await tx<{ goalId: string; topicId: string; taskId: string | null }[]>`
    with recursive inside (goal_id, topic_id, task_id) as (
      select l.goal_id, t.id, t.task_id from app.goal_topics l join app.topics t on t.id = l.topic_id
      where l.deleted_at is null and t.deleted_at is null ${id ? tx`and l.goal_id = ${id}` : tx``}
      union
      select i.goal_id, t.id, t.task_id from inside i join app.topics t on t.parent_id = i.topic_id where t.deleted_at is null
    )
    select i.goal_id as "goalId", i.topic_id as "topicId", k.id as "taskId"
    from inside i left join app.tasks k on k.id = i.task_id and k.deleted_at is null
    where not exists (select 1 from app.topics c where c.parent_id = i.topic_id and c.deleted_at is null)`;
  const found = lessons.filter(({ taskId }) => taskId), left = Map.groupBy(lessons.filter(({ taskId }) => !taskId), ({ goalId }) => goalId);
  const rows = await tx<TaskRow[]>`
    select "goalId", id, title, "subjectId", priority, status, "dueAt", version
    from (
      select l.goal_id as "goalId", ${columns} from app.goal_tasks l join app.tasks t on t.id = l.task_id
      where l.deleted_at is null and t.deleted_at is null ${id ? tx`and l.goal_id = ${id}` : tx``}
      union
      select l.goal_id, ${columns} from app.goal_subjects l join app.tasks t on t.subject_id = l.subject_id
      where l.deleted_at is null and t.deleted_at is null ${id ? tx`and l.goal_id = ${id}` : tx``}
      union
      select l.goal, ${columns}
      from unnest(${found.map(({ goalId }) => goalId)}::uuid[], ${found.map(({ taskId }) => taskId!)}::uuid[]) as l (goal, task) join app.tasks t on t.id = l.task
    ) found
    order by "createdAt", id`;
  const tasksOf = Map.groupBy(rows, ({ goalId }) => goalId);
  return goals.map(({ timezone, past, ...goal }) => {
    const tasks = (tasksOf.get(goal.id) ?? []).map(({ goalId: _, ...task }) => ({ ...task, dueAt: task.dueAt?.toISOString() ?? null }));
    const lessonsLeft = left.get(goal.id)?.length ?? 0, total = tasks.length + lessonsLeft;
    const done = tasks.filter(({ status }) => status === "completed").length;
    const finished = total > 0 && done === total;
    // Như task không chọn giờ: hết hạn lúc 23:59.
    const due = instantAt({ date: goal.dueOn, time: "23:59" }, timezone).toISOString();
    return { ...goal, done, total, lessonsLeft, finished, overdue: past && !finished, tasks: orderTasks(tasks, due) };
  });
}

// Ghi ---------------------------------------------------------------------------

export async function createGoal(tx: Tx, { title, period, dueOn, subjectIds, taskIds, topicIds = [] }: NewGoalInput): Promise<GoalDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const [{ id }] = await tx`
    insert into app.goals (user_id, title, period, due_on) values (app.actor_id(), ${title}, ${period}, ${dueOn}) returning id`;
  await setSubjects(locked, id, subjectIds);
  await setTasks(locked, id, taskIds);
  await setTopics(locked, id, topicIds);
  return getGoal(tx, id);
}

export async function updateGoal(tx: Tx, id: string, version: number, input: GoalPatch): Promise<GoalDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.goals set
      title = ${input.title ?? tx`title`},
      period = ${input.period ?? tx`period`},
      due_on = ${input.dueOn ?? tx`due_on`},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "goals", id);
  if (input.subjectIds) await setSubjects(locked, id, input.subjectIds);
  if (input.taskIds) await setTasks(locked, id, input.taskIds);
  if (input.topicIds) await setTopics(locked, id, input.topicIds);
  return getGoal(tx, id);
}

/** Task của mục tiêu không bị đụng tới. */
export async function deleteGoal(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.goals set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "goals", id);
}

// Khóa ngoại chặn môn và task của người khác nhưng chỉ báo lỗi chung, và không biết đến xóa mềm, nên đếm lại sau khi ghi:
// thiếu dòng nào thì có mã không dùng được, và ném lỗi hoàn tác cả lệnh.

async function setSubjects(tx: WriteTx, goalId: string, subjectIds: string[]): Promise<void> {
  await tx`
    update app.goal_subjects set deleted_at = now()
    where goal_id = ${goalId} and deleted_at is null and subject_id <> all(${subjectIds}::uuid[])`;
  const { count } = await tx`
    insert into app.goal_subjects (goal_id, subject_id, user_id)
    select ${goalId}, id, user_id from app.subjects where id = any(${subjectIds}::uuid[]) and deleted_at is null
    on conflict (goal_id, subject_id) do update set deleted_at = null`;
  if (count !== distinct(subjectIds)) throw invalid({ subjectIds: ["Không tìm thấy môn học này. Hãy chọn môn khác."] });
}

async function setTasks(tx: WriteTx, goalId: string, taskIds: string[]): Promise<void> {
  await tx`
    update app.goal_tasks set deleted_at = now()
    where goal_id = ${goalId} and deleted_at is null and task_id <> all(${taskIds}::uuid[])`;
  const { count } = await tx`
    insert into app.goal_tasks (goal_id, task_id, user_id)
    select ${goalId}, id, owner_id from app.tasks
    where id = any(${taskIds}::uuid[]) and owner_id = app.actor_id() and deleted_at is null
    on conflict (goal_id, task_id) do update set deleted_at = null`;
  if (count !== distinct(taskIds)) throw invalid({ taskIds: ["Không tìm thấy task này. Hãy chọn task khác."] });
}

async function setTopics(tx: WriteTx, goalId: string, topicIds: string[]): Promise<void> {
  await tx`
    update app.goal_topics set deleted_at = now()
    where goal_id = ${goalId} and deleted_at is null and topic_id <> all(${topicIds}::uuid[])`;
  const { count } = await tx`
    insert into app.goal_topics (goal_id, topic_id, user_id)
    select ${goalId}, id, user_id from app.topics where id = any(${topicIds}::uuid[]) and deleted_at is null
    on conflict (goal_id, topic_id) do update set deleted_at = null`;
  if (count !== distinct(topicIds)) throw invalid({ topicIds: ["Không tìm thấy chương hoặc bài này. Hãy chọn lại."] });
}

const distinct = (ids: string[]) => new Set(ids.map((id) => id.toLowerCase())).size;

/**
 * Môn bị xóa nhưng task của nó vẫn sống. Mục tiêu "cả môn" giữ các task đó thành task chọn riêng: nếu chỉ gỡ môn thì việc
 * chưa xong biến khỏi mục tiêu, và mục tiêu có thể tự thành "đã hoàn thành". Gọi trong transaction xóa môn, TRƯỚC khi task
 * bị gỡ khỏi môn.
 */
export async function detachSubjectFromGoals(tx: WriteTx, subjectId: string): Promise<void> {
  const links = await tx<{ goalId: string }[]>`
    update app.goal_subjects set deleted_at = now()
    where subject_id = ${subjectId} and deleted_at is null returning goal_id as "goalId"`;
  if (!links.length) return;
  const goalIds = links.map(({ goalId }) => goalId);
  await tx`
    insert into app.goal_tasks (goal_id, task_id, user_id)
    select g.id, t.id, g.user_id from app.goals g, app.tasks t
    where g.id = any(${goalIds}::uuid[]) and t.subject_id = ${subjectId} and t.deleted_at is null
    on conflict (goal_id, task_id) do update set deleted_at = null`;
  await tx`
    update app.goals set version = version + 1, updated_at = now()
    where id = any(${goalIds}::uuid[]) and deleted_at is null`;
}

/**
 * Chương bị xóa nhưng task của các bài vẫn sống: mục tiêu gồm chương đó giữ chúng thành task chọn riêng, như khi xóa môn.
 * `topicIds` là mọi chủ đề sắp bị xóa, cả các cấp bên trong. Gọi TRƯỚC khi xóa chúng.
 */
export async function detachTopicsFromGoals(tx: WriteTx, topicIds: string[]): Promise<void> {
  const goals = await tx<{ id: string }[]>`
    with recursive inside (goal_id, topic_id) as (
      select goal_id, topic_id from app.goal_topics where deleted_at is null
      union
      select i.goal_id, t.id from inside i join app.topics t on t.parent_id = i.topic_id where t.deleted_at is null
    ), kept as (
      insert into app.goal_tasks (goal_id, task_id, user_id)
      select g.id, k.id, g.user_id
      from inside i join app.goals g on g.id = i.goal_id join app.topics t on t.id = i.topic_id join app.tasks k on k.id = t.task_id
      where t.id = any(${topicIds}::uuid[]) and k.deleted_at is null and g.deleted_at is null
      on conflict (goal_id, task_id) do update set deleted_at = null returning goal_id as id
    ), dropped as (
      update app.goal_topics set deleted_at = now() where topic_id = any(${topicIds}::uuid[]) and deleted_at is null returning goal_id as id
    )
    select id from kept union select id from dropped`;
  await tx`
    update app.goals set version = version + 1, updated_at = now()
    where id = any(${goals.map(({ id }) => id)}::uuid[]) and deleted_at is null`;
}
