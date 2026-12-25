-- Tác vụ nền: hàng đợi app.jobs và ba vai trò hẹp.
--   app_access  NOLOGIN, chỉ đọc. Các migration sau cho nó sở hữu hàm kiểm tra quyền.
--   app_jobs    NOLOGIN, sở hữu ba hàm của hàng đợi, chỉ thấy bảng app.jobs.
--   app_worker  LOGIN, tiến trình chạy job dùng để kết nối. Chỉ gọi được hàm, không đọc được bảng nào.
-- app_worker tách khỏi app_runtime để route của người dùng không có đường tự nhận hay tự chạy job.

-- Không đặt mật khẩu ở đây: máy local đặt trong scripts/db.mjs, môi trường thật đặt ngoài git.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_access') then
    create role app_access nologin noinherit nobypassrls nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_jobs') then
    create role app_jobs nologin noinherit nobypassrls nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_worker') then
    create role app_worker login noinherit nobypassrls nocreatedb nocreaterole;
  end if;

  -- Vai trò thuộc cả cụm Postgres nên có thể đã tồn tại. Có sẵn với quyền rộng hơn thì dừng lại.
  if exists (
    select 1 from pg_roles
    where rolname in ('app_access', 'app_jobs', 'app_worker')
      and (rolbypassrls or rolsuper or rolcreaterole or (rolcanlogin and rolname <> 'app_worker'))
  ) or exists (
    select 1 from pg_auth_members
    where member in ('app_access'::regrole, 'app_jobs'::regrole, 'app_worker'::regrole)
  ) then
    raise exception 'app_access, app_jobs hoặc app_worker đã tồn tại với quyền quá rộng hoặc thuộc vai trò khác';
  end if;
end
$$;

-- Để migration chuyển được quyền sở hữu hàm sang hai vai trò này. Với app_jobs, postgres còn được cấp tiếp
-- app.add_job cho vai trò sở hữu các hàm nghiệp vụ ở migration sau.
grant app_access to postgres with set true, inherit false;
grant app_jobs to postgres with set true, inherit true;

grant usage on schema app to app_access, app_jobs, app_worker;
-- Hàm kiểm tra quyền tự đọc người gọi từ ngữ cảnh.
grant execute on function app.actor_id() to app_access;

-- Hàng đợi ----------------------------------------------------------------------

create table app.jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null check (job_type ~ '^[a-z][a-z0-9_]{0,39}$'),
  dedup_key text not null check (char_length(dedup_key) between 1 and 200),
  -- Chỉ chứa mã của dòng cần xử lý, không chứa nội dung của người dùng.
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  run_at timestamptz not null default now(),
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0 check (attempts between 0 and 5),
  lease_until timestamptz,
  last_error text check (char_length(last_error) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_type, dedup_key),
  check ((state = 'running') = (lease_until is not null))
);
create index jobs_due on app.jobs (run_at) where state in ('queued', 'running');

alter table app.jobs enable row level security;
alter table app.jobs force row level security;

create policy jobs_queue on app.jobs to app_jobs using (true) with check (true);
grant select on app.jobs to app_jobs;
grant insert (job_type, dedup_key, payload, run_at) on app.jobs to app_jobs;
grant update (run_at, state, attempts, lease_until, last_error, updated_at) on app.jobs to app_jobs;

-- Thêm job trong cùng transaction với lệnh nghiệp vụ. Trùng (loại, khóa) thì giữ job cũ, kể cả khi nó đã xong:
-- việc lặp lại phải tự có khóa khác nhau, ví dụ kèm ngày.
create function app.add_job(p_type text, p_dedup text, p_payload jsonb, p_run_at timestamptz) returns void
language sql security definer set search_path = ''
as $$
  insert into app.jobs (job_type, dedup_key, payload, run_at)
  values (p_type, p_dedup, p_payload, p_run_at)
  on conflict (job_type, dedup_key) do nothing;
$$;

-- Nhận job đến hạn và giữ trong 5 phút. Tiến trình chết giữa chừng thì hết 5 phút job được nhận lại.
-- p_types: các loại mà tiến trình này biết chạy. Nhờ vậy một server bản cũ không dùng hết số lần thử của job loại mới.
-- attempt tăng sau mỗi lần nhận, nên nó cũng cho biết ai đang giữ job: finish_job đòi đúng số này.
create function app.claim_jobs(p_limit int, p_types text[])
returns table (id uuid, job_type text, payload jsonb, attempt int)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  update app.jobs
  set state = 'failed', lease_until = null, last_error = 'LEASE_EXPIRED', updated_at = now()
  where state = 'running' and lease_until < now() and attempts >= 5 and job_type = any (p_types);

  return query
  with due as materialized (
    select j.id from app.jobs j
    where j.job_type = any (p_types)
      and ((j.state = 'queued' and j.run_at <= now())
        or (j.state = 'running' and j.lease_until < now() and j.attempts < 5))
    order by j.run_at
    limit p_limit
    for update skip locked
  )
  update app.jobs j
  set state = 'running', attempts = j.attempts + 1, lease_until = now() + interval '5 minutes', updated_at = now()
  from due where j.id = due.id
  returning j.id, j.job_type, j.payload, j.attempts;
end
$$;

-- Ghi kết quả của đúng lần nhận p_attempt. Lần đó đã hết hạn giữ và có người nhận lại thì bỏ qua báo cáo muộn này.
create function app.finish_job(p_id uuid, p_attempt int, p_ok boolean, p_error_code text) returns void
language sql security definer set search_path = ''
as $$
  update app.jobs
  set state = case when p_ok then 'done' when attempts >= 5 then 'failed' else 'queued' end,
      run_at = case when p_ok or attempts >= 5 then run_at
                    else now() + (array[1, 5, 25, 25])[attempts] * interval '1 minute' end,
      lease_until = null,
      last_error = case when p_ok then null else left(p_error_code, 64) end,
      updated_at = now()
  where id = p_id and attempts = p_attempt and state = 'running';
$$;

revoke execute on function app.add_job(text, text, jsonb, timestamptz) from public;
revoke execute on function app.claim_jobs(int, text[]) from public;
revoke execute on function app.finish_job(uuid, int, boolean, text) from public;
grant execute on function app.claim_jobs(int, text[]) to app_worker;
grant execute on function app.finish_job(uuid, int, boolean, text) to app_worker;

-- Đổi chủ sở hữu cần quyền CREATE trên schema; chỉ cấp trong lúc đổi.
grant create on schema app to app_jobs;
alter function app.add_job(text, text, jsonb, timestamptz) owner to app_jobs;
alter function app.claim_jobs(int, text[]) owner to app_jobs;
alter function app.finish_job(uuid, int, boolean, text) owner to app_jobs;
revoke create on schema app from app_jobs;
