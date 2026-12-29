-- File của Hub chuyển sang kho file (Supabase Storage): database gói miễn phí chỉ 500 MB, và Vercel không nhận thân yêu cầu lớn.
-- Trình duyệt gửi file thẳng tới kho bằng địa chỉ có chữ ký. Trước đó server ghi một "phiếu gửi"; gửi xong thì phiếu thành file.
-- Phiếu không bao giờ thành file, và file đã xóa, nằm lại trong `hub_uploads` để tác vụ nền xóa khỏi kho.
-- File cũ còn `body` trong database vẫn tải được như trước.

set local lock_timeout = '10s';

insert into storage.buckets (id, name, public, file_size_limit) values ('hub-files', 'hub-files', false, 26214400)
on conflict (id) do nothing;

alter table app.hub_files alter column size drop expression;
alter table app.hub_files alter column size set not null;
alter table app.hub_files add constraint hub_files_size check (size between 1 and 26214400);
alter table app.hub_files alter column body drop not null;
alter table app.hub_files add column object uuid unique;
alter table app.hub_files add constraint hub_files_content check ((body is null) <> (object is null));
grant select (object), insert (object, size) on app.hub_files to app_hub;

-- Không có khóa ngoại: dòng phải còn lại sau khi Hub đã mất, để kho còn biết xóa gì. `hub_id` rỗng là file chỉ chờ xóa.
create table app.hub_uploads (
  object uuid primary key default gen_random_uuid(),
  user_id uuid,
  hub_id uuid,
  task_id uuid,
  name text,
  size int not null default 0,
  delete_at timestamptz not null
);
create index hub_uploads_due on app.hub_uploads (delete_at);
alter table app.hub_uploads enable row level security;
alter table app.hub_uploads force row level security;
create policy hub_uploads_hub on app.hub_uploads to app_hub using (true) with check (true);
grant select, insert, update, delete on app.hub_uploads to app_hub;

create function app.hub_file_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into app.hub_uploads (object, delete_at) values (old.object, now())
  on conflict (object) do update set hub_id = null, size = 0, delete_at = now();
  return old;
end
$$;

-- Còn chỗ cho thêm `p_size` byte không: của Hub (500 MB) và của cả app (950 MB, kho miễn phí có 1 GB). Phiếu chưa hết hạn
-- được tính như đã gửi.
create function app.hub_space_check(p_hub uuid, p_size int, p_object uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_count bigint;
  v_hub bigint;
  v_all bigint;
begin
  select count(*) filter (where hub_id = p_hub), coalesce(sum(size) filter (where hub_id = p_hub), 0), coalesce(sum(size), 0)
    into v_count, v_hub, v_all
  from (
    select hub_id, size from app.hub_files
    union all
    select hub_id, size from app.hub_uploads where delete_at > now() and object is distinct from p_object
  ) f;
  if v_count >= 500 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  elsif v_hub + p_size > 524288000 then
    raise exception 'HUB_STORAGE_FULL' using errcode = 'APP01';
  elsif v_all + p_size > 996147200 then
    raise exception 'APP_STORAGE_FULL' using errcode = 'APP01';
  end if;
end
$$;

-- Có `p_task` thì Hub là Hub của task đó.
create function app.start_hub_upload(p_hub uuid, p_task uuid, p_name text, p_size int) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_hub uuid := case when p_task is null then p_hub else (select hub_id from app.hub_tasks where id = p_task) end;
  v_object uuid;
begin
  perform app.hub_doc_lock(v_hub, p_task);
  perform app.hub_space_check(v_hub, p_size, null);
  insert into app.hub_uploads (user_id, hub_id, task_id, name, size, delete_at)
  values (app.actor_id(), v_hub, p_task, p_name, p_size, now() + interval '2 hours')
  returning object into v_object;
  return v_object;
end
$$;

-- Phiếu của chính người hỏi, để server so với thứ đã nằm trong kho.
create function app.hub_upload(p_object uuid) returns table (name text, size int)
language sql stable security definer set search_path = ''
as $$
  select u.name, u.size from app.hub_uploads u
  where u.object = p_object and u.user_id = app.actor_id() and u.hub_id is not null and u.delete_at > now()
$$;

create function app.finish_hub_upload(p_object uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_upload app.hub_uploads;
  v_label text;
  v_id uuid;
begin
  select * into v_upload from app.hub_uploads
  where object = p_object and user_id = app.actor_id() and hub_id is not null and delete_at > now() for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  v_label := app.hub_doc_lock(v_upload.hub_id, v_upload.task_id);
  perform app.hub_space_check(v_upload.hub_id, v_upload.size, p_object);
  delete from app.hub_uploads where object = p_object;
  insert into app.hub_files (hub_id, task_id, name, object, size, uploaded_by)
  values (v_upload.hub_id, v_upload.task_id, v_upload.name, p_object, v_upload.size, app.actor_id())
  returning id into v_id;
  perform app.hub_doc_log(v_upload.hub_id, v_upload.task_id, 'file_added', v_label, v_upload.name);
  return v_id;
end
$$;

create function app.due_uploads(p_limit int) returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select object from app.hub_uploads where delete_at <= now() order by delete_at limit p_limit
$$;

create function app.forget_uploads(p_objects uuid[]) returns void
language sql security definer set search_path = ''
as $$
  delete from app.hub_uploads where object = any (p_objects) and delete_at <= now()
$$;

drop function app.add_hub_file(uuid, uuid, text, bytea);
revoke insert (body) on app.hub_files from app_hub;

do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.role from (values
      ('app.start_hub_upload(uuid, uuid, text, int)', 'app_runtime'),
      ('app.hub_upload(uuid)', 'app_runtime'),
      ('app.finish_hub_upload(uuid)', 'app_runtime'),
      ('app.due_uploads(int)', 'app_worker'),
      ('app.forget_uploads(uuid[])', 'app_worker'),
      ('app.hub_space_check(uuid, int, uuid)', null),
      ('app.hub_file_gone()', null)
    ) x (name, role)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.role is not null then execute format('grant execute on function %s to %I', f.fn, f.role); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;

create trigger hub_file_gone after delete on app.hub_files for each row when (old.object is not null) execute function app.hub_file_gone();
