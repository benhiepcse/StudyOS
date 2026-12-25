-- Nền database: vai trò, schema app, hồ sơ, trạng thái đồng bộ, khóa idempotency.
-- Mặc định là cấm: mỗi quyền của app_runtime được cấp rõ ràng bên dưới.

-- Vai trò mà server Next.js dùng để kết nối. Không đặt mật khẩu ở đây:
-- máy local đặt trong scripts/db.mjs, môi trường thật đặt ngoài git.
-- Vai trò thuộc cả cụm Postgres, không thuộc database, nên có thể đã tồn tại.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime login noinherit nobypassrls nocreatedb nocreaterole;
  end if;

  -- Vai trò có sẵn với quyền rộng hơn sẽ làm RLS vô nghĩa: dừng lại thay vì dùng tiếp.
  if exists (
    select 1 from pg_roles
    where rolname = 'app_runtime' and (rolbypassrls or rolsuper or rolcreaterole)
  ) or exists (
    select 1 from pg_auth_members where member = 'app_runtime'::regrole
  ) then
    raise exception 'app_runtime đã tồn tại với quyền quá rộng hoặc thuộc vai trò khác';
  end if;
end
$$;

create schema app;
grant usage on schema app to app_runtime;

-- Người dùng của transaction hiện tại, do withActor đặt. Chưa đặt hoặc rỗng thì là NULL,
-- nên mọi policy đều sai và truy vấn trả 0 hàng.
create function app.actor_id() returns uuid
language sql stable
as $$
  select nullif(current_setting('app.actor_id', true), '')::uuid
$$;
revoke execute on function app.actor_id() from public;
grant execute on function app.actor_id() to app_runtime;

-- Hồ sơ -----------------------------------------------------------------------

create table app.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  avatar_key text,
  -- Chỉ nhận tên IANA. Biểu thức chính quy loại chuỗi POSIX như "UTC+7" mà Postgres hiểu
  -- còn trình duyệt thì không; AT TIME ZONE báo lỗi khi tên không tồn tại.
  timezone text not null default 'Asia/Ho_Chi_Minh' check (
    timezone ~ '^(UTC|Etc/GMT(\+([0-9]|1[0-2])|-([0-9]|1[0-4]))|[A-Z][A-Za-z_]+(/[A-Za-z_-]+)+)$'
    and (timestamptz '2000-01-01 00:00:00+00' at time zone timezone) is not null
  ),
  week_start int not null default 1 check (week_start between 0 and 6), -- 0 = Chủ nhật
  quiet_hours jsonb not null default '{}' check (jsonb_typeof(quiet_hours) = 'object'),
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.profiles enable row level security;
alter table app.profiles force row level security;

create policy profiles_read on app.profiles for select to app_runtime
  using (id = (select app.actor_id()));
create policy profiles_update on app.profiles for update to app_runtime
  using (id = (select app.actor_id()))
  with check (id = (select app.actor_id()));

grant select on app.profiles to app_runtime;
grant update (display_name, avatar_key, timezone, week_start, quiet_hours, settings, version, updated_at)
  on app.profiles to app_runtime;

-- Trạng thái đồng bộ ------------------------------------------------------------

create table app.user_state (
  user_id uuid primary key references app.profiles (id) on delete cascade,
  sync_rev bigint not null default 0,
  plan_rev bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.user_state enable row level security;
alter table app.user_state force row level security;

create policy user_state_read on app.user_state for select to app_runtime
  using (user_id = (select app.actor_id()));

-- Chỉ đọc. Đường ghi duy nhất là app.bump_revision.
grant select on app.user_state to app_runtime;

-- Khóa idempotency --------------------------------------------------------------

create table app.idempotency_keys (
  user_id uuid not null references app.profiles (id) on delete cascade,
  op_id uuid not null,
  request_hash text not null,
  status_code int not null,
  response_ref jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  primary key (user_id, op_id)
);
alter table app.idempotency_keys enable row level security;
alter table app.idempotency_keys force row level security;

create policy idempotency_keys_read on app.idempotency_keys for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy idempotency_keys_insert on app.idempotency_keys for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy idempotency_keys_update on app.idempotency_keys for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

-- Khóa được chèn trước khi chạy lệnh ghi, rồi điền kết quả trong cùng transaction.
grant select, insert on app.idempotency_keys to app_runtime;
grant update (status_code, response_ref) on app.idempotency_keys to app_runtime;

-- Tạo hồ sơ khi có tài khoản mới --------------------------------------------------

-- Lỗi ở đây chặn đăng ký, nên tên hiển thị luôn được đưa về dạng hợp lệ.
-- raw_user_meta_data do người dùng gửi lên: chỉ dùng để hiển thị, không dùng để cấp quyền.
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into app.profiles (id, display_name)
  values (new.id, btrim(left(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), -- form đăng ký của StudyOS
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),    -- Google
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(split_part(new.email, '@', 1)), ''),
    'Bạn'
  ), 80)));
  insert into app.user_state (user_id) values (new.id);
  return new;
end
$$;
revoke execute on function app.handle_new_user() from public;

create trigger create_profile after insert on auth.users
  for each row execute function app.handle_new_user();

-- Tăng số phiên bản và báo cho các thiết bị khác ------------------------------------

-- Trả về sync_rev mới. SECURITY DEFINER vì app_runtime không được ghi user_state hay gọi realtime;
-- không nhận mã người dùng làm tham số, chỉ tác động lên app.actor_id().
create function app.bump_revision(p_plan boolean) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_rev bigint;
begin
  update app.user_state
  set sync_rev = sync_rev + 1,
      plan_rev = plan_rev + case when p_plan then 1 else 0 end,
      updated_at = now()
  where user_id = v_actor
  returning sync_rev into v_rev;

  if v_rev is null then
    raise exception 'bump_revision: không có người dùng hợp lệ' using errcode = 'insufficient_privilege';
  end if;

  -- Tín hiệu chỉ để thiết bị khác tải lại sớm. Mất tín hiệu thì chậm hơn, không được làm hỏng lệnh lưu.
  begin
    perform realtime.send(jsonb_build_object('sync_rev', v_rev), 'sync', 'user:' || v_actor, true);
  exception when others then
    raise warning 'bump_revision: không gửi được tín hiệu (%)', sqlstate;
  end;

  return v_rev;
end
$$;
revoke execute on function app.bump_revision(boolean) from public;
grant execute on function app.bump_revision(boolean) to app_runtime;
