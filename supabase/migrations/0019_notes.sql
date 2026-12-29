-- Ghi chú: thư mục và ghi chú của riêng mỗi người. Chỉ thêm, không đổi bảng nào đang có.

set local lock_timeout = '10s';

create table app.note_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create index note_folders_user on app.note_folders (user_id) where deleted_at is null;

-- `title`, `preview` và `search_text` do server tính từ `body`, để danh sách và việc tìm không phải đọc cả ghi chú.
create table app.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  folder_id uuid,
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  title text not null check (char_length(title) <= 200),
  preview text not null check (char_length(preview) <= 200),
  search_text text not null,
  pinned boolean not null default false,
  edited_at timestamptz not null default now(), -- lần sửa nội dung gần nhất; ghim hay chuyển thư mục không đổi nó
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (folder_id, user_id) references app.note_folders (id, user_id)
);
create index notes_user on app.notes (user_id, pinned desc, edited_at desc, id desc);
create index notes_folder on app.notes (folder_id) where folder_id is not null;
create index notes_deleted on app.notes (deleted_at) where deleted_at is not null;

-- RLS và quyền: không có DELETE, không đổi được id, chủ hay created_at -----------------

do $$
declare
  t text;
begin
  foreach t in array array['note_folders', 'notes'] loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy %I on app.%I for select to app_runtime
      using (user_id = (select app.actor_id()))', t || '_read', t);
    execute format('create policy %I on app.%I for insert to app_runtime
      with check (user_id = (select app.actor_id()))', t || '_insert', t);
    execute format('create policy %I on app.%I for update to app_runtime
      using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()))', t || '_update', t);
  end loop;
end $$;

grant select, insert on app.note_folders, app.notes to app_runtime;
grant update (name, version, updated_at, deleted_at) on app.note_folders to app_runtime;
grant update (folder_id, body, title, preview, search_text, pinned, edited_at, version, updated_at, deleted_at) on app.notes to app_runtime;

-- Dọn "Đã xóa gần đây" sau 30 ngày --------------------------------------------------

-- app_jobs chỉ thấy mã và ngày xóa của ghi chú đã quá hạn, không đọc được nội dung.
create policy notes_expired_read on app.notes for select to app_jobs using (deleted_at < now() - interval '30 days');
create policy notes_expired_delete on app.notes for delete to app_jobs using (deleted_at < now() - interval '30 days');
grant select (id, deleted_at), delete on app.notes to app_jobs;

-- Trả số dòng đã xóa. Đủ p_limit dòng thì có thể còn nữa.
create function app.purge_notes(p_limit int) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  delete from app.notes n
  using (
    select id from app.notes where deleted_at < now() - interval '30 days' order by deleted_at limit least(p_limit, 1000)
  ) old
  where n.id = old.id and n.deleted_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

revoke execute on function app.purge_notes(int) from public;
grant execute on function app.purge_notes(int) to app_worker;
grant create on schema app to app_jobs;
alter function app.purge_notes(int) owner to app_jobs;
revoke create on schema app from app_jobs;
