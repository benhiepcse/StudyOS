-- Đợt 11D: thông báo cuối ngày. Từ 21:00 giờ của người dùng, còn việc đến hạn hôm đó chưa xong thì có một thông báo, mỗi ngày nhiều nhất
-- một lần. Chỉ thêm: hai quyền dòng cho app_reminder và hai hàm. Vai trò và cách gửi giống lời nhắc ở 0015_focus.sql.

set local lock_timeout = '10s';

create policy notifications_day_end_read on app.notifications for select to app_reminder using (kind = 'day_end');
create policy notifications_day_end_insert on app.notifications for insert to app_reminder with check (kind = 'day_end' and hub_id is null);

-- Ai tới lượt lúc p_now, và còn mấy việc. Chỉ đọc.
--   Giờ yên lặng thì đợi hết giờ đó; máy tắt lúc 21:00 thì báo bù. Cả hai chỉ tới 12:00 hôm sau: muộn hơn thì thông báo không còn ích gì.
--   Việc là task cá nhân, và phần của mình trong task nhóm. Thông báo chỉ có số việc, không có tên việc hay tên nhóm nào.
--   Tắt nhắc hạn của task thì cũng không có thông báo này.
create function app.due_day_ends(p_now timestamptz) returns table (user_id uuid, data jsonb, dedup_key text)
language sql stable security definer set search_path = ''
as $$
  with items (user_id, due_at) as (
    select t.owner_id, t.due_at from app.tasks t
    where t.deleted_at is null and t.status <> 'completed' and t.owner_id is not null
      and t.due_at > p_now - interval '38 hours' and t.due_at < p_now + interval '5 hours'
    union all
    select a.user_id, t.due_at from app.hub_tasks t
      join app.hubs h on h.id = t.hub_id and h.deleted_at is null
      join app.hub_assignments a on a.task_id = t.id and a.withdrawn_at is null and not a.done
      join app.hub_members m on m.hub_id = a.hub_id and m.user_id = a.user_id and m.status = 'active'
    where t.deleted_at is null and t.status <> 'done'
      and t.due_at > p_now - interval '38 hours' and t.due_at < p_now + interval '5 hours'
  )
  select p.id, jsonb_build_object('day', d.day, 'count', count(*)), 'day_end:' || d.day
  from items i join app.profiles p on p.id = i.user_id
    cross join lateral (select p_now at time zone p.timezone as here) l
    cross join lateral (
      select case when l.here::time >= '21:00' then l.here::date when l.here::time < '12:00' then l.here::date - 1 end as day) d
    left join lateral app.quiet_window(p.quiet_hours, p.timezone, p_now) q on true
  where (i.due_at at time zone p.timezone)::date = d.day
    and (q.starts is null or q.starts > p_now)
    and cardinality(app.reminder_marks(p.settings, 'task')) > 0
    and not exists (select 1 from app.notifications n where n.user_id = p.id and n.dedup_key = 'day_end:' || d.day)
  group by p.id, d.day
$$;

-- Tác vụ nền, mỗi phút. Trả số thông báo vừa gửi, tối đa 500; đủ 500 thì có thể còn nữa. Ai đang có lệnh khác giữ khóa thì để phút sau.
-- Danh sách được tính lại sau khi có khóa, nên việc vừa xong không còn được đếm.
create function app.send_day_ends() returns int
language plpgsql security definer set search_path = '' set lock_timeout = '5s'
as $$
declare
  v_users uuid[];
  v_user uuid;
  v_rev bigint;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('app.send_day_ends', 0)) then
    return 0;
  end if;
  v_users := array(
    select s.user_id from app.user_state s
    where s.user_id in (select d.user_id from app.due_day_ends(now()) d order by d.user_id limit 500)
    for update skip locked);
  with added as (
    insert into app.notifications (user_id, kind, data, dedup_key)
    select d.user_id, 'day_end', d.data, d.dedup_key from app.due_day_ends(now()) d where d.user_id = any (v_users)
    on conflict (user_id, dedup_key) do nothing
    returning user_id
  )
  select array_agg(user_id) into v_users from added;
  for v_user in select u from unnest(v_users) u order by u loop
    update app.user_state set sync_rev = sync_rev + 1, updated_at = now() where user_id = v_user
    returning sync_rev into v_rev;
    perform app.send_sync(v_user, v_rev);
  end loop;
  return coalesce(cardinality(v_users), 0);
end
$$;

revoke execute on function app.due_day_ends(timestamptz) from public;
revoke execute on function app.send_day_ends() from public;
grant execute on function app.send_day_ends() to app_worker;

grant create on schema app to app_reminder;
alter function app.due_day_ends(timestamptz) owner to app_reminder;
alter function app.send_day_ends() owner to app_reminder;
revoke create on schema app from app_reminder;
