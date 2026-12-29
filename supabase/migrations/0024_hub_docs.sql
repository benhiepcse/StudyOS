-- Tài liệu của Hub: mô tả dài hơn, link chung và file. Theo khuôn của 0012: app_runtime chỉ đọc, mọi lệnh ghi khóa Hub trước, ghi
-- nhật ký, rồi gọi hub_changed một lần sau cùng. Nhật ký có tên file và tên link, không có địa chỉ hay nội dung.

set local lock_timeout = '10s';

alter table app.hubs drop constraint hubs_description_check;
alter table app.hubs add constraint hubs_description_check check (char_length(description) between 1 and 2000);

-- `task_id` rỗng là link chung của cả Hub.
alter table app.hub_task_links alter column task_id drop not null;

-- File nằm trong database, nên xóa task hay Hub là mất file theo, và bản sao lưu có đủ. Không câu nào đọc danh sách được chọn `body`.
create table app.hub_files (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  task_id uuid, -- rỗng là file chung của cả Hub
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200 and name !~ '[/\\[:cntrl:]]'),
  body bytea not null check (octet_length(body) between 1 and 26214400), -- 25 MB
  size int generated always as (octet_length(body)) stored,
  uploaded_by uuid references app.profiles (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade
);
-- Các loại file này đã nén sẵn: nén thêm chỉ tốn thời gian.
alter table app.hub_files alter column body set storage external;
create index hub_files_hub on app.hub_files (hub_id, created_at);
create index hub_files_task on app.hub_files (task_id);

alter table app.hub_files enable row level security;
alter table app.hub_files force row level security;
create policy hub_files_read on app.hub_files for select to app_runtime
  using (hub_id = any ((select array(select app.my_hubs()))::uuid[]));
create policy hub_files_hub on app.hub_files to app_hub using (true) with check (true);
grant select on app.hub_files to app_runtime;
grant select (id, hub_id, task_id, name, size) on app.hub_files to app_hub;
grant insert (hub_id, task_id, name, body, uploaded_by), delete on app.hub_files to app_hub;

-- Khóa Hub, rồi trả tên task mà link hay file nằm trong đó; rỗng khi nó là của cả Hub. Task trong thùng rác coi như không có.
create function app.hub_doc_lock(p_hub uuid, p_task uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
begin
  perform app.hub_lock(p_hub);
  if p_task is not null then
    select title into v_title from app.hub_tasks where id = p_task and hub_id = p_hub and deleted_at is null;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'APP01';
    end if;
  end if;
  return v_title;
end
$$;

create function app.hub_doc_log(p_hub uuid, p_task uuid, p_action text, p_label text, p_item text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.hub_log(p_hub, p_action, case when p_task is null then 'hub' else 'task' end, coalesce(p_task, p_hub),
    jsonb_strip_nulls(jsonb_build_object('label', p_label, 'item', p_item)));
  perform app.hub_changed(p_hub);
end
$$;

create function app.pin_hub_link(p_hub uuid, p_url text, p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.hub_doc_lock(p_hub, null);
  if (select count(*) from app.hub_task_links where hub_id = p_hub and task_id is null) >= 50 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.hub_task_links (hub_id, url, title) values (p_hub, p_url, p_title) returning id into v_id;
  perform app.hub_doc_log(p_hub, null, 'link_added', null, p_title);
  return v_id;
end
$$;

-- Khác 0012: link có thể là của cả Hub.
create or replace function app.remove_hub_link(p_link uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_link app.hub_task_links;
  v_label text;
begin
  select * into v_link from app.hub_task_links where id = p_link;
  v_label := app.hub_doc_lock(v_link.hub_id, v_link.task_id);
  delete from app.hub_task_links where id = p_link;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  perform app.hub_doc_log(v_link.hub_id, v_link.task_id, 'link_removed', v_label, v_link.title);
end
$$;

-- Có `p_task` thì Hub là Hub của task đó. File trong task đã vào thùng rác vẫn chiếm chỗ, vì task còn khôi phục được.
create function app.add_hub_file(p_hub uuid, p_task uuid, p_name text, p_body bytea) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_hub uuid := case when p_task is null then p_hub else (select hub_id from app.hub_tasks where id = p_task) end;
  v_label text := app.hub_doc_lock(v_hub, p_task);
  v_count int;
  v_used bigint;
  v_id uuid;
begin
  select count(*), coalesce(sum(size), 0) into v_count, v_used from app.hub_files where hub_id = v_hub;
  if v_count >= 500 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  elsif v_used + octet_length(p_body) > 524288000 then
    raise exception 'HUB_STORAGE_FULL' using errcode = 'APP01';
  end if;
  insert into app.hub_files (hub_id, task_id, name, body, uploaded_by) values (v_hub, p_task, p_name, p_body, app.actor_id())
  returning id into v_id;
  perform app.hub_doc_log(v_hub, p_task, 'file_added', v_label, p_name);
  return v_id;
end
$$;

create function app.remove_hub_file(p_file uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_hub uuid;
  v_task uuid;
  v_name text;
  v_label text;
begin
  select hub_id, task_id, name into v_hub, v_task, v_name from app.hub_files where id = p_file;
  v_label := app.hub_doc_lock(v_hub, v_task);
  delete from app.hub_files where id = p_file;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  perform app.hub_doc_log(v_hub, v_task, 'file_removed', v_label, v_name);
end
$$;

do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.open from (values
      ('app.pin_hub_link(uuid, text, text)', true),
      ('app.add_hub_file(uuid, uuid, text, bytea)', true),
      ('app.remove_hub_file(uuid)', true),
      ('app.hub_doc_lock(uuid, uuid)', false),
      ('app.hub_doc_log(uuid, uuid, text, text, text)', false)
    ) x (name, open)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.open then execute format('grant execute on function %s to app_runtime', f.fn); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;
