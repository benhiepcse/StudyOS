-- Chặn đoán mật khẩu của một tài khoản: sai 10 lần trong 15 phút thì app không hỏi Auth nữa cho tới khi lần cũ nhất hết hạn.
-- Giới hạn của Auth tính theo địa chỉ IP, nên không chặn được người đoán từ nhiều địa chỉ. Lưu bản băm, không lưu email.

set local lock_timeout = '10s';

create table app.sign_in_fails (key text not null, at timestamptz not null default clock_timestamp());
create index sign_in_fails_key on app.sign_in_fails (key, at);
alter table app.sign_in_fails enable row level security;
alter table app.sign_in_fails force row level security;

create function app.sign_in_blocked(p_key text) returns boolean
language sql security definer set search_path = ''
as $$
  select count(*) >= 10 from app.sign_in_fails where key = p_key and at > now() - interval '15 minutes'
$$;

create function app.sign_in_failed(p_key text) returns void
language sql security definer set search_path = ''
as $$
  delete from app.sign_in_fails where at <= now() - interval '15 minutes';
  insert into app.sign_in_fails (key) values (p_key);
$$;

revoke execute on function app.sign_in_blocked(text), app.sign_in_failed(text) from public;
grant execute on function app.sign_in_blocked(text), app.sign_in_failed(text) to app_worker;
