-- Điểm và mục tiêu học (spec đợt 9). Dữ liệu riêng của từng người.
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.
--
-- Lịch thi không cần gì mới: kỳ thi là dòng của app.calendar_events có kind = 'exam', và mọi trường của nó đã có ở đó.
-- "Luôn khóa" do src/modules/calendar giữ: dòng loại thi đọc ra luôn là khóa, dù cột locked nói gì.

-- Điểm --------------------------------------------------------------------------

-- Môn có phần thì không có điểm nhập thẳng, và ngược lại: src/modules/grades/service.ts giữ điều này khi đang khóa.
-- Phiên bản của cả bảng điểm là subjects.version.
alter table app.subjects add column final_score numeric(4, 2)
  constraint subjects_final_score_check check (final_score between 0 and 10);

create table app.grade_parts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  subject_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  weight numeric(5, 2) not null check (weight between 0.01 and 100), -- phần trăm. Tổng của môn được phép khác 100
  score numeric(4, 2) check (score between 0 and 10), -- NULL: chưa có điểm, không bao giờ tính là 0
  position int not null check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (subject_id, user_id) references app.subjects (id, user_id)
);
create index grade_parts_subject on app.grade_parts (subject_id);
create index grade_parts_user on app.grade_parts (user_id);

-- Mức chữ của một người, cả bộ trong một dòng vì luôn đọc và lưu cùng nhau. Chưa có dòng thì dùng DEFAULT_BANDS trong
-- src/modules/grades/domain.ts, tính là phiên bản 1; vì vậy lần lưu đầu tạo dòng có phiên bản 2.
create table app.grade_bands (
  user_id uuid primary key references app.profiles (id) on delete cascade,
  bands jsonb not null check (jsonb_typeof(bands) = 'array'), -- [{"label": "A", "min": 8.5}, …], cao trước
  version bigint not null default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mục tiêu ----------------------------------------------------------------------

-- Không có cột "đã xong": nó luôn được tính từ các task.
create table app.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  period text not null check (period in ('week', 'month', 'year')),
  due_on date not null check (due_on between '2000-01-01' and '2099-12-31'), -- hết ngày này theo múi giờ hồ sơ
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create index goals_user on app.goals (user_id) where deleted_at is null;

-- Cả môn: mọi task của môn, gồm cả task thêm sau.
create table app.goal_subjects (
  goal_id uuid not null,
  subject_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (goal_id, subject_id),
  foreign key (goal_id, user_id) references app.goals (id, user_id) on delete cascade,
  foreign key (subject_id, user_id) references app.subjects (id, user_id)
);
create index goal_subjects_subject on app.goal_subjects (subject_id);
create index goal_subjects_user on app.goal_subjects (user_id);

-- Từng task được chọn riêng, thuộc môn nào cũng được.
create table app.goal_tasks (
  goal_id uuid not null,
  task_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (goal_id, task_id),
  foreign key (goal_id, user_id) references app.goals (id, user_id) on delete cascade,
  foreign key (task_id, user_id) references app.tasks (id, owner_id)
);
create index goal_tasks_task on app.goal_tasks (task_id);
create index goal_tasks_user on app.goal_tasks (user_id);

-- RLS -------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['grade_parts', 'grade_bands', 'goals', 'goal_subjects', 'goal_tasks'] loop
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

-- Quyền: không có DELETE, không đổi được id, chủ, liên kết hay created_at ------------

grant update (final_score) on app.subjects to app_runtime;
grant select, insert on app.grade_parts, app.grade_bands, app.goals, app.goal_subjects, app.goal_tasks to app_runtime;
grant update (name, weight, score, position, updated_at, deleted_at) on app.grade_parts to app_runtime;
grant update (bands, version, updated_at) on app.grade_bands to app_runtime;
grant update (title, period, due_on, version, updated_at, deleted_at) on app.goals to app_runtime;
grant update (deleted_at) on app.goal_subjects, app.goal_tasks to app_runtime;
