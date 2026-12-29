-- Ngày bận trong Hub. Chỉ thêm: một hàm đọc, để cả nhóm được cảnh báo khi hạn của một task rơi vào ngày người làm đã chặn.
-- Thành viên khác chỉ biết AI bận từ lúc nào đến lúc nào, và chỉ với khoảng "bận" dài cả ngày. Giờ bận lẻ, ngày "nghỉ", lịch riêng
-- và lý do vẫn chỉ mình người đó thấy.

set local lock_timeout = '10s';

-- app_access không thấy được dòng nào khác, kể cả khi hàm dưới đây viết sai. 23 giờ: ngày đổi giờ mùa ngắn nhất.
create policy availability_exceptions_access on app.availability_exceptions for select to app_access
  using (kind = 'busy' and end_at - start_at >= interval '23 hours');
grant select (user_id, start_at, end_at, kind) on app.availability_exceptions to app_access;

create function app.hub_busy_days(p_hub uuid) returns table (user_id uuid, start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select distinct e.user_id, e.start_at, e.end_at
  from app.hub_members m join app.availability_exceptions e on e.user_id = m.user_id
  where m.hub_id = p_hub and m.status = 'active' and app.is_active_member(p_hub)
    and e.kind = 'busy' and e.end_at - e.start_at >= interval '23 hours' and e.end_at > now()
$$;

revoke execute on function app.hub_busy_days(uuid) from public;
grant execute on function app.hub_busy_days(uuid) to app_runtime;
grant create on schema app to app_access;
alter function app.hub_busy_days(uuid) owner to app_access;
revoke create on schema app from app_access;
