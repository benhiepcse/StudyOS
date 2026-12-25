-- Phiên làm việc: giờ mà một người dành cho một task. Phiên không bao giờ đổi hạn của task.
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.
-- Các cột còn lại của SDD mục 5 (assignment_id, origin, session_kind, plan_topic_id, not_before, not_after,
-- outcome, recall_note, recall_rating) được thêm ở đợt dùng tới chúng.

-- Để một ràng buộc EXCLUDE so được cả uuid lẫn khoảng thời gian.
create extension if not exists btree_gist with schema extensions;

alter table app.tasks add constraint tasks_id_owner unique (id, owner_id);

create table app.time_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  task_id uuid not null,
  start_at timestamptz not null check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz not null check (end_at < '2100-01-02 00:00:00+00'),
  locked boolean not null default false,
  -- placed:    đang chiếm chỗ.
  -- hidden:    phiên tương lai của task đã xong; không hiện, không chiếm chỗ.
  -- displaced: task mở lại nhưng giờ cũ đã có phiên khác; vẫn hiện để người dùng chọn giờ mới, không chiếm chỗ.
  -- Phải lưu chứ không suy từ trạng thái task: phiên bị ẩn mà giờ của nó trôi qua không được tự hiện ra.
  placement text not null default 'placed' check (placement in ('placed', 'hidden', 'displaced')),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint time_blocks_length check (end_at > start_at and end_at <= start_at + interval '24 hours'),
  foreign key (task_id, user_id) references app.tasks (id, owner_id),
  -- Khoảng nửa mở: 10:00–11:00 và 11:00–12:00 không chồng nhau.
  constraint time_blocks_no_overlap exclude using gist (user_id with =, tstzrange(start_at, end_at) with &&)
    where (placement = 'placed' and deleted_at is null)
);
create index time_blocks_user_start on app.time_blocks (user_id, start_at) where deleted_at is null;
create index time_blocks_task on app.time_blocks (task_id);

-- RLS -------------------------------------------------------------------------

alter table app.time_blocks enable row level security;
alter table app.time_blocks force row level security;

create policy time_blocks_read on app.time_blocks for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy time_blocks_insert on app.time_blocks for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy time_blocks_update on app.time_blocks for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

-- Quyền: không có DELETE, không đổi được id, chủ, task hay created_at --------------

grant select, insert on app.time_blocks to app_runtime;
grant update (start_at, end_at, locked, placement, version, updated_at, deleted_at) on app.time_blocks to app_runtime;
