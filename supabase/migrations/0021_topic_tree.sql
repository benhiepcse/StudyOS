-- Cây nội dung của môn (chương, mục, bài) và việc lặp lại. Chỉ thêm, không đổi dữ liệu nào đang có.
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.

set local lock_timeout = '10s';

-- Cây -----------------------------------------------------------------------------

-- Tối đa ba cấp, "xong hay chưa" của chương và "không có vòng" do src/modules/academic giữ khi đang khóa.
-- Bài là chủ đề không có con. Xong bài nghĩa là xong task của nó, nên không có cột "đã học".
alter table app.topics
  add column parent_id uuid,
  add column position int not null default 0 check (position >= 0), -- trong các chủ đề cùng cha
  add column duration_min int check (duration_min between 5 and 60000),
  add column difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  add column priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  add column link text check (char_length(link) between 1 and 2000 and link ~* '^https?://'),
  add column task_id uuid constraint topics_task_once unique,
  add constraint topics_not_own_parent check (parent_id <> id),
  add constraint topics_id_subject unique (id, subject_id, user_id);
-- Con luôn cùng môn và cùng chủ với cha.
alter table app.topics
  add constraint topics_parent foreign key (parent_id, subject_id, user_id) references app.topics (id, subject_id, user_id),
  add constraint topics_task foreign key (task_id, user_id) references app.tasks (id, owner_id);
create index topics_parent on app.topics (parent_id) where parent_id is not null;

-- Chủ đề đang có thành cấp một, theo đúng thứ tự đang hiện.
update app.topics t set position = o.position
from (select id, row_number() over (partition by subject_id order by deleted_at is not null, created_at, id) - 1 as position from app.topics) o
where o.id = t.id;

-- `topic_id` phải học sau `needs_id`. Đặt ở chương thì áp dụng cho mọi bài bên trong.
create table app.topic_prerequisites (
  topic_id uuid not null,
  needs_id uuid not null check (needs_id <> topic_id),
  user_id uuid not null references app.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (topic_id, needs_id),
  foreign key (topic_id, user_id) references app.topics (id, user_id) on delete cascade,
  foreign key (needs_id, user_id) references app.topics (id, user_id) on delete cascade
);
create index topic_prerequisites_needs on app.topic_prerequisites (needs_id);
create index topic_prerequisites_user on app.topic_prerequisites (user_id);

-- Cả chương trong mục tiêu: task của mọi bài bên trong, gồm cả bài thêm sau.
create table app.goal_topics (
  goal_id uuid not null,
  topic_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (goal_id, topic_id),
  foreign key (goal_id, user_id) references app.goals (id, user_id) on delete cascade,
  foreign key (topic_id, user_id) references app.topics (id, user_id)
);
create index goal_topics_topic on app.goal_topics (topic_id);
create index goal_topics_user on app.goal_topics (user_id);

-- Việc lặp lại ----------------------------------------------------------------------

-- {"kind": "daily"} hoặc {"kind": "weekly", "days": [1, 3, 5]}, 0 là Chủ nhật. Lần sau được tạo khi lần này xong.
alter table app.tasks
  add column repeat_rule jsonb check (jsonb_typeof(repeat_rule) = 'object' and repeat_rule ->> 'kind' in ('daily', 'weekly')),
  add column repeat_of uuid check (repeat_of <> id),
  add constraint tasks_repeat_needs_due check (repeat_rule is null or due_at is not null),
  add constraint tasks_repeat_of foreign key (repeat_of, owner_id) references app.tasks (id, owner_id);
create unique index tasks_repeat_once on app.tasks (repeat_of) where deleted_at is null;

-- RLS và quyền ------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['topic_prerequisites', 'goal_topics'] loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy %I on app.%I for select to app_runtime
      using (user_id = (select app.actor_id()))', t || '_read', t);
    execute format('create policy %I on app.%I for insert to app_runtime
      with check (user_id = (select app.actor_id()))', t || '_insert', t);
    execute format('create policy %I on app.%I for update to app_runtime
      using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()))', t || '_update', t);
  end loop;
end $$;

grant select, insert on app.topic_prerequisites, app.goal_topics to app_runtime;
grant update (deleted_at) on app.topic_prerequisites, app.goal_topics to app_runtime;
grant update (parent_id, position, duration_min, difficulty, priority, link, task_id) on app.topics to app_runtime;
grant update (repeat_rule) on app.tasks to app_runtime;
