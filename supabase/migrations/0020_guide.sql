-- Hướng dẫn dùng app: mỗi người đã xem bài nào, tới bước nào. Chỉ thêm, không đổi bảng nào đang có.

set local lock_timeout = '10s';

create table app.guide_progress (
  user_id uuid not null references app.profiles (id) on delete cascade,
  guide_id text not null check (char_length(guide_id) between 1 and 60),
  guide_version int not null check (guide_version >= 1),
  step int not null check (step >= 0),
  status text not null check (status in ('started', 'completed', 'skipped')),
  updated_at timestamptz not null default now(),
  primary key (user_id, guide_id)
);

alter table app.guide_progress enable row level security;
alter table app.guide_progress force row level security;
create policy guide_progress_read on app.guide_progress for select to app_runtime using (user_id = (select app.actor_id()));
create policy guide_progress_insert on app.guide_progress for insert to app_runtime with check (user_id = (select app.actor_id()));
create policy guide_progress_update on app.guide_progress for update to app_runtime
  using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()));
grant select, insert on app.guide_progress to app_runtime;
grant update (guide_version, step, status, updated_at) on app.guide_progress to app_runtime;
