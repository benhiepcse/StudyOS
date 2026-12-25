-- Đợt 8C: ngày dự kiến của task nhóm, lịch họp, và phiên làm riêng cho task nhóm.
--
-- Nhóm không bao giờ biết lịch riêng của ai. Không lệnh nào của Hub báo lỗi, đếm, ghi nhật ký hay thông báo theo phiên của
-- một người; app_hub chỉ thấy phiên của task nhóm, không thấy phiên của task cá nhân.
--
-- Phiên của task nhóm luôn đi theo phần việc của chủ phiên (dòng hub_assignments của họ):
--   phần chưa xong          → phiên chiếm chỗ như phiên của task cá nhân;
--   phần đã xong            → phiên tương lai bị ẩn; bỏ dấu xong thì về giờ cũ, hoặc `displaced` khi giờ đó đã có phiên khác;
--   không còn được giao, task vào thùng rác, rời Hub, Hub bị xóa → phiên tương lai bị xóa, phiên đã bắt đầu ở lại kèm tên.
-- Task xong thì mọi phần đều xong (0010), nên không cần xét trạng thái của task.
--
-- Vì sao không thể còn phiên của người vừa bị gỡ: add_hub_block chạy khi đang giữ user_state của người gọi, và không đụng tới
-- khóa nào của Hub. Lệnh của Hub đổi hub_assignments trước, rồi hub_changed khóa user_state của từng người và mới dọn phiên
-- của họ. Ai giữ user_state trước cũng đúng: phiên tạo trước thì bị dọn, tạo sau thì thấy là không còn được giao.
-- Vì vậy mọi lệnh đổi người làm phải gọi hub_changed với người đó trong danh sách, như trước giờ vẫn vậy.

set local lock_timeout = '10s';

-- Bảng ------------------------------------------------------------------------

alter table app.hub_tasks
  add column planned_start_at timestamptz check (planned_start_at >= '1999-12-31 00:00:00+00'),
  add column planned_end_at timestamptz check (planned_end_at < '2100-01-02 00:00:00+00'),
  add constraint hub_tasks_planned check (
    num_nonnulls(planned_start_at, planned_end_at) in (0, 2)
    and planned_end_at > planned_start_at and planned_end_at <= planned_start_at + interval '744 hours'); -- 31 ngày
grant insert (planned_start_at, planned_end_at), update (planned_start_at, planned_end_at) on app.hub_tasks to app_hub;

create table app.hub_events (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  start_at timestamptz not null check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz not null check (end_at < '2100-01-02 00:00:00+00'),
  location text check (char_length(location) between 1 and 200),
  link text check (link ~ '^https?://[^[:space:]]+$' and char_length(link) <= 2000),
  created_by uuid references app.profiles (id) on delete set null,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint hub_events_length check (end_at > start_at and end_at <= start_at + interval '24 hours')
);
create index hub_events_hub_start on app.hub_events (hub_id, start_at) where deleted_at is null;

alter table app.hub_events enable row level security;
alter table app.hub_events force row level security;
create policy hub_events_read on app.hub_events for select to app_runtime
  using (hub_id = any ((select array(select app.my_hubs()))::uuid[]) and deleted_at is null);
create policy hub_events_hub on app.hub_events to app_hub using (true) with check (true);
grant select on app.hub_events to app_runtime, app_hub;
grant insert (hub_id, title, start_at, end_at, location, link, created_by),
  update (title, start_at, end_at, location, link, version, updated_at, deleted_at) on app.hub_events to app_hub;

-- hub_id và hub_task_id không có khóa ngoại: phiên đã qua ở lại sau khi task và Hub bị xóa hẳn, và khóa ngoại sẽ bắt người
-- đang giữ user_state phải chờ khóa của task, ngược thứ tự khóa của Hub.
-- hub_task_title theo kịp tên task khi còn được giao, rồi dừng ở tên lúc đó.
alter table app.time_blocks
  alter column task_id drop not null,
  add column hub_id uuid,
  add column hub_task_id uuid,
  add column hub_task_title text,
  add constraint time_blocks_one_task check (num_nonnulls(task_id, hub_task_id) = 1),
  add constraint time_blocks_hub_together check (num_nonnulls(hub_id, hub_task_id, hub_task_title) in (0, 3));
create index time_blocks_hub on app.time_blocks (user_id, hub_id) where hub_id is not null and deleted_at is null;

-- Phiên của task nhóm chỉ được tạo qua add_hub_block.
alter policy time_blocks_insert on app.time_blocks
  with check (user_id = (select app.actor_id()) and hub_task_id is null);
create policy time_blocks_hub on app.time_blocks to app_hub using (hub_task_id is not null) with check (hub_task_id is not null);
grant select (id, user_id, hub_id, hub_task_id, hub_task_title, start_at, placement, version, deleted_at),
  insert (user_id, hub_id, hub_task_id, hub_task_title, start_at, end_at),
  update (hub_task_title, placement, version, updated_at, deleted_at) on app.time_blocks to app_hub;
grant select (plan_rev), update (plan_rev) on app.user_state to app_hub;

-- plan_rev ----------------------------------------------------------------------

-- Ghi lại lịch của ai vừa đổi, để hub_changed tăng plan_rev của họ ở bước khóa cuối cùng. Là trigger để không lệnh nào của Hub
-- quên được. Danh sách nằm trong một biến chỉ sống hết transaction. Người không còn trong Hub được bỏ qua ở hub_changed.
create function app.note_plan() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_users uuid[];
begin
  if tg_table_name = 'hub_assignments' then
    v_users := array[new.user_id];
  elsif tg_table_name = 'hub_tasks' then
    v_users := array(select user_id from app.hub_assignments where task_id = new.id and withdrawn_at is null);
  elsif tg_table_name = 'hub_events' then
    v_users := array(select user_id from app.hub_members where hub_id = new.hub_id and status = 'active');
  elsif tg_table_name = 'hub_members' then
    -- Vào hay rời thì lịch họp hiện ra hay mất đi. Task bị gỡ đã có dòng riêng.
    v_users := array(select new.user_id where exists (
      select 1 from app.hub_events where hub_id = new.hub_id and deleted_at is null));
  else
    -- Hub bị xóa hay khôi phục. Người gọi được tính riêng: người cuối cùng rời, và lúc họ khôi phục, chưa phải thành viên.
    v_users := array(
      select m.user_id from app.hub_members m
      where m.hub_id = new.id and (m.status = 'active' or m.user_id = app.actor_id()) and (
        exists (select 1 from app.hub_events e where e.hub_id = new.id and e.deleted_at is null)
        or exists (select 1 from app.hub_assignments a join app.hub_tasks t on t.id = a.task_id
          where a.hub_id = new.id and a.user_id = m.user_id and a.withdrawn_at is null and t.deleted_at is null)));
  end if;
  perform set_config('app.plan_users', concat_ws(',',
    nullif(current_setting('app.plan_users', true), ''), nullif(array_to_string(v_users, ','), '')), true);
  return null;
end
$$;
create trigger note_plan_added after insert on app.hub_assignments for each row execute function app.note_plan();
create trigger note_plan after update of withdrawn_at, done on app.hub_assignments for each row
  when ((old.withdrawn_at is null, old.done) is distinct from (new.withdrawn_at is null, new.done)) execute function app.note_plan();
create trigger note_plan after update of due_at, estimated_min, priority, deleted_at on app.hub_tasks for each row
  when ((old.due_at, old.estimated_min, old.priority, old.deleted_at is null)
    is distinct from (new.due_at, new.estimated_min, new.priority, new.deleted_at is null)) execute function app.note_plan();
create trigger note_plan after insert or update on app.hub_events for each row execute function app.note_plan();
create trigger note_plan_added after insert on app.hub_members for each row execute function app.note_plan();
create trigger note_plan after update of status on app.hub_members for each row
  when ((old.status = 'active') <> (new.status = 'active')) execute function app.note_plan();
create trigger note_plan after update of deleted_at on app.hubs for each row
  when ((old.deleted_at is null) <> (new.deleted_at is null)) execute function app.note_plan();

-- Phiên của task nhóm ---------------------------------------------------------------

-- Đưa phiên của một người trong một Hub về đúng với phần việc của họ (bảng ở đầu file). Chỉ hub_changed gọi, khi vừa khóa
-- user_state của người đó. Không trả gì và không báo gì cho ai: kết quả là chuyện riêng của người đó.
create function app.follow_hub_blocks(p_hub uuid, p_user uuid) returns void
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

  -- Đổi tên không tăng phiên bản: đồng đội sửa tên task không được làm hỏng lần sửa phiên đang gõ dở.
  update app.time_blocks b set hub_task_title = t.title
  from app.hub_assignments a join app.hub_tasks t on t.id = a.task_id
  where b.user_id = p_user and b.hub_id = p_hub and b.deleted_at is null and b.hub_task_title <> t.title
    and a.task_id = b.hub_task_id and a.user_id = p_user and a.withdrawn_at is null and t.deleted_at is null;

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

-- Khác 0008: tăng cả plan_rev của những ai mà note_plan đã ghi lại, và dọn phiên của từng người khi đang giữ khóa của họ.
create or replace function app.hub_changed(p_hub uuid, p_extra uuid[] default '{}') returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan uuid[] := string_to_array(coalesce(current_setting('app.plan_users', true), ''), ',')::uuid[];
  v_user uuid;
  v_rev bigint;
begin
  perform set_config('app.plan_users', '', true);
  for v_user in
    select user_id from app.hub_members where hub_id = p_hub and status = 'active'
    union select unnest(p_extra)
    order by 1
  loop
    update app.user_state
    set sync_rev = sync_rev + 1, plan_rev = plan_rev + (v_user = any (v_plan))::int, updated_at = now()
    where user_id = v_user
    returning sync_rev into v_rev;
    if found then
      perform app.follow_hub_blocks(p_hub, v_user);
      perform app.send_sync(v_user, v_rev);
    end if;
  end loop;
end
$$;

-- Người gọi hàm này đã khóa user_state của mình (beginWrite); xem đầu file. Task không còn, không được thấy hay không được
-- giao đều cho cùng một câu trả lời.
create function app.add_hub_block(p_task uuid, p_start timestamptz, p_end timestamptz) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks;
  v_done boolean;
  v_id uuid;
begin
  select done into v_done from app.hub_assignments
  where task_id = p_task and user_id = app.actor_id() and withdrawn_at is null;
  select * into v_task from app.hub_tasks where id = p_task and deleted_at is null;
  if v_done is null or v_task.id is null or not app.is_active_member(v_task.hub_id) then
    raise exception using errcode = 'APP02', message = 'hubTaskId',
      detail = 'Bạn không được giao task này, hoặc task không còn. Hãy chọn task khác.';
  elsif v_done then
    raise exception 'TASK_COMPLETED' using errcode = 'APP01';
  end if;
  insert into app.time_blocks (user_id, hub_id, hub_task_id, hub_task_title, start_at, end_at)
  values (app.actor_id(), v_task.hub_id, p_task, v_task.title, p_start, p_end) returning id into v_id;
  return v_id;
end
$$;

-- Task: thêm ngày dự kiến. Ngoài hai cột planned_*, hai hàm này giống hệt 0010 ---------------

create or replace function app.create_hub_task(p_hub uuid, p_fields jsonb, p_sprint uuid, p_users uuid[], p_primary uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_new app.hub_tasks := jsonb_populate_record(null::app.hub_tasks, p_fields);
  v_task app.hub_tasks;
begin
  perform app.hub_lock(p_hub);
  if (select count(*) from app.hub_tasks where hub_id = p_hub and deleted_at is null) >= 1000 then
    raise exception 'HUB_TASK_LIMIT' using errcode = 'APP01';
  end if;
  perform app.open_sprint(p_hub, p_sprint, 'sprintId');
  insert into app.hub_tasks
    (hub_id, sprint_id, title, description, priority, due_at, estimated_min, points, planned_start_at, planned_end_at, rank,
      created_by)
  values (p_hub, p_sprint, v_new.title, v_new.description, coalesce(v_new.priority, 'medium'), v_new.due_at,
    v_new.estimated_min, v_new.points, v_new.planned_start_at, v_new.planned_end_at, app.hub_rank(p_hub, null, null), app.actor_id())
  returning * into v_task;
  perform app.hub_log(p_hub, 'task_created', 'task', v_task.id, jsonb_build_object('label', v_task.title));
  perform app.assign_hub_task(v_task, coalesce(p_users, '{}'), p_primary);
  perform app.hub_changed(p_hub);
  return v_task.id;
end
$$;

create or replace function app.edit_hub_task(p_task uuid, p_version bigint, p_patch jsonb, p_users uuid[], p_primary uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_old app.hub_tasks := app.hub_task_lock(p_task);
  v_new app.hub_tasks := jsonb_populate_record(v_old, p_patch);
  v_diff jsonb;
  v_added uuid[];
  -- Gửi danh sách có ít nhất một thành viên là đã giao lại, kể cả khi vẫn là những người đang làm.
  v_settled boolean := v_old.needs_reassignment and exists (
    select 1 from app.hub_members where hub_id = v_old.hub_id and status = 'active' and user_id = any (p_users));
  v_log bigint;
begin
  if v_old.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  end if;
  if v_new.blocked_reason is distinct from v_old.blocked_reason then
    if not app.moves_hub_task(p_task) then
      raise exception 'NOT_ASSIGNEE' using errcode = 'APP01';
    elsif v_old.status = 'done' then
      raise exception 'INVALID_TRANSITION' using errcode = 'APP01';
    end if;
  end if;

  select app.changes(old.fields, new.fields) into v_diff
  from (select jsonb_build_object('title', v_old.title, 'description', v_old.description, 'priority', v_old.priority,
      'dueAt', v_old.due_at, 'estimatedMin', v_old.estimated_min, 'points', v_old.points,
      'blockedReason', v_old.blocked_reason,
      'plannedStartAt', v_old.planned_start_at, 'plannedEndAt', v_old.planned_end_at) as fields) old,
    (select jsonb_build_object('title', v_new.title, 'description', v_new.description, 'priority', v_new.priority,
      'dueAt', v_new.due_at, 'estimatedMin', v_new.estimated_min, 'points', v_new.points,
      'blockedReason', v_new.blocked_reason,
      'plannedStartAt', v_new.planned_start_at, 'plannedEndAt', v_new.planned_end_at) as fields) new;
  if v_diff is not null then
    v_log := app.hub_log(v_old.hub_id, 'task_edited', 'task', p_task, jsonb_build_object('label', v_new.title) || v_diff);
  end if;
  if p_users is not null then
    v_old.title := v_new.title; -- nhật ký và thông báo giao việc dùng tên mới
    v_added := app.assign_hub_task(v_old, p_users, p_primary);
  end if;
  if v_diff is null and v_added is null and not v_settled then
    return;
  end if;

  update app.hub_tasks
  set title = v_new.title, description = v_new.description, priority = v_new.priority, due_at = v_new.due_at,
      estimated_min = v_new.estimated_min, points = v_new.points, blocked_reason = v_new.blocked_reason,
      planned_start_at = v_new.planned_start_at, planned_end_at = v_new.planned_end_at,
      needs_reassignment = needs_reassignment and not v_settled, version = version + 1, updated_at = now()
  where id = p_task;
  if v_diff ? 'dueAt' then
    -- Ai vừa được giao thì đã có tin riêng; ai đã xong phần mình thì không còn đang làm.
    perform app.hub_notify(v_old.hub_id, array(
        select a.user_id from app.hub_assignments a
          join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id and m.status = 'active'
        where a.task_id = p_task and a.withdrawn_at is null and not a.done
          and a.user_id <> v_actor and a.user_id <> all (coalesce(v_added, '{}'))),
      'task_due_changed', jsonb_build_object('taskId', p_task, 'title', v_new.title, 'dueAt', v_new.due_at,
        'personName', (select display_name from app.profiles where id = v_actor)), 'task_due_changed:' || v_log);
  end if;
  perform app.hub_changed(v_old.hub_id);
end
$$;

-- Lịch họp ----------------------------------------------------------------------------

-- Khóa Hub rồi đọc lịch họp, và kiểm tra phiên bản.
create function app.hub_event_lock(p_event uuid, p_version bigint) returns app.hub_events
language plpgsql security definer set search_path = ''
as $$
declare
  v_event app.hub_events;
begin
  perform app.hub_lock((select hub_id from app.hub_events where id = p_event));
  select * into v_event from app.hub_events where id = p_event and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_event.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  end if;
  return v_event;
end
$$;

-- Hai đầu được so ở đây vì khi sửa có thể chỉ gửi một đầu.
create function app.check_meeting_time(p_event app.hub_events) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_event.end_at <= p_event.start_at then
    raise exception using errcode = 'APP02', message = 'end', detail = 'Giờ kết thúc phải sau giờ bắt đầu.';
  elsif p_event.end_at > p_event.start_at + interval '24 hours' then
    raise exception using errcode = 'APP02', message = 'end', detail = 'Mỗi buổi họp dài tối đa 24 giờ.';
  end if;
end
$$;

-- Nhật ký, thông báo cho mọi thành viên khác, rồi hub_changed. Không bao giờ nói buổi họp có trùng lịch của ai không.
create function app.meeting_saved(p_event app.hub_events, p_what text, p_diff jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_log bigint := app.hub_log(p_event.hub_id, 'meeting_' || p_what, 'meeting', p_event.id,
    jsonb_build_object('label', p_event.title) || p_diff);
begin
  perform app.hub_notify(p_event.hub_id, null, 'meeting_' || p_what,
    jsonb_build_object('eventId', p_event.id, 'title', p_event.title, 'startAt', p_event.start_at,
      'personName', (select display_name from app.profiles where id = app.actor_id())), 'meeting:' || v_log);
  perform app.hub_changed(p_event.hub_id);
end
$$;

create function app.create_hub_event(p_hub uuid, p_fields jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_event app.hub_events := jsonb_populate_record(null::app.hub_events, p_fields);
begin
  perform app.hub_lock(p_hub);
  perform app.check_meeting_time(v_event);
  if (select count(*) from app.hub_events where hub_id = p_hub and deleted_at is null and end_at > now()) >= 500 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.hub_events (hub_id, title, start_at, end_at, location, link, created_by)
  values (p_hub, v_event.title, v_event.start_at, v_event.end_at, v_event.location, v_event.link, app.actor_id())
  returning * into v_event;
  perform app.meeting_saved(v_event, 'created', '{}');
  return v_event.id;
end
$$;

create function app.edit_hub_event(p_event uuid, p_version bigint, p_patch jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old app.hub_events := app.hub_event_lock(p_event, p_version);
  v_new app.hub_events := jsonb_populate_record(v_old, p_patch - 'id' - 'hub_id');
  v_diff jsonb := app.changes(
    jsonb_build_object('title', v_old.title, 'startAt', v_old.start_at, 'endAt', v_old.end_at, 'location', v_old.location,
      'link', v_old.link),
    jsonb_build_object('title', v_new.title, 'startAt', v_new.start_at, 'endAt', v_new.end_at, 'location', v_new.location,
      'link', v_new.link));
begin
  if v_diff is null then
    return;
  end if;
  perform app.check_meeting_time(v_new);
  update app.hub_events
  set title = v_new.title, start_at = v_new.start_at, end_at = v_new.end_at, location = v_new.location, link = v_new.link,
      version = version + 1, updated_at = now()
  where id = p_event;
  -- Nhật ký không chứa địa chỉ link (0012), chỉ nói có hay không.
  if v_diff ? 'link' then
    v_diff := v_diff || jsonb_build_object('link', jsonb_build_object('from', v_old.link is not null, 'to', v_new.link is not null));
  end if;
  perform app.meeting_saved(v_new, 'edited', v_diff);
end
$$;

create function app.delete_hub_event(p_event uuid, p_version bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event app.hub_events := app.hub_event_lock(p_event, p_version);
begin
  update app.hub_events set deleted_at = now(), version = version + 1, updated_at = now() where id = p_event;
  perform app.meeting_saved(v_event, 'deleted', '{}');
end
$$;

-- Quyền gọi, rồi chuyển chủ, như 0010. Các hàm được thay giữ nguyên chủ và quyền cũ. ----------------
do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.open from (values
      ('app.add_hub_block(uuid, timestamptz, timestamptz)', true),
      ('app.create_hub_event(uuid, jsonb)', true),
      ('app.edit_hub_event(uuid, bigint, jsonb)', true),
      ('app.delete_hub_event(uuid, bigint)', true),
      ('app.note_plan()', false),
      ('app.follow_hub_blocks(uuid, uuid)', false),
      ('app.hub_event_lock(uuid, bigint)', false),
      ('app.check_meeting_time(app.hub_events)', false),
      ('app.meeting_saved(app.hub_events, text, jsonb)', false)
    ) x (name, open)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.open then execute format('grant execute on function %s to app_runtime', f.fn); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;
