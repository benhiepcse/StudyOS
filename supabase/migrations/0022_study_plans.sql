-- Kế hoạch học (docs/superpowers/specs/2026-12-24-dot-12-design.md). Chỉ thêm, không đổi dữ liệu nào đang có.
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.

set local lock_timeout = '10s';

alter table app.calendar_events add constraint calendar_events_id_owner unique (id, owner_id);

-- settings là StudySettings trong src/modules/study-plan/engine/types.ts. Sửa nó không tự dời phiên nào: phải xếp lại.
create table app.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  subject_id uuid not null,
  exam_event_id uuid,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  start_date date not null,
  end_date date not null,
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  state text not null default 'active' check (state in ('active', 'archived')), -- archived: người dùng đã dừng
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  constraint study_plans_dates check (end_date >= start_date and end_date < start_date + 370),
  foreign key (subject_id, user_id) references app.subjects (id, user_id),
  foreign key (exam_event_id, user_id) references app.calendar_events (id, owner_id)
);
create index study_plans_user on app.study_plans (user_id, created_at);
create index study_plans_subject on app.study_plans (subject_id);
create index study_plans_exam on app.study_plans (exam_event_id) where exam_event_id is not null;

-- Mỗi dòng là một task: của một bài, của buổi ôn sau vài chương, hoặc của buổi ôn tổng. Bài là chủ đề đang giữ task đó
-- (topics.task_id), nên khi bài được chia nhỏ và task chuyển sang bài con thì dòng này tự đi theo.
create table app.study_plan_items (
  plan_id uuid not null,
  task_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  kind text not null check (kind in ('lesson', 'group', 'final')),
  position int not null check (position >= 0),
  learn_min int not null default 0 check (learn_min between 0 and 60000), -- với buổi ôn: số phút của nó
  practice_min int not null default 0 check (practice_min between 0 and 60000),
  covers uuid[] not null default '{}', -- task của các bài mà buổi ôn này ôn lại
  mastered_at timestamptz, -- chỉ người dùng đặt
  created_at timestamptz not null default now(),
  primary key (plan_id, task_id),
  foreign key (plan_id, user_id) references app.study_plans (id, user_id) on delete cascade,
  foreign key (task_id, user_id) references app.tasks (id, owner_id)
);
create index study_plan_items_task on app.study_plan_items (task_id);
create index study_plan_items_user on app.study_plan_items (user_id);

create table app.study_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index study_templates_user on app.study_templates (user_id, created_at);

-- Phiên của kế hoạch học. `plan_id` có sẵn là của đề xuất xếp lịch, không phải của kế hoạch học.
-- outcome trống: người dùng chưa trả lời. Quá 24 giờ thì app coi là chưa học, nhưng không ghi vào đây.
alter table app.time_blocks
  add column study_plan_id uuid,
  add column study_kind text check (study_kind in ('learn', 'practice', 'review', 'group', 'final')),
  add column outcome text check (outcome in ('done', 'partial', 'missed')),
  add column outcome_min int check (outcome_min between 5 and 1440), -- còn thiếu bao nhiêu phút
  add column recall_note text check (char_length(recall_note) between 1 and 5000),
  add column recall_rating text check (recall_rating in ('good', 'partial', 'forgot')),
  add constraint time_blocks_study check (num_nonnulls(study_plan_id, study_kind) in (0, 2)),
  add constraint time_blocks_outcome check (coalesce(outcome = 'partial', false) = (outcome_min is not null)),
  add constraint time_blocks_outcome_study check (study_kind is not null or num_nonnulls(outcome, recall_note, recall_rating) = 0),
  add constraint time_blocks_study_plan foreign key (study_plan_id, user_id) references app.study_plans (id, user_id),
  drop constraint time_blocks_origin_check,
  add constraint time_blocks_origin_check check (origin in ('manual', 'schedule', 'study'));
create index time_blocks_study on app.time_blocks (study_plan_id) where study_plan_id is not null;

alter table app.schedule_plans
  drop constraint schedule_plans_trigger_check,
  add constraint schedule_plans_trigger_check check (trigger in (
    'optimize_today', 'optimize_range', 'balance_overdue', 'balance_hub_workload', 'prioritize_task', 'rebalance_study'));

-- RLS và quyền ------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['study_plans', 'study_plan_items', 'study_templates'] loop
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

grant select, insert on app.study_plans, app.study_plan_items, app.study_templates to app_runtime;
grant update (title, end_date, settings, state, version, updated_at, deleted_at) on app.study_plans to app_runtime;
grant update (mastered_at) on app.study_plan_items to app_runtime;
grant update (deleted_at, version, updated_at) on app.study_templates to app_runtime;
grant update (outcome, outcome_min, recall_note, recall_rating) on app.time_blocks to app_runtime;
