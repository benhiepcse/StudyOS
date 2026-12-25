-- Học kỳ, môn học, chủ đề. Chỉ thuộc cá nhân.
-- Khóa ngoại ghép (…, user_id) khiến database tự từ chối dòng trỏ sang dữ liệu của người khác,
-- kể cả khi biết UUID: khóa ngoại không đi qua RLS.
-- Xóa mềm bằng deleted_at; app_runtime không có quyền DELETE. Policy không lọc deleted_at, câu truy vấn tự lọc.

create table app.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create index semesters_user on app.semesters (user_id);

create table app.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  semester_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  -- Khóa của màu module trong tokens.css, không phải mã màu. Trùng SUBJECT_COLORS trong modules/academic/schema.ts.
  color text not null check (color in (
    'dashboard', 'courses', 'tasks', 'calendar', 'focus', 'hub',
    'analytics', 'documents', 'ai', 'grades', 'goals', 'exams'
  )),
  notes text check (char_length(notes) between 1 and 5000),
  archived_at timestamptz, -- ẩn khỏi danh sách, vẫn mở được và giữ mọi liên kết
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (semester_id, user_id) references app.semesters (id, user_id)
);
create index subjects_user_semester on app.subjects (user_id, semester_id);

create table app.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  subject_id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  notes text check (char_length(notes) between 1 and 5000),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (subject_id, user_id) references app.subjects (id, user_id)
);
create index topics_user_subject on app.topics (user_id, subject_id);

-- RLS -------------------------------------------------------------------------

alter table app.semesters enable row level security;
alter table app.semesters force row level security;
alter table app.subjects enable row level security;
alter table app.subjects force row level security;
alter table app.topics enable row level security;
alter table app.topics force row level security;

create policy semesters_read on app.semesters for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy semesters_insert on app.semesters for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy semesters_update on app.semesters for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

create policy subjects_read on app.subjects for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy subjects_insert on app.subjects for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy subjects_update on app.subjects for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

create policy topics_read on app.topics for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy topics_insert on app.topics for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy topics_update on app.topics for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

-- Quyền: không có DELETE, không đổi được id, user_id hay created_at ------------------

grant select, insert on app.semesters, app.subjects, app.topics to app_runtime;
grant update (name, version, updated_at, deleted_at) on app.semesters to app_runtime;
grant update (semester_id, name, color, notes, archived_at, version, updated_at, deleted_at)
  on app.subjects to app_runtime;
grant update (name, notes, version, updated_at, deleted_at) on app.topics to app_runtime;
