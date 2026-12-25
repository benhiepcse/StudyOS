-- Đợt 11: dọn khóa idempotency đã hết hạn. Câu trả lời lưu trong đó có thể chứa tên task của một nhóm mà người đó đã rời.
-- Chỉ thêm: một chỉ mục, và một hàm mà tác vụ nền gọi mỗi phút.

set local lock_timeout = '10s';

create index idempotency_keys_expires on app.idempotency_keys (expires_at);

-- app_jobs chỉ thấy mã và hạn của dòng đã hết hạn, không đọc được câu trả lời.
create policy idempotency_keys_expired_read on app.idempotency_keys for select to app_jobs using (expires_at < now());
create policy idempotency_keys_expired_delete on app.idempotency_keys for delete to app_jobs using (expires_at < now());
-- FOR UPDATE cần quyền UPDATE, mà vai trò này không nên có; DELETE thì tự khóa dòng.
grant select (user_id, op_id, expires_at), delete on app.idempotency_keys to app_jobs;

-- Trả số dòng đã xóa. Đủ p_limit dòng thì có thể còn nữa.
create function app.purge_idempotency_keys(p_limit int) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  delete from app.idempotency_keys k
  using (
    select user_id, op_id from app.idempotency_keys where expires_at < now() order by expires_at limit least(p_limit, 1000)
  ) old
  where k.user_id = old.user_id and k.op_id = old.op_id and k.expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

revoke execute on function app.purge_idempotency_keys(int) from public;
grant execute on function app.purge_idempotency_keys(int) to app_worker;
grant create on schema app to app_jobs;
alter function app.purge_idempotency_keys(int) owner to app_jobs;
revoke create on schema app from app_jobs;
