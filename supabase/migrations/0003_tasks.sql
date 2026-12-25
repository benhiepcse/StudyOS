-- Task và checklist. Task thuộc đúng một người hoặc một Hub; đến Đợt 7 mới có Hub nên hiện chỉ có task cá nhân.
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.

create extension if not exists unaccent with schema extensions;

-- Chữ để tìm kiếm: bỏ dấu, chữ thường, "đ" thành "d". Dùng cho cả cột lẫn từ khóa để hai bên luôn giống nhau.
-- unaccent chỉ được khai là STABLE vì từ điển của nó đổi được; ở đây chỉ dùng từ điển gốc nên kết quả cố định.
-- SECURITY DEFINER để app_runtime không cần quyền vào schema extensions; hàm không đọc bảng nào.
create function app.search_key(p_text text) returns text
language sql immutable strict parallel safe security definer set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, normalize(p_text, NFC)))
$$;
revoke execute on function app.search_key(text) from public;
grant execute on function app.search_key(text) to app_runtime;

create table app.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references app.profiles (id) on delete cascade,
  hub_id uuid,
  subject_id uuid,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  description text check (char_length(description) between 1 and 5000),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'completed')),
  -- Chặn năm gõ nhầm (0026, 20226). Rộng hơn giới hạn 2000–2099 của API một ngày mỗi bên vì múi giờ.
  due_at timestamptz check (due_at >= '1999-12-31 00:00:00+00' and due_at < '2100-01-02 00:00:00+00'),
  estimated_min int check (estimated_min between 1 and 60000),
  remaining_min int check (remaining_min between 0 and 60000),
  split_allowed boolean not null default true,
  progress_pct int not null default 0 check (progress_pct between 0 and 100),
  completed_at timestamptz,
  -- Hai cột cho task Hub; app_runtime chưa có quyền sửa.
  review_required boolean not null default false,
  needs_reassignment boolean not null default false,
  search_text text generated always as (app.search_key(title)) stored,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint tasks_one_scope check (num_nonnulls(owner_id, hub_id) = 1),
  -- Đợt 7 bỏ ràng buộc này khi có bảng Hub và policy cho thành viên.
  constraint tasks_no_hub_yet check (hub_id is null),
  constraint tasks_subject_is_personal check (subject_id is null or owner_id is not null),
  constraint tasks_estimate_pair check ((estimated_min is null) = (remaining_min is null)),
  constraint tasks_completed_pair check ((status = 'completed') = (completed_at is not null)),
  foreign key (subject_id, owner_id) references app.subjects (id, user_id)
);
create index tasks_owner on app.tasks (owner_id) where deleted_at is null;
create index tasks_subject on app.tasks (subject_id);

create table app.task_checklists (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references app.tasks (id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  position int not null check (position >= 0),
  checked boolean not null default false,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index task_checklists_task on app.task_checklists (task_id);

-- RLS -------------------------------------------------------------------------

alter table app.tasks enable row level security;
alter table app.tasks force row level security;
alter table app.task_checklists enable row level security;
alter table app.task_checklists force row level security;

create policy tasks_read on app.tasks for select to app_runtime
  using (owner_id = (select app.actor_id()));
create policy tasks_insert on app.tasks for insert to app_runtime
  with check (owner_id = (select app.actor_id()));
create policy tasks_update on app.tasks for update to app_runtime
  using (owner_id = (select app.actor_id()))
  with check (owner_id = (select app.actor_id()));

-- Đọc: ai thấy task thì thấy checklist, vì câu con cũng qua RLS của tasks.
-- Ghi: nêu rõ chủ task, để sau này mở quyền đọc cho thành viên Hub không vô tình mở luôn quyền ghi.
create policy task_checklists_read on app.task_checklists for select to app_runtime
  using (exists (select 1 from app.tasks t where t.id = task_id));
create policy task_checklists_insert on app.task_checklists for insert to app_runtime
  with check (exists (select 1 from app.tasks t where t.id = task_id and t.owner_id = (select app.actor_id())));
create policy task_checklists_update on app.task_checklists for update to app_runtime
  using (exists (select 1 from app.tasks t where t.id = task_id and t.owner_id = (select app.actor_id())))
  with check (exists (select 1 from app.tasks t where t.id = task_id and t.owner_id = (select app.actor_id())));

-- Quyền: không có DELETE, không đổi được id, chủ, Hub hay created_at; mục checklist không chuyển sang task khác ----

grant select, insert on app.tasks, app.task_checklists to app_runtime;
grant update (subject_id, title, description, priority, status, due_at, estimated_min, remaining_min, split_allowed,
  progress_pct, completed_at, version, updated_at, deleted_at) on app.tasks to app_runtime;
grant update (title, position, checked, version, updated_at, deleted_at) on app.task_checklists to app_runtime;
