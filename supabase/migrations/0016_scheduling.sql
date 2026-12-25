-- Đợt 11: xếp lịch tự động (docs/superpowers/specs/2026-12-25-dot-11-design.md, mục "Dữ liệu").
-- Chỉ thêm, không đổi gì có sẵn. Khóa ngoại ghép và quyền theo cùng quy tắc với 0002_academic.sql.
-- Giới hạn mỗi ngày và độ dài phiên nằm trong profiles.settings.schedule.

set local lock_timeout = '10s';

-- Giờ rảnh ------------------------------------------------------------------------

-- Không dòng nào: app dùng giờ mặc định trong src/modules/scheduling/availability.ts.
-- Cả danh sách được thay một lần khi lưu, và không ai xem lại bản cũ, nên bảng này có DELETE thay cho xóa mềm.
create table app.availability_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Chủ nhật
  local_start time not null,
  local_end time not null, -- '24:00' là hết ngày; khoảng qua nửa đêm được lưu thành hai dòng
  kind text not null check (kind in ('available', 'break')),
  created_at timestamptz not null default now(),
  constraint availability_rules_length check (local_end > local_start)
);
create index availability_rules_user on app.availability_rules (user_id);

-- Đề xuất xếp lịch ------------------------------------------------------------------

-- result là SchedulingResult của engine, chỉ có mã task, không có tên: tên được đọc qua RLS lúc xem, nên rời nhóm thì không còn thấy.
create table app.schedule_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  trigger text not null check (trigger in ('optimize_today', 'optimize_range', 'balance_overdue', 'balance_hub_workload', 'prioritize_task')),
  params jsonb not null check (jsonb_typeof(params) = 'object'), -- {trigger, now}: cùng với khoảng thời gian, đủ để dựng lại dữ liệu vào của engine
  base_plan_rev bigint not null,
  input_hash text not null, -- dấu của dữ liệu vào, để biết dữ liệu có đổi mà plan_rev không tăng
  window_start timestamptz not null,
  window_end timestamptz not null,
  algorithm_ver text not null,
  state text not null default 'proposed' check (state in ('proposed', 'applied', 'rejected', 'undone')),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  choice jsonb check (jsonb_typeof(choice) = 'object'), -- {option, groupIds} đã áp dụng
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  applied_rev bigint, -- sync_rev lúc áp dụng: thứ tự các lần áp dụng. Giờ trên đồng hồ có thể lùi.
  undone_at timestamptz,
  unique (id, user_id),
  constraint schedule_plans_window check (window_end > window_start),
  constraint schedule_plans_applied check (
    (state in ('applied', 'undone')) = (applied_at is not null) and num_nonnulls(applied_at, applied_rev, choice) in (0, 3)),
  constraint schedule_plans_undone check ((state = 'undone') = (undone_at is not null))
);
create index schedule_plans_user on app.schedule_plans (user_id, created_at);

-- Bận và nghỉ luôn thắng rảnh thêm. plan_id: giờ rảnh do một phương án thêm vào; hoàn tác thì bỏ đi.
create table app.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  start_at timestamptz not null check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz not null check (end_at < '2100-01-02 00:00:00+00'),
  kind text not null check (kind in ('available', 'busy', 'break')),
  plan_id uuid,
  created_at timestamptz not null default now(),
  -- Ngày đổi giờ mùa dài nhất là 25 giờ.
  constraint availability_exceptions_length check (end_at > start_at and end_at <= start_at + interval '25 hours'),
  foreign key (plan_id, user_id) references app.schedule_plans (id, user_id) on delete set null (plan_id)
);
create index availability_exceptions_user on app.availability_exceptions (user_id, start_at);
create index availability_exceptions_plan on app.availability_exceptions (plan_id) where plan_id is not null;

-- Phiên: ai đã chọn giờ này, và đề xuất nào đã đặt nó. Mặc định 'manual' để mã cũ vẫn ghi được như trước.
alter table app.time_blocks
  add column origin text not null default 'manual' check (origin in ('manual', 'schedule')),
  add column plan_id uuid,
  add constraint time_blocks_id_user unique (id, user_id),
  add constraint time_blocks_plan foreign key (plan_id, user_id) references app.schedule_plans (id, user_id) on delete set null (plan_id);
create index time_blocks_plan on app.time_blocks (plan_id) where plan_id is not null;
grant update (origin, plan_id) on app.time_blocks to app_runtime;

-- Mỗi phiên mà một lần áp dụng đã đổi. before trống: phiên được tạo; after trống: phiên bị bỏ.
create table app.plan_applications (
  plan_id uuid not null,
  block_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  before jsonb check (jsonb_typeof(before) = 'object'), -- {startAt, endAt, origin, planId, clashed}
  after jsonb check (jsonb_typeof(after) = 'object'), -- {startAt, endAt}
  after_version bigint not null,
  primary key (plan_id, block_id),
  foreign key (plan_id, user_id) references app.schedule_plans (id, user_id) on delete cascade,
  foreign key (block_id, user_id) references app.time_blocks (id, user_id) on delete cascade,
  constraint plan_applications_change check (num_nonnulls(before, after) > 0)
);
create index plan_applications_block on app.plan_applications (block_id);

-- Số phút còn lại của riêng mình cho một task nhóm ------------------------------------------

-- Chỉ chủ đọc và ghi. app_hub chỉ thấy ba cột mã, để xóa khi người đó rời Hub hay thôi được giao (follow_hub_blocks); không hàm
-- nào của Hub đọc được số phút. Không có khóa ngoại tới task nhóm, vì cùng lý do với app.time_blocks (0013): thứ tự khóa.
create table app.hub_effort (
  user_id uuid not null references app.profiles (id) on delete cascade,
  hub_task_id uuid not null,
  hub_id uuid not null,
  remaining_min int not null check (remaining_min between 0 and 60000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, hub_task_id)
);
create index hub_effort_hub on app.hub_effort (user_id, hub_id);

-- RLS và quyền --------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['availability_rules', 'availability_exceptions', 'schedule_plans', 'plan_applications', 'hub_effort'] loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy %I on app.%I for select to app_runtime using (user_id = (select app.actor_id()))', t || '_read', t);
  end loop;
  foreach t in array array['availability_rules', 'availability_exceptions', 'schedule_plans', 'plan_applications'] loop
    execute format('create policy %I on app.%I for insert to app_runtime with check (user_id = (select app.actor_id()))', t || '_insert', t);
  end loop;
  foreach t in array array['availability_rules', 'availability_exceptions', 'schedule_plans', 'hub_effort'] loop
    execute format('create policy %I on app.%I for delete to app_runtime using (user_id = (select app.actor_id()))', t || '_delete', t);
  end loop;
  foreach t in array array['schedule_plans', 'hub_effort'] loop
    execute format('create policy %I on app.%I for update to app_runtime using (user_id = (select app.actor_id()))
      with check (user_id = (select app.actor_id()))', t || '_update', t);
  end loop;
end
$$;

-- Chỉ cho task đang được giao cho mình, và đúng Hub của nó. hub_assignments có RLS riêng: không còn trong Hub thì không thấy dòng nào.
create policy hub_effort_insert on app.hub_effort for insert to app_runtime
  with check (user_id = (select app.actor_id()) and exists (
    select 1 from app.hub_assignments a
    where a.task_id = hub_effort.hub_task_id and a.hub_id = hub_effort.hub_id and a.user_id = (select app.actor_id()) and a.withdrawn_at is null));
create policy hub_effort_hub_read on app.hub_effort for select to app_hub using (true);
create policy hub_effort_hub_delete on app.hub_effort for delete to app_hub using (true);

grant select, delete on app.availability_rules, app.availability_exceptions, app.schedule_plans, app.hub_effort to app_runtime;
grant select on app.plan_applications to app_runtime;
grant insert (user_id, weekday, local_start, local_end, kind) on app.availability_rules to app_runtime;
grant insert (user_id, start_at, end_at, kind, plan_id) on app.availability_exceptions to app_runtime;
grant insert (user_id, trigger, params, base_plan_rev, input_hash, window_start, window_end, algorithm_ver, result) on app.schedule_plans to app_runtime;
grant update (state, choice, applied_at, applied_rev, undone_at) on app.schedule_plans to app_runtime;
grant insert (plan_id, block_id, user_id, before, after, after_version) on app.plan_applications to app_runtime;
grant insert (user_id, hub_task_id, hub_id, remaining_min), update (remaining_min, updated_at) on app.hub_effort to app_runtime;
grant select (user_id, hub_task_id, hub_id), delete on app.hub_effort to app_hub;

-- Khác 0014: xóa cả số phút còn lại của người đó, theo cùng điều kiện với phiên của họ. Chủ và quyền gọi giữ nguyên.
create or replace function app.follow_hub_blocks(p_hub uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_block uuid;
begin
  -- Phiên ẩn hay chưa có chỗ thì chưa từng được làm, nên bị xóa dù giờ của nó đã qua.
  update app.time_blocks b set deleted_at = now(), version = version + 1, updated_at = now()
  where b.user_id = p_user and b.hub_id = p_hub and b.deleted_at is null
    and (b.start_at > now() or b.placement <> 'placed')
    and not exists (
      select 1 from app.hub_assignments a
        join app.hub_tasks t on t.id = a.task_id
        join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id
        join app.hubs h on h.id = a.hub_id
      where a.task_id = b.hub_task_id and a.user_id = p_user and a.withdrawn_at is null
        and t.deleted_at is null and m.status = 'active' and h.deleted_at is null);

  delete from app.hub_effort e
  where e.user_id = p_user and e.hub_id = p_hub
    and not exists (
      select 1 from app.hub_assignments a
        join app.hub_tasks t on t.id = a.task_id
        join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id
        join app.hubs h on h.id = a.hub_id
      where a.task_id = e.hub_task_id and a.user_id = p_user and a.withdrawn_at is null
        and t.deleted_at is null and m.status = 'active' and h.deleted_at is null);

  -- Người đã rời giữ tên của lúc họ còn ở đó, kể cả khi phần đã xong vẫn đứng tên họ.
  -- Đổi tên không tăng phiên bản: đồng đội sửa tên task không được làm hỏng lần sửa phiên đang gõ dở.
  update app.time_blocks b set hub_task_title = t.title
  from app.hub_assignments a join app.hub_tasks t on t.id = a.task_id
  where b.user_id = p_user and b.hub_id = p_hub and b.deleted_at is null and b.hub_task_title <> t.title
    and a.task_id = b.hub_task_id and a.user_id = p_user and a.withdrawn_at is null and t.deleted_at is null
    and exists (select 1 from app.hub_members m where m.hub_id = p_hub and m.user_id = p_user and m.status = 'active');

  update app.time_blocks b set placement = 'hidden', version = version + 1, updated_at = now()
  from app.hub_assignments a
  where b.user_id = p_user and b.hub_id = p_hub and b.deleted_at is null and b.placement = 'placed' and b.start_at > now()
    and a.task_id = b.hub_task_id and a.user_id = p_user and a.done;

  -- Từng phiên một, và để ràng buộc chống chồng giờ trả lời: app_hub không được đọc phiên của task cá nhân.
  for v_block in
    select b.id from app.time_blocks b join app.hub_assignments a on a.task_id = b.hub_task_id and a.user_id = b.user_id
    where b.user_id = p_user and b.hub_id = p_hub and b.deleted_at is null and b.placement = 'hidden' and not a.done
  loop
    begin
      update app.time_blocks set placement = 'placed', version = version + 1, updated_at = now() where id = v_block;
    exception when exclusion_violation then
      update app.time_blocks set placement = 'displaced', version = version + 1, updated_at = now() where id = v_block;
    end;
  end loop;
end
$$;
