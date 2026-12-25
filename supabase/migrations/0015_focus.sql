-- Đợt 10: đồng hồ học, và nhắc hạn (docs/superpowers/specs/2026-12-25-dot-10-design.md, mục 10A và 10C).
-- Chỉ thêm, không đổi gì có sẵn. Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.

set local lock_timeout = '10s';

-- Đồng hồ học -------------------------------------------------------------------

-- Giờ học là của riêng mỗi người: app_hub không có quyền gì ở hai bảng này.
create table app.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  -- Gắn với nhiều nhất một thứ. hub_task_id không có khóa ngoại, như app.time_blocks: phiên ở lại sau khi task nhóm bị xóa hẳn.
  -- Tên task không được chép vào đây: đọc qua RLS lúc xem, nên rời nhóm thì không còn thấy.
  task_id uuid,
  hub_task_id uuid,
  subject_id uuid,
  mode text not null check (mode in ('countdown', 'stopwatch', 'pomodoro')), -- phiên ghi tay là 'stopwatch'
  state text not null default 'running' check (state in ('running', 'paused', 'done')),
  target_sec int check (target_sec between 60 and 14400),
  cycle jsonb check (jsonb_typeof(cycle) = 'object'), -- {focusMin, breakMin, longBreakMin, rounds}, chép từ Cài đặt lúc bắt đầu
  applied_min int not null default 0 check (applied_min >= 0), -- số phút đã trừ vào remaining_min của task_id
  source text not null default 'timer' check (source in ('timer', 'manual')),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (task_id, user_id) references app.tasks (id, owner_id),
  foreign key (subject_id, user_id) references app.subjects (id, user_id),
  constraint focus_sessions_one_link check (num_nonnulls(task_id, hub_task_id, subject_id) <= 1),
  constraint focus_sessions_target check ((mode = 'countdown') = (target_sec is not null)),
  constraint focus_sessions_cycle check ((mode = 'pomodoro') = (cycle is not null)),
  constraint focus_sessions_applied check (applied_min = 0 or (task_id is not null and state = 'done'))
);
-- BR-14: mỗi người một phiên chưa kết thúc.
create unique index focus_sessions_one_open on app.focus_sessions (user_id) where state <> 'done' and deleted_at is null;
create index focus_sessions_task on app.focus_sessions (task_id);
create index focus_sessions_subject on app.focus_sessions (subject_id);

-- end_at trống: đoạn đang chạy. Nó có thể đã qua đích mà chưa được chốt: src/modules/focus/domain.ts (settle) tính giờ kết thúc
-- thật khi đọc, và lệnh ghi kế tiếp mới lưu lại.
create table app.focus_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  kind text not null check (kind in ('focus', 'break')),
  start_at timestamptz not null check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz check (end_at >= start_at and end_at <= start_at + interval '24 hours'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (session_id, user_id) references app.focus_sessions (id, user_id) on delete cascade,
  -- Đoạn đang chạy kéo dài vô tận, nên ràng buộc này cũng giữ mỗi người nhiều nhất một đoạn đang chạy.
  constraint focus_segments_no_overlap exclude using gist (user_id with =, tstzrange(start_at, end_at) with &&)
    where (deleted_at is null)
);
create index focus_segments_session on app.focus_segments (session_id);
create index focus_segments_user_start on app.focus_segments (user_id, start_at) where deleted_at is null;

alter table app.focus_sessions enable row level security;
alter table app.focus_sessions force row level security;
alter table app.focus_segments enable row level security;
alter table app.focus_segments force row level security;

create policy focus_sessions_read on app.focus_sessions for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy focus_sessions_insert on app.focus_sessions for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy focus_sessions_update on app.focus_sessions for update to app_runtime
  using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()));
create policy focus_segments_read on app.focus_segments for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy focus_segments_insert on app.focus_segments for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy focus_segments_update on app.focus_segments for update to app_runtime
  using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()));

-- Không có DELETE; không đổi được chủ, kiểu, đích hay giờ bắt đầu của một đoạn.
grant select, insert on app.focus_sessions, app.focus_segments to app_runtime;
grant update (task_id, hub_task_id, subject_id, state, applied_min, version, updated_at, deleted_at)
  on app.focus_sessions to app_runtime;
grant update (end_at, deleted_at) on app.focus_segments to app_runtime;

-- Nhắc hạn ------------------------------------------------------------------------

-- app_reminder: NOLOGIN, sở hữu các hàm nhắc. Nó đọc việc và cài đặt của mọi người, nhưng chỉ ghi được bốn loại thông báo
-- dưới đây và sync_rev. app_worker không đọc được gì, chỉ gọi app.send_reminders().
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_reminder') then
    create role app_reminder nologin noinherit nobypassrls nocreatedb nocreaterole;
  end if;
  if exists (
    select 1 from pg_roles
    where rolname = 'app_reminder' and (rolbypassrls or rolsuper or rolcreaterole or rolcanlogin)
  ) or exists (select 1 from pg_auth_members where member = 'app_reminder'::regrole) then
    raise exception 'app_reminder đã tồn tại với quyền quá rộng hoặc thuộc vai trò khác';
  end if;
end
$$;
grant app_reminder to postgres with set true, inherit true;
grant usage on schema app to app_reminder;
grant execute on function app.send_sync(uuid, bigint) to app_reminder;

create policy profiles_reminder on app.profiles for select to app_reminder using (true);
create policy tasks_reminder on app.tasks for select to app_reminder using (true);
create policy hubs_reminder on app.hubs for select to app_reminder using (true);
create policy hub_members_reminder on app.hub_members for select to app_reminder using (true);
create policy hub_tasks_reminder on app.hub_tasks for select to app_reminder using (true);
create policy hub_assignments_reminder on app.hub_assignments for select to app_reminder using (true);
create policy hub_events_reminder on app.hub_events for select to app_reminder using (true);
create policy calendar_events_reminder on app.calendar_events for select to app_reminder using (kind = 'exam');
create policy time_blocks_reminder on app.time_blocks for select to app_reminder using (true);
create policy user_state_reminder on app.user_state to app_reminder using (true) with check (true);
create policy notifications_reminder_read on app.notifications for select to app_reminder
  using (kind in ('task_due_soon', 'exam_soon', 'meeting_soon', 'session_soon'));
create policy notifications_reminder_insert on app.notifications for insert to app_reminder
  with check (kind in ('task_due_soon', 'exam_soon', 'meeting_soon', 'session_soon'));

grant select (id, timezone, quiet_hours, settings) on app.profiles to app_reminder;
grant select (id, owner_id, title, status, due_at, deleted_at) on app.tasks to app_reminder;
grant select (id, name, deleted_at) on app.hubs to app_reminder;
grant select (hub_id, user_id, status) on app.hub_members to app_reminder;
grant select (id, hub_id, title, status, due_at, deleted_at) on app.hub_tasks to app_reminder;
grant select (task_id, hub_id, user_id, done, withdrawn_at) on app.hub_assignments to app_reminder;
grant select (id, hub_id, title, start_at, deleted_at) on app.hub_events to app_reminder;
grant select (id, owner_id, kind, title, start_at, deleted_at) on app.calendar_events to app_reminder;
grant select (id, user_id, task_id, hub_id, hub_task_id, hub_task_title, start_at, placement, deleted_at)
  on app.time_blocks to app_reminder;
grant select (user_id, sync_rev), update (sync_rev, updated_at) on app.user_state to app_reminder;
grant select (user_id, kind, dedup_key), insert (user_id, kind, hub_id, data, dedup_key) on app.notifications to app_reminder;

-- Mỗi phút chỉ đọc những việc sắp tới, của mọi người. Các index cũ đều bắt đầu bằng chủ hoặc Hub.
create index tasks_due on app.tasks (due_at) where deleted_at is null and status <> 'completed';
create index hub_tasks_due on app.hub_tasks (due_at) where deleted_at is null and status <> 'done';
create index hub_events_start on app.hub_events (start_at) where deleted_at is null;
create index calendar_events_exam_start on app.calendar_events (start_at) where kind = 'exam' and deleted_at is null;
create index time_blocks_start on app.time_blocks (start_at) where placement = 'placed' and deleted_at is null;

-- Các mốc (số phút trước hạn) mà một người chọn cho một loại việc; rỗng là đã tắt. Mặc định trùng DEFAULT_REMINDERS trong
-- src/modules/identity/schema.ts. Cài đặt hỏng được coi như chưa đặt, để hồ sơ của một người không chặn lời nhắc của mọi người.
create function app.reminder_marks(p_settings jsonb, p_type text) returns int[]
language sql immutable security definer set search_path = ''
as $$
  select case
    when coalesce(s.v ->> 'on', case p_type when 'session' then 'false' else 'true' end) <> 'true' then '{}'
    when jsonb_typeof(s.v -> 'before') = 'array' then array(
      select (e #>> '{}')::int from jsonb_array_elements(case jsonb_typeof(s.v -> 'before') when 'array' then s.v -> 'before' else '[]' end) e
      where e #>> '{}' ~ '^[0-9]{1,5}$')
    else case p_type when 'task' then '{1440,120}' when 'exam' then '{10080,1440,120}' when 'meeting' then '{1440,15}' else '{10}' end::int[]
  end
  from (select p_settings -> 'reminders' -> p_type as v) s
$$;

-- Khoảng yên lặng đang diễn ra lúc p_now, hoặc khoảng kế tiếp. Giờ là giờ địa phương của p_zone, qua nửa đêm được. Chưa đặt, hoặc
-- đặt sai dạng, thì không có dòng nào.
create function app.quiet_window(p_quiet jsonb, p_zone text, p_now timestamptz) returns table (starts timestamptz, ends timestamptz)
language sql stable security definer set search_path = ''
as $$
  with hours as (
    select case when ok then p_quiet ->> 'from' end::time as f, case when ok then p_quiet ->> 'to' end::time as t
    from (select p_quiet ->> 'from' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and p_quiet ->> 'to' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and p_quiet ->> 'from' <> p_quiet ->> 'to' as ok) x
  ), spans as (
    select ((p_now at time zone p_zone)::date + d + f) at time zone p_zone as s,
      ((p_now at time zone p_zone)::date + d + (t < f)::int + t) at time zone p_zone as e
    from hours, generate_series(-1, 2) d where f is not null
  )
  select s, e from spans where e > p_now order by s limit 1
$$;

-- Những lời nhắc tới lượt lúc p_now mà chưa gửi. Chỉ đọc.
--   Một mốc tới lượt khi giờ của nó đã qua và việc chưa tới hạn, nên máy tắt một lúc thì lần sau báo bù. Nhiều mốc cùng tới
--   lượt thì chỉ mốc gần hạn nhất được gửi; mốc xa hơn coi như đã qua, kể cả khi chưa từng được gửi.
--   Trong giờ yên lặng, việc khẩn vẫn báo: thi trong 2 giờ, họp trong 15 phút. Mốc khác đợi hết giờ yên lặng, trừ khi hạn tới
--   trước lúc đó: mốc ấy không đợi được, nên nó tới lượt từ 60 phút trước giờ yên lặng cho đến khi tới hạn.
--   Khóa chống trùng có giờ hạn: đổi hạn thì được nhắc theo hạn mới, đổi trở lại thì mốc đã báo không báo nữa.
create function app.due_reminders(p_now timestamptz)
returns table (user_id uuid, kind text, hub_id uuid, data jsonb, dedup_key text, due_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with items (type, kind, user_id, id, due_at, hub_id, urgent, data) as (
    select 'task', 'task_due_soon', t.owner_id, t.id, t.due_at, null::uuid, 0,
      jsonb_build_object('taskId', t.id, 'title', t.title)
    from app.tasks t
    where t.deleted_at is null and t.status <> 'completed' and t.owner_id is not null
      and t.due_at > p_now and t.due_at <= p_now + interval '168 hours'
    union all
    select 'task', 'task_due_soon', a.user_id, t.id, t.due_at, h.id, 0,
      jsonb_build_object('taskId', t.id, 'title', t.title, 'hubName', h.name)
    from app.hub_tasks t
      join app.hubs h on h.id = t.hub_id and h.deleted_at is null
      join app.hub_assignments a on a.task_id = t.id and a.withdrawn_at is null and not a.done
      join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id and m.status = 'active'
    where t.deleted_at is null and t.status <> 'done' and t.due_at > p_now and t.due_at <= p_now + interval '168 hours'
    union all
    select 'exam', 'exam_soon', e.owner_id, e.id, e.start_at, null, 120,
      jsonb_build_object('examId', e.id, 'title', e.title)
    from app.calendar_events e
    where e.kind = 'exam' and e.deleted_at is null and e.owner_id is not null
      and e.start_at > p_now and e.start_at <= p_now + interval '168 hours'
    union all
    select 'meeting', 'meeting_soon', m.user_id, e.id, e.start_at, h.id, 15,
      jsonb_build_object('eventId', e.id, 'title', e.title, 'hubName', h.name)
    from app.hub_events e
      join app.hubs h on h.id = e.hub_id and h.deleted_at is null
      join app.hub_members m on m.hub_id = e.hub_id and m.status = 'active'
    where e.deleted_at is null and e.start_at > p_now and e.start_at <= p_now + interval '168 hours'
    union all
    select 'session', 'session_soon', b.user_id, b.id, b.start_at, null, 0,
      jsonb_build_object('blockId', b.id, 'title', t.title)
    from app.time_blocks b join app.tasks t on t.id = b.task_id and t.deleted_at is null and t.status <> 'completed'
    where b.placement = 'placed' and b.deleted_at is null and b.start_at > p_now and b.start_at <= p_now + interval '168 hours'
    union all
    select 'session', 'session_soon', b.user_id, b.id, b.start_at, h.id, 0,
      jsonb_build_object('blockId', b.id, 'title', b.hub_task_title, 'hubName', h.name)
    from app.time_blocks b
      join app.hubs h on h.id = b.hub_id and h.deleted_at is null
      join app.hub_members m on m.hub_id = b.hub_id and m.user_id = b.user_id and m.status = 'active'
      join app.hub_assignments a on a.task_id = b.hub_task_id and a.user_id = b.user_id and a.withdrawn_at is null and not a.done
    where b.placement = 'placed' and b.deleted_at is null and b.start_at > p_now and b.start_at <= p_now + interval '168 hours'
  ), marks as (
    select distinct on (i.kind, i.id, i.user_id) i.*, k.minutes
    from items i join app.profiles p on p.id = i.user_id
      cross join lateral unnest(app.reminder_marks(p.settings, i.type)) k (minutes)
      left join lateral app.quiet_window(p.quiet_hours, p.timezone, p_now) q on true
      cross join lateral (select i.due_at - k.minutes * interval '1 minute' as at) r
    where r.at <= p_now and (q.starts is null or q.starts > p_now or i.due_at - p_now <= i.urgent * interval '1 minute')
      or k.minutes > i.urgent and i.due_at <= q.ends and q.starts - p_now <= interval '60 minutes'
        and (r.at <= p_now or r.at >= q.starts)
    order by i.kind, i.id, i.user_id, k.minutes
  )
  select m.user_id, m.kind, m.hub_id, m.data || jsonb_build_object('dueAt', m.due_at), x.key, m.due_at
  from marks m
    cross join lateral (select concat_ws(':', 'remind', m.type, m.id, extract(epoch from m.due_at), m.minutes) as key) x
  where not exists (select 1 from app.notifications n where n.user_id = m.user_id and n.dedup_key = x.key)
$$;

-- Trong các Hub này, khóa những Hub mà không lệnh nào đang giữ, và trả mã của chúng. Thuộc app_hub, vì khóa một dòng cần quyền
-- UPDATE, mà app_reminder không nên có quyền đó trên hubs.
create function app.lock_free_hubs(p_hubs uuid[]) returns setof uuid
language sql security definer set search_path = ''
as $$
  select id from app.hubs where id = any (p_hubs) for key share skip locked
$$;

-- Một lượt gửi: việc cá nhân, và việc của các Hub trong p_hubs. p_users NULL là mọi người.
create function app.reminder_batch(p_hubs uuid[], p_users uuid[])
returns table (user_id uuid, kind text, hub_id uuid, data jsonb, dedup_key text)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, r.kind, r.hub_id, r.data, r.dedup_key
  from (select d.*, row_number() over (partition by d.user_id order by d.due_at, d.dedup_key) as place from app.due_reminders(now()) d
    where (d.hub_id is null or d.hub_id = any (p_hubs)) and (p_users is null or d.user_id = any (p_users))) r
  where r.place <= 50 order by r.due_at, r.dedup_key, r.user_id limit 500
$$;

-- Tác vụ nền, mỗi phút. Trả số lời nhắc vừa gửi: tối đa 500, và 50 cho mỗi người, để việc dồn đống của một người không làm người
-- khác bị trễ. Đủ 500 thì có thể còn nữa, và người gọi gọi tiếp trong một transaction khác (src/jobs.ts).
-- Hai tiến trình cùng chạy thì tiến trình đến sau bỏ qua lượt này.
-- Khóa hubs rồi user_state, theo SDD mục 13, nhưng không đứng chờ: Hub hay người đang có lệnh khác giữ thì để phút sau. Vì vậy một
-- Hub bị treo không chặn ai. Danh sách được tính lại sau khi có khóa: ai vừa rời Hub, vừa xong hay vừa bị gỡ thì không còn trong đó.
create function app.send_reminders() returns int
language plpgsql security definer set search_path = '' set lock_timeout = '5s'
as $$
declare
  v_hubs uuid[];
  v_users uuid[];
  v_user uuid;
  v_rev bigint;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('app.send_reminders', 0)) then
    return 0;
  end if;
  v_hubs := array(select h from app.lock_free_hubs(array(select distinct d.hub_id from app.due_reminders(now()) d where d.hub_id is not null)) h);
  v_users := array(
    select s.user_id from app.user_state s
    where s.user_id in (select r.user_id from app.reminder_batch(v_hubs, null) r)
    for update skip locked);
  with added as (
    insert into app.notifications (user_id, kind, hub_id, data, dedup_key)
    select r.user_id, r.kind, r.hub_id, r.data, r.dedup_key from app.reminder_batch(v_hubs, v_users) r
    on conflict (user_id, dedup_key) do nothing
    returning user_id
  )
  select array_agg(user_id) into v_users from added;
  for v_user in select distinct u from unnest(v_users) u order by u loop
    update app.user_state set sync_rev = sync_rev + 1, updated_at = now() where user_id = v_user
    returning sync_rev into v_rev;
    perform app.send_sync(v_user, v_rev);
  end loop;
  return coalesce(cardinality(v_users), 0);
end
$$;

-- Quyền gọi, rồi chuyển chủ, như 0010 ------------------------------------------------
revoke execute on function app.reminder_marks(jsonb, text) from public;
revoke execute on function app.quiet_window(jsonb, text, timestamptz) from public;
revoke execute on function app.due_reminders(timestamptz) from public;
revoke execute on function app.reminder_batch(uuid[], uuid[]) from public;
revoke execute on function app.lock_free_hubs(uuid[]) from public;
revoke execute on function app.send_reminders() from public;
grant execute on function app.lock_free_hubs(uuid[]) to app_reminder;
grant execute on function app.send_reminders() to app_worker;

grant create on schema app to app_reminder, app_hub;
alter function app.reminder_marks(jsonb, text) owner to app_reminder;
alter function app.quiet_window(jsonb, text, timestamptz) owner to app_reminder;
alter function app.due_reminders(timestamptz) owner to app_reminder;
alter function app.reminder_batch(uuid[], uuid[]) owner to app_reminder;
alter function app.send_reminders() owner to app_reminder;
alter function app.lock_free_hubs(uuid[]) owner to app_hub;
revoke create on schema app from app_reminder, app_hub;
