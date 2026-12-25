-- Task nhóm, Sprint, người làm (spec đợt 8, mục 3 và 4). Bảng riêng, không dùng chung app.tasks: mọi câu truy vấn task cá
-- nhân dựa vào RLS mà không lọc chủ, nên task nhóm ở đó sẽ lọt vào Today, Inbox và thống kê.
-- app_runtime chỉ đọc. Mọi lệnh ghi theo khuôn của 0008: khóa Hub, kiểm tra, ghi, nhật ký, rồi hub_changed một lần sau cùng.
-- Vì mọi lệnh đều khóa Hub trước nên trong một Hub chúng chạy lần lượt, và không cần khóa từng task hay từng Sprint.
-- Lệnh không làm thay đổi gì thì không tăng phiên bản, không ghi nhật ký và không báo cho ai.
-- Lỗi: APP01 như 0008; APP02 là một trường sai, message là tên trường, detail là câu cho người dùng.

-- Bảng ------------------------------------------------------------------------

create table app.sprints (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  goal text check (char_length(goal) between 1 and 500),
  start_on date not null check (start_on >= '2000-01-01'),
  end_on date not null check (end_on < '2100-01-01'),
  state text not null default 'upcoming' check (state in ('upcoming', 'active', 'completed')),
  started_at timestamptz,
  completed_at timestamptz,
  summary jsonb check (jsonb_typeof(summary) = 'object'), -- {total, done, points, donePoints}, chốt lúc kết thúc
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, hub_id),
  constraint sprints_length check (end_on >= start_on and end_on <= start_on + interval '1 year'),
  constraint sprints_started check ((state = 'upcoming') = (started_at is null)),
  constraint sprints_completed check (num_nonnulls(completed_at, summary) = case state when 'completed' then 2 else 0 end)
);
create unique index sprints_one_active on app.sprints (hub_id) where state = 'active';
create index sprints_hub on app.sprints (hub_id);

create table app.hub_tasks (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  sprint_id uuid, -- trống: Backlog
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  description text check (char_length(description) between 1 and 5000),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'review', 'done')),
  blocked_reason text check (char_length(blocked_reason) between 1 and 200),
  due_at timestamptz check (due_at >= '1999-12-31 00:00:00+00' and due_at < '2100-01-02 00:00:00+00'), -- như app.tasks
  estimated_min int check (estimated_min between 1 and 60000),
  points int check (points between 0 and 100),
  -- Một thứ tự chung cho cả Hub, gồm cả task trong thùng rác; mỗi cột Board hay mỗi Sprint là một phần của nó.
  -- Các số cách xa nhau để chèn vào giữa; chỉ app.hub_rank tính ra chúng.
  rank bigint not null,
  needs_reassignment boolean not null default false,
  created_by uuid references app.profiles (id) on delete set null,
  completed_at timestamptz,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, hub_id),
  foreign key (sprint_id, hub_id) references app.sprints (id, hub_id),
  constraint hub_tasks_completed check ((status = 'done') = (completed_at is not null)),
  constraint hub_tasks_done_not_blocked check (status <> 'done' or blocked_reason is null)
);
create index hub_tasks_hub on app.hub_tasks (hub_id, rank);
create index hub_tasks_sprint on app.hub_tasks (sprint_id);

-- Mỗi người mỗi task một dòng, kể cả khi được gỡ rồi giao lại, nên `id` không đổi. Người rời Hub mà phần đã xong thì dòng
-- vẫn còn hiệu lực, để biết ai đã làm.
create table app.hub_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  hub_id uuid not null,
  user_id uuid not null,
  is_primary boolean not null default false,
  done boolean not null default false,
  assigned_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  unique (task_id, user_id),
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade,
  foreign key (hub_id, user_id) references app.hub_members (hub_id, user_id) on delete cascade,
  constraint hub_assignments_primary_works check (not is_primary or withdrawn_at is null)
);
create unique index hub_assignments_one_primary on app.hub_assignments (task_id) where is_primary;
create index hub_assignments_member on app.hub_assignments (hub_id, user_id);

-- Quyền đọc -------------------------------------------------------------------

-- Các Hub của người gọi. Policy dùng `(select array(…))` để Postgres hỏi một lần cho cả câu truy vấn; gọi
-- app.is_active_member cho từng dòng thì một Hub 1000 task phải hỏi hàng nghìn lần.
create function app.my_hubs() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.hub_id from app.hub_members m join app.hubs h on h.id = m.hub_id
  where m.user_id = app.actor_id() and m.status = 'active' and h.deleted_at is null
$$;
revoke execute on function app.my_hubs() from public;
grant execute on function app.my_hubs() to app_runtime;
grant create on schema app to app_access;
alter function app.my_hubs() owner to app_access;
revoke create on schema app from app_access;

alter table app.sprints enable row level security;
alter table app.sprints force row level security;
alter table app.hub_tasks enable row level security;
alter table app.hub_tasks force row level security;
alter table app.hub_assignments enable row level security;
alter table app.hub_assignments force row level security;

create policy sprints_read on app.sprints for select to app_runtime
  using (hub_id = any ((select array(select app.my_hubs()))::uuid[]));
create policy hub_tasks_read on app.hub_tasks for select to app_runtime
  using (hub_id = any ((select array(select app.my_hubs()))::uuid[]));
create policy hub_assignments_read on app.hub_assignments for select to app_runtime
  using (hub_id = any ((select array(select app.my_hubs()))::uuid[]));
grant select on app.sprints, app.hub_tasks, app.hub_assignments to app_runtime;

create policy sprints_hub on app.sprints to app_hub using (true) with check (true);
create policy hub_tasks_hub on app.hub_tasks to app_hub using (true) with check (true);
create policy hub_assignments_hub on app.hub_assignments to app_hub using (true) with check (true);
grant select on app.sprints, app.hub_tasks, app.hub_assignments to app_hub;
grant insert (hub_id, name, goal, start_on, end_on) on app.sprints to app_hub;
grant update (name, goal, start_on, end_on, state, started_at, completed_at, summary, version, updated_at)
  on app.sprints to app_hub;
grant delete on app.sprints to app_hub; -- chỉ delete_sprint dùng
grant insert (hub_id, sprint_id, title, description, priority, due_at, estimated_min, points, rank, created_by)
  on app.hub_tasks to app_hub;
grant update (sprint_id, title, description, priority, status, blocked_reason, due_at, estimated_min, points, rank,
  needs_reassignment, completed_at, version, updated_at, deleted_at) on app.hub_tasks to app_hub;
grant delete on app.hub_tasks to app_hub; -- chỉ purge_hub_task dùng
grant insert (task_id, hub_id, user_id) on app.hub_assignments to app_hub;
grant update (is_primary, done, assigned_at, withdrawn_at) on app.hub_assignments to app_hub;

-- Hàm nội bộ --------------------------------------------------------------------

-- {"trường": {"from": …, "to": …}} của những trường khác nhau; NULL khi không có gì khác.
create function app.changes(p_old jsonb, p_new jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_object_agg(o.key, jsonb_build_object('from', o.value, 'to', n.value))
  from jsonb_each(p_old) o join jsonb_each(p_new) n on n.key = o.key
  where n.value <> o.value
$$;

-- Khóa Hub rồi đọc task còn sống. hub_id của một task không bao giờ đổi, nên được đọc trước khi khóa.
create function app.hub_task_lock(p_task uuid) returns app.hub_tasks
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks;
begin
  perform app.hub_lock((select hub_id from app.hub_tasks where id = p_task));
  select * into v_task from app.hub_tasks where id = p_task and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  return v_task;
end
$$;

create function app.sprint_lock(p_sprint uuid) returns app.sprints
language plpgsql security definer set search_path = ''
as $$
declare
  v_sprint app.sprints;
begin
  perform app.hub_lock((select hub_id from app.sprints where id = p_sprint));
  select * into v_sprint from app.sprints where id = p_sprint;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  return v_sprint;
end
$$;

-- Tên của Sprint sắp nhận task; NULL khi đích là Backlog. p_field: tên trường mà người dùng đã gửi.
create function app.open_sprint(p_hub uuid, p_sprint uuid, p_field text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_sprint app.sprints;
begin
  if p_sprint is null then
    return null;
  end if;
  select * into v_sprint from app.sprints where id = p_sprint and hub_id = p_hub;
  if not found then
    raise exception using errcode = 'APP02', message = p_field, detail = 'Sprint này không còn. Hãy chọn Sprint khác.';
  elsif v_sprint.state = 'completed' then
    raise exception 'SPRINT_CLOSED' using errcode = 'APP01';
  end if;
  return v_sprint.name;
end
$$;

-- Người gọi có được đổi tiến độ của task không: người đang được giao; hoặc bất kỳ ai, khi không còn thành viên nào được
-- giao. Người đã rời mà phần đã xong không giữ task lại.
create function app.moves_hub_task(p_task uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(bool_or(a.user_id = app.actor_id()), true)
  from app.hub_assignments a join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id
  where a.task_id = p_task and a.withdrawn_at is null and m.status = 'active'
$$;

-- Chỗ mới cho p_task (NULL: task sắp tạo): ngay trước p_before, hoặc cuối cùng khi p_before NULL. Đang ở đúng chỗ đó thì
-- trả lại số cũ. Hết khoảng trống thì đánh số lại cả Hub, không đổi thứ tự và không tăng phiên bản của task nào.
create function app.hub_rank(p_hub uuid, p_task uuid, p_before uuid) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  c_step constant bigint := 4294967296; -- chèn được 32 lần vào một chỗ, và nối đuôi được 2 tỷ lần
  v_own bigint;
  v_prev bigint;
  v_next bigint;
begin
  loop
    select rank into v_own from app.hub_tasks where id = p_task;
    select rank into v_next from app.hub_tasks where id = p_before;
    select max(rank) into v_prev from app.hub_tasks
    where hub_id = p_hub and id is distinct from p_task and (v_next is null or rank < v_next);
    if v_own > coalesce(v_prev, v_own - 1) and v_own < coalesce(v_next, v_own + 1) then
      return v_own;
    elsif v_next is null then
      return coalesce(v_prev, 0) + c_step;
    elsif v_prev is null then
      return v_next - c_step;
    elsif v_next - v_prev > 1 then
      return v_prev + (v_next - v_prev) / 2;
    end if;
    update app.hub_tasks t set rank = n.place * c_step
    from (select id, row_number() over (order by rank, id) as place from app.hub_tasks where hub_id = p_hub) n
    where t.id = n.id;
  end loop;
end
$$;

-- Đặt danh sách người làm đúng bằng p_users, ghi nhật ký và báo cho người mới. Trả những người vừa được giao, hoặc NULL khi
-- không có gì đổi. Người đang có trong danh sách giữ nguyên phần của mình; người đã rời Hub giữ lại được nhưng không thêm
-- mới được. Người gọi hàm này đang giữ khóa của Hub.
create function app.assign_hub_task(p_task app.hub_tasks, p_users uuid[], p_primary uuid) returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_members uuid[] := array(select user_id from app.hub_members where hub_id = p_task.hub_id and status = 'active');
  v_now uuid[] := array(select user_id from app.hub_assignments where task_id = p_task.id and withdrawn_at is null);
  v_was uuid := (select user_id from app.hub_assignments where task_id = p_task.id and is_primary);
  v_added uuid[] := array(select distinct u from unnest(p_users) u where u <> all (v_now));
  v_removed uuid[] := array(select u from unnest(v_now) u where u <> all (p_users));
  v_diff jsonb;
  v_log bigint;
begin
  if cardinality(p_users) > 20 or not v_added <@ v_members
      or p_primary is not null and not (p_primary = any (p_users) and p_primary = any (v_members)) then
    raise exception using errcode = 'APP02', message = 'assignees',
      detail = 'Chọn tối đa 20 người đang ở trong nhóm.';
  elsif p_task.status = 'done' and cardinality(v_added) > 0 then
    raise exception 'PARTS_OPEN' using errcode = 'APP01';
  elsif cardinality(v_added || v_removed) = 0 and p_primary is not distinct from v_was then
    return null;
  end if;

  update app.hub_assignments set withdrawn_at = now(), is_primary = false
  where task_id = p_task.id and withdrawn_at is null and user_id = any (v_removed);
  -- Bỏ người chính cũ trước, vì không lúc nào được có hai người chính.
  update app.hub_assignments set is_primary = false
  where task_id = p_task.id and is_primary and user_id is distinct from p_primary;
  insert into app.hub_assignments as a (task_id, hub_id, user_id) select p_task.id, p_task.hub_id, unnest(v_added)
  on conflict (task_id, user_id) do update set withdrawn_at = null, done = false, assigned_at = now();
  update app.hub_assignments set is_primary = true
  where task_id = p_task.id and user_id = p_primary and not is_primary;

  select jsonb_strip_nulls(jsonb_build_object(
      'added', jsonb_agg(p.display_name order by p.display_name) filter (where p.id = any (v_added)),
      'removed', jsonb_agg(p.display_name order by p.display_name) filter (where p.id = any (v_removed))))
    || coalesce(app.changes(
      jsonb_build_object('primary', max(p.display_name) filter (where p.id = v_was)),
      jsonb_build_object('primary', max(p.display_name) filter (where p.id = p_primary))), '{}')
  into v_diff from app.profiles p where p.id = any (v_added || v_removed || v_was || p_primary);
  v_log := app.hub_log(p_task.hub_id, 'task_assigned', 'task', p_task.id, jsonb_build_object('label', p_task.title) || v_diff);
  perform app.hub_notify(p_task.hub_id, array_remove(v_added, v_actor), 'task_assigned',
    jsonb_build_object('taskId', p_task.id, 'title', p_task.title,
      'personName', (select display_name from app.profiles where id = v_actor)), 'task_assigned:' || v_log);
  return v_added;
end
$$;

-- Người rời hoặc bị đưa ra: gỡ phần chưa xong và đánh dấu cần giao lại; phần đã xong ở lại nhưng không còn là người chính.
-- Là trigger để mọi đường rời Hub đều qua đây. Lệnh gây ra nó đang giữ khóa của Hub, và tự gọi hub_changed.
create function app.member_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  with gone as (
    update app.hub_assignments set is_primary = false, withdrawn_at = case when not done then now() end
    where hub_id = new.hub_id and user_id = new.user_id and withdrawn_at is null and (is_primary or not done)
    returning task_id, done
  )
  update app.hub_tasks t
  set needs_reassignment = t.needs_reassignment or not gone.done, version = version + 1, updated_at = now()
  from gone where t.id = gone.task_id;
  return null;
end
$$;
create trigger member_gone after update of status on app.hub_members
  for each row when (old.status = 'active' and new.status <> 'active') execute function app.member_gone();

-- Lệnh lên task: app_runtime gọi được ----------------------------------------------
-- p_fields, p_patch: khóa là tên cột. Chỉ những cột được liệt kê trong hàm mới được ghi; khóa khác bị bỏ qua.

create function app.create_hub_task(p_hub uuid, p_fields jsonb, p_sprint uuid, p_users uuid[], p_primary uuid) returns uuid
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
    (hub_id, sprint_id, title, description, priority, due_at, estimated_min, points, rank, created_by)
  values (p_hub, p_sprint, v_new.title, v_new.description, coalesce(v_new.priority, 'medium'), v_new.due_at,
    v_new.estimated_min, v_new.points, app.hub_rank(p_hub, null, null), app.actor_id())
  returning * into v_task;
  perform app.hub_log(p_hub, 'task_created', 'task', v_task.id, jsonb_build_object('label', v_task.title));
  perform app.assign_hub_task(v_task, coalesce(p_users, '{}'), p_primary);
  perform app.hub_changed(p_hub);
  return v_task.id;
end
$$;

-- p_users NULL là giữ nguyên người làm. Trạng thái, Sprint và thứ tự chỉ đổi qua move_hub_task.
create function app.edit_hub_task(p_task uuid, p_version bigint, p_patch jsonb, p_users uuid[], p_primary uuid) returns void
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
      'blockedReason', v_old.blocked_reason) as fields) old,
    (select jsonb_build_object('title', v_new.title, 'description', v_new.description, 'priority', v_new.priority,
      'dueAt', v_new.due_at, 'estimatedMin', v_new.estimated_min, 'points', v_new.points,
      'blockedReason', v_new.blocked_reason) as fields) new;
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

-- p_status NULL: giữ cột. p_to_sprint: có đổi sang p_sprint không (NULL là Backlog). p_place: có đổi chỗ không; khi đó đứng
-- ngay trước p_before, hoặc cuối cùng. p_before không còn, hoặc không còn ở cột hay Sprint đích, thì cũng là cuối cùng.
-- "Cuối cùng" là cuối cả Hub, nên chắc chắn là cuối của cột và của Sprint, dù màn hình đang lọc thế nào.
create function app.move_hub_task(p_task uuid, p_status text, p_to_sprint boolean, p_sprint uuid, p_place boolean, p_before uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_old app.hub_tasks := app.hub_task_lock(p_task);
  v_new app.hub_tasks := v_old;
  v_from app.sprints;
  v_sprint_name text;
  v_diff jsonb;
begin
  v_new.status := coalesce(p_status, v_old.status);
  if p_to_sprint then v_new.sprint_id := p_sprint; end if;
  if v_new.status <> v_old.status then
    if not app.moves_hub_task(p_task) then
      raise exception 'NOT_ASSIGNEE' using errcode = 'APP01';
    end if;
    if v_new.status = 'done' then
      if exists (select 1 from app.hub_assignments
          where task_id = p_task and withdrawn_at is null and not done and user_id <> v_actor) then
        raise exception 'PARTS_OPEN' using errcode = 'APP01';
      end if;
      v_new.completed_at := now();
      v_new.blocked_reason := null;
      v_new.needs_reassignment := false;
    else
      v_new.completed_at := null;
    end if;
    if 'done' in (v_old.status, v_new.status) then
      update app.hub_assignments set done = v_new.status = 'done'
      where task_id = p_task and user_id = v_actor and withdrawn_at is null;
    end if;
  end if;

  select * into v_from from app.sprints where id = v_old.sprint_id;
  if v_new.sprint_id is distinct from v_old.sprint_id then
    v_sprint_name := app.open_sprint(v_old.hub_id, v_new.sprint_id, 'sprintId');
  elsif v_from.state = 'completed' and v_new.status <> 'done' then
    v_new.sprint_id := null; -- mở lại việc của một Sprint đã xong: nó phải chờ một Sprint khác
  else
    v_sprint_name := v_from.name;
  end if;

  if p_place and p_before is distinct from p_task then
    v_new.rank := app.hub_rank(v_old.hub_id, p_task, (
      select id from app.hub_tasks
      where id = p_before and hub_id = v_old.hub_id and deleted_at is null
        and (p_status is null or status = p_status)
        and (not p_to_sprint or sprint_id is not distinct from p_sprint)));
    -- hub_rank có thể vừa đánh số lại cả Hub, nên so với số hiện tại chứ không phải v_old.rank.
    update app.hub_tasks set rank = v_new.rank where id = p_task and rank <> v_new.rank;
    p_place := found;
  else
    p_place := false;
  end if;

  v_diff := app.changes(
    jsonb_build_object('status', v_old.status, 'sprint', v_from.name, 'blockedReason', v_old.blocked_reason),
    jsonb_build_object('status', v_new.status, 'sprint', v_sprint_name, 'blockedReason', v_new.blocked_reason));
  if v_new.status <> v_old.status or v_new.sprint_id is distinct from v_old.sprint_id then
    update app.hub_tasks
    set status = v_new.status, sprint_id = v_new.sprint_id, completed_at = v_new.completed_at,
        blocked_reason = v_new.blocked_reason, needs_reassignment = v_new.needs_reassignment,
        version = version + 1, updated_at = now()
    where id = p_task;
    -- v_diff trống khi hai Sprint trùng tên.
    perform app.hub_log(v_old.hub_id, 'task_moved', 'task', p_task,
      jsonb_build_object('label', v_old.title) || coalesce(v_diff, '{}'));
  elsif not p_place then
    return;
  end if;
  perform app.hub_changed(v_old.hub_id);
end
$$;

-- Phần việc của chính người gọi. Mọi phần xong không tự đẩy task sang Xong.
create function app.set_hub_task_part(p_task uuid, p_done boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock(p_task);
  v_was boolean;
begin
  select done into v_was from app.hub_assignments
  where task_id = p_task and user_id = app.actor_id() and withdrawn_at is null;
  if not found then
    raise exception 'NOT_ASSIGNEE' using errcode = 'APP01';
  elsif v_was = p_done then
    return;
  elsif v_task.status = 'done' then
    raise exception 'PARTS_OPEN' using errcode = 'APP01';
  end if;
  update app.hub_assignments set done = p_done where task_id = p_task and user_id = app.actor_id();
  update app.hub_tasks set version = version + 1, updated_at = now() where id = p_task;
  perform app.hub_log(v_task.hub_id, 'task_edited', 'task', p_task,
    jsonb_build_object('label', v_task.title, 'part', jsonb_build_object('from', v_was, 'to', p_done)));
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Thùng rác giữ 720 giờ. Tính bằng giờ chứ không bằng ngày, để job và lệnh này luôn ra cùng một thời điểm dù khác múi giờ.
create function app.delete_hub_task(p_task uuid, p_version bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock(p_task);
begin
  if v_task.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  end if;
  update app.hub_tasks set deleted_at = now(), version = version + 1, updated_at = now() where id = p_task;
  perform app.hub_log(v_task.hub_id, 'task_deleted', 'task', p_task, jsonb_build_object('label', v_task.title));
  perform app.add_job('purge_hub_task', p_task::text || ':' || extract(epoch from now()),
    jsonb_build_object('taskId', p_task, 'hubId', v_task.hub_id), now() + interval '720 hours');
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Task đang sống thì không làm gì: hai người cùng bấm đều có kết quả họ muốn. Về đúng chỗ cũ, vì vẫn giữ `rank`.
create function app.restore_hub_task(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks;
begin
  perform app.hub_lock((select hub_id from app.hub_tasks where id = p_task));
  select * into v_task from app.hub_tasks
  where id = p_task and (deleted_at is null or deleted_at > now() - interval '720 hours');
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_task.deleted_at is null then
    return;
  elsif (select count(*) from app.hub_tasks where hub_id = v_task.hub_id and deleted_at is null) >= 1000 then
    raise exception 'HUB_TASK_LIMIT' using errcode = 'APP01';
  end if;
  update app.hub_tasks set deleted_at = null, version = version + 1, updated_at = now() where id = p_task;
  perform app.hub_log(v_task.hub_id, 'task_restored', 'task', p_task, jsonb_build_object('label', v_task.title));
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Lệnh lên Sprint: app_runtime gọi được ----------------------------------------------

create function app.create_sprint(p_hub uuid, p_name text, p_goal text, p_start date, p_end date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.hub_lock(p_hub);
  if (select count(*) from app.sprints where hub_id = p_hub) >= 100 then
    raise exception 'HUB_TASK_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.sprints (hub_id, name, goal, start_on, end_on) values (p_hub, p_name, p_goal, p_start, p_end)
  returning id into v_id;
  perform app.hub_log(p_hub, 'sprint_created', 'sprint', v_id, jsonb_build_object('label', p_name));
  perform app.hub_changed(p_hub);
  return v_id;
end
$$;

create function app.edit_sprint(p_sprint uuid, p_version bigint, p_patch jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old app.sprints := app.sprint_lock(p_sprint);
  v_new app.sprints := jsonb_populate_record(v_old, p_patch);
  v_diff jsonb := app.changes(
    jsonb_build_object('name', v_old.name, 'goal', v_old.goal, 'startOn', v_old.start_on, 'endOn', v_old.end_on),
    jsonb_build_object('name', v_new.name, 'goal', v_new.goal, 'startOn', v_new.start_on, 'endOn', v_new.end_on));
begin
  if v_old.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  elsif v_diff is null then
    return;
  elsif v_new.end_on < v_new.start_on or v_new.end_on > v_new.start_on + interval '1 year' then
    raise exception using errcode = 'APP02', message = 'endOn',
      detail = 'Ngày kết thúc phải từ ngày bắt đầu trở đi, và Sprint dài tối đa 1 năm.';
  end if;
  update app.sprints
  set name = v_new.name, goal = v_new.goal, start_on = v_new.start_on, end_on = v_new.end_on,
      version = version + 1, updated_at = now()
  where id = p_sprint;
  perform app.hub_log(v_old.hub_id, 'sprint_edited', 'sprint', p_sprint, jsonb_build_object('label', v_new.name) || v_diff);
  perform app.hub_changed(v_old.hub_id);
end
$$;

-- Bắt đầu một Sprint sắp tới, hoặc mở lại một Sprint đã xong. Mở lại không kéo về những task đã chuyển đi.
create function app.run_sprint(p_sprint uuid, p_reopen boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sprint app.sprints := app.sprint_lock(p_sprint);
begin
  if v_sprint.state <> (case when p_reopen then 'completed' else 'upcoming' end) then
    raise exception 'INVALID_TRANSITION' using errcode = 'APP01';
  elsif exists (select 1 from app.sprints where hub_id = v_sprint.hub_id and state = 'active') then
    raise exception 'SPRINT_ACTIVE' using errcode = 'APP01';
  end if;
  update app.sprints
  set state = 'active', started_at = coalesce(started_at, now()), completed_at = null, summary = null,
      version = version + 1, updated_at = now()
  where id = p_sprint;
  perform app.hub_log(v_sprint.hub_id, case when p_reopen then 'sprint_reopened' else 'sprint_started' end, 'sprint',
    p_sprint, jsonb_build_object('label', v_sprint.name));
  perform app.hub_changed(v_sprint.hub_id);
end
$$;

-- Việc chưa xong sang Sprint p_to, hoặc về Backlog khi NULL. Task trong thùng rác cũng đi theo, để khôi phục không đưa nó về
-- một Sprint đã xong; nhưng nó không được tính vào số liệu.
create function app.complete_sprint(p_sprint uuid, p_to uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sprint app.sprints := app.sprint_lock(p_sprint);
  v_to text;
  v_summary jsonb;
begin
  if v_sprint.state <> 'active' then
    raise exception 'INVALID_TRANSITION' using errcode = 'APP01';
  elsif p_to = p_sprint then
    raise exception using errcode = 'APP02', message = 'moveTo', detail = 'Chọn một Sprint khác, hoặc Backlog.';
  end if;
  v_to := app.open_sprint(v_sprint.hub_id, p_to, 'moveTo');
  select jsonb_build_object('total', count(*), 'done', count(*) filter (where status = 'done'),
    'points', coalesce(sum(points), 0), 'donePoints', coalesce(sum(points) filter (where status = 'done'), 0))
  into v_summary from app.hub_tasks where sprint_id = p_sprint and deleted_at is null;
  update app.hub_tasks set sprint_id = p_to, version = version + 1, updated_at = now()
  where sprint_id = p_sprint and status <> 'done';
  update app.sprints
  set state = 'completed', completed_at = now(), summary = v_summary, version = version + 1, updated_at = now()
  where id = p_sprint;
  perform app.hub_log(v_sprint.hub_id, 'sprint_completed', 'sprint', p_sprint,
    jsonb_build_object('label', v_sprint.name, 'movedTo', v_to) || v_summary);
  perform app.hub_changed(v_sprint.hub_id);
end
$$;

create function app.delete_sprint(p_sprint uuid, p_version bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sprint app.sprints := app.sprint_lock(p_sprint);
begin
  if v_sprint.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  elsif v_sprint.state <> 'upcoming' then
    raise exception 'INVALID_TRANSITION' using errcode = 'APP01';
  end if;
  update app.hub_tasks set sprint_id = null, version = version + 1, updated_at = now() where sprint_id = p_sprint;
  delete from app.sprints where id = p_sprint;
  perform app.hub_log(v_sprint.hub_id, 'sprint_deleted', 'sprint', p_sprint, jsonb_build_object('label', v_sprint.name));
  perform app.hub_changed(v_sprint.hub_id);
end
$$;

-- Tác vụ nền: app_worker gọi được. Xem lại deleted_at: task có thể đã được khôi phục, hoặc khôi phục rồi bị xóa lần nữa.
create function app.purge_hub_task(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_hub uuid := (select hub_id from app.hub_tasks where id = p_task);
begin
  perform 1 from app.hubs where id = v_hub for update;
  delete from app.hub_tasks where id = p_task and deleted_at <= now() - interval '720 hours';
  if found then
    perform app.hub_changed(v_hub);
  end if;
end
$$;

-- Quyền gọi, rồi chuyển chủ, như 0008 ---------------------------------------------------
do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.caller from (values
      ('app.create_hub_task(uuid, jsonb, uuid, uuid[], uuid)', 'app_runtime'),
      ('app.edit_hub_task(uuid, bigint, jsonb, uuid[], uuid)', 'app_runtime'),
      ('app.move_hub_task(uuid, text, boolean, uuid, boolean, uuid)', 'app_runtime'),
      ('app.set_hub_task_part(uuid, boolean)', 'app_runtime'),
      ('app.delete_hub_task(uuid, bigint)', 'app_runtime'),
      ('app.restore_hub_task(uuid)', 'app_runtime'),
      ('app.create_sprint(uuid, text, text, date, date)', 'app_runtime'),
      ('app.edit_sprint(uuid, bigint, jsonb)', 'app_runtime'),
      ('app.run_sprint(uuid, boolean)', 'app_runtime'),
      ('app.complete_sprint(uuid, uuid)', 'app_runtime'),
      ('app.delete_sprint(uuid, bigint)', 'app_runtime'),
      ('app.purge_hub_task(uuid)', 'app_worker'),
      ('app.changes(jsonb, jsonb)', null),
      ('app.hub_task_lock(uuid)', null),
      ('app.sprint_lock(uuid)', null),
      ('app.open_sprint(uuid, uuid, text)', null),
      ('app.moves_hub_task(uuid)', null),
      ('app.hub_rank(uuid, uuid, uuid)', null),
      ('app.assign_hub_task(app.hub_tasks, uuid[], uuid)', null),
      ('app.member_gone()', null)
    ) x (name, caller)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.caller is not null then execute format('grant execute on function %s to %I', f.fn, f.caller); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;
