-- Đợt 8B: ảnh và biểu tượng Hub, nhãn, bình luận, link, việc nhỏ, mốc; cùng ba chỗ sửa cho 0010.
-- Theo khuôn của 0010: app_runtime chỉ đọc, mọi lệnh ghi khóa Hub trước, ghi nhật ký, rồi gọi hub_changed một lần sau cùng.
-- Bình luận, link và việc nhỏ không tăng `version` của task: người khác bình luận không được làm hỏng lần sửa đang gõ dở.
-- Nhật ký không chứa nội dung bình luận, địa chỉ link hay byte của ảnh.

-- Bảng ------------------------------------------------------------------------

-- Ảnh được ưu tiên khi hiện, rồi tới biểu tượng, rồi chữ cái đầu của tên.
alter table app.hubs add column icon text check (icon in (
  'circuit', 'cpu', 'code', 'brain', 'atom', 'flask', 'calculator', 'book',
  'graduation', 'presentation', 'rocket', 'trophy', 'globe', 'palette', 'music', 'users'
));

-- Bảng riêng, để không câu nào đọc hubs lại kéo theo ảnh.
create table app.hub_avatars (
  hub_id uuid primary key references app.hubs (id) on delete cascade,
  image bytea not null check (octet_length(image) between 1 and 204800), -- WebP 256 × 256 do server nén lại
  etag text not null check (etag ~ '^[0-9a-f]{32}$'),
  updated_at timestamptz not null default now()
);

create table app.hub_labels (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  -- Cùng 12 khóa màu với app.hubs.
  color text not null check (color in (
    'dashboard', 'courses', 'tasks', 'calendar', 'focus', 'hub',
    'analytics', 'documents', 'ai', 'grades', 'goals', 'exams'
  )),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, hub_id)
);
create unique index hub_labels_name on app.hub_labels (hub_id, lower(name));

create table app.hub_task_labels (
  task_id uuid not null,
  label_id uuid not null,
  hub_id uuid not null,
  primary key (task_id, label_id),
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade,
  foreign key (label_id, hub_id) references app.hub_labels (id, hub_id) on delete cascade
);
create index hub_task_labels_hub on app.hub_task_labels (hub_id);
create index hub_task_labels_label on app.hub_task_labels (label_id);

-- Xóa bình luận là xóa hẳn chữ; dòng còn lại để không ai xóa rồi viết lại mà mất dấu.
create table app.hub_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  hub_id uuid not null,
  author_id uuid references app.profiles (id) on delete set null,
  body text check (body = btrim(body) and char_length(body) between 1 and 2000),
  version bigint not null default 1,
  created_at timestamptz not null default clock_timestamp(), -- như nhật ký: lệnh chờ khóa không được mang giờ cũ
  edited_at timestamptz,
  deleted_at timestamptz,
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade,
  constraint hub_comments_erased check ((deleted_at is null) = (body is not null))
);
create index hub_comments_task on app.hub_comments (task_id, created_at);
create index hub_comments_hub on app.hub_comments (hub_id);

create table app.hub_task_links (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  hub_id uuid not null,
  url text not null check (url ~ '^https?://[^[:space:]]+$' and char_length(url) <= 2000),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade
);
create index hub_task_links_task on app.hub_task_links (task_id);
create index hub_task_links_hub on app.hub_task_links (hub_id);

create table app.hub_checklist (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  hub_id uuid not null,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  done boolean not null default false,
  rank int not null check (rank > 0), -- 1, 2, 3… liền nhau trong một task
  created_at timestamptz not null default now(),
  foreign key (task_id, hub_id) references app.hub_tasks (id, hub_id) on delete cascade
);
create index hub_checklist_task on app.hub_checklist (task_id);
create index hub_checklist_hub on app.hub_checklist (hub_id);

create table app.milestones (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  due_on date not null check (due_on >= '2000-01-01' and due_on < '2100-01-01'),
  done_at timestamptz,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index milestones_hub on app.milestones (hub_id, due_on);

-- Lịch sử của một task.
create index activity_logs_resource on app.activity_logs (resource_id, id desc);

-- Quyền ------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['hub_avatars', 'hub_labels', 'hub_task_labels', 'hub_comments', 'hub_task_links', 'hub_checklist', 'milestones']
  loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy %I on app.%I for select to app_runtime
      using (hub_id = any ((select array(select app.my_hubs()))::uuid[]) %s)', t || '_read', t,
      case t when 'hub_comments' then 'and deleted_at is null' else '' end);
    execute format('create policy %I on app.%I to app_hub using (true) with check (true)', t || '_hub', t);
    execute format('grant select on app.%I to app_runtime, app_hub', t);
  end loop;
end
$$;

grant update (icon) on app.hubs to app_runtime; -- trigger hub_edited ghi nhật ký, như tên và màu
grant insert (icon) on app.hubs to app_hub;
grant insert (hub_id, image, etag), update (image, etag, updated_at), delete on app.hub_avatars to app_hub;
grant insert (hub_id, name, color), update (name, color, version, updated_at), delete on app.hub_labels to app_hub;
grant insert (task_id, label_id, hub_id), delete on app.hub_task_labels to app_hub;
grant insert (task_id, hub_id, author_id, body), update (body, version, edited_at, deleted_at) on app.hub_comments to app_hub;
grant insert (task_id, hub_id, url, title), delete on app.hub_task_links to app_hub;
grant insert (task_id, hub_id, title, rank), update (title, done, rank), delete on app.hub_checklist to app_hub;
grant insert (hub_id, title, due_on), update (title, due_on, done_at, version, updated_at), delete on app.milestones to app_hub;

-- Sửa hàm cũ --------------------------------------------------------------------

-- Khác 0008: có thêm `icon`.
create or replace function app.hub_edited() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_diff jsonb := app.changes(
    jsonb_build_object('name', old.name, 'description', old.description, 'color', old.color, 'icon', old.icon),
    jsonb_build_object('name', new.name, 'description', new.description, 'color', new.color, 'icon', new.icon));
begin
  -- Policy chỉ xem quyền lúc bắt đầu câu UPDATE; trong lúc câu đó chờ khóa, người gọi có thể vừa bị xóa.
  if not app.is_active_member(new.id) then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  if v_diff is not null then
    perform app.hub_log(new.id, 'hub_edited', 'hub', new.id, v_diff);
  end if;
  perform app.hub_changed(new.id);
  return null;
end
$$;

-- Khác 0010: người cuối cùng rời thì giữ nguyên việc của họ, vì chỉ họ khôi phục được Hub; và nhật ký nói những task nào vừa
-- mất người làm (tối đa 20 tên, `count` là tổng số). Task trong thùng rác cũng được gỡ nhưng không nêu tên.
create or replace function app.member_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_titles text[];
begin
  if not exists (select 1 from app.hub_members where hub_id = new.hub_id and status = 'active') then
    return null;
  end if;
  with gone as (
    update app.hub_assignments set is_primary = false, withdrawn_at = case when not done then now() end
    where hub_id = new.hub_id and user_id = new.user_id and withdrawn_at is null and (is_primary or not done)
    returning task_id, done
  ), touched as (
    update app.hub_tasks t
    set needs_reassignment = t.needs_reassignment or not gone.done, version = version + 1, updated_at = now()
    from gone where t.id = gone.task_id
    returning t.title, t.rank, t.deleted_at is null and not gone.done as lost
  )
  select array_agg(title order by rank) into v_titles from touched where lost;
  if v_titles is not null then
    perform app.hub_log(new.hub_id, 'tasks_unassigned', 'member', new.user_id,
      jsonb_build_object('tasks', v_titles[1:20], 'count', cardinality(v_titles)));
  end if;
  return null;
end
$$;

-- Khác 0010: Sprint đã xong không tính vào giới hạn, để nhóm làm lâu năm không bị chặn.
create or replace function app.create_sprint(p_hub uuid, p_name text, p_goal text, p_start date, p_end date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.hub_lock(p_hub);
  if (select count(*) from app.sprints where hub_id = p_hub and state <> 'completed') >= 100 then
    raise exception 'HUB_TASK_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.sprints (hub_id, name, goal, start_on, end_on) values (p_hub, p_name, p_goal, p_start, p_end)
  returning id into v_id;
  perform app.hub_log(p_hub, 'sprint_created', 'sprint', v_id, jsonb_build_object('label', p_name));
  perform app.hub_changed(p_hub);
  return v_id;
end
$$;

-- Hub: biểu tượng và ảnh ------------------------------------------------------------

create function app.create_hub(p_name text, p_description text, p_color text, p_icon text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_hub uuid;
begin
  perform app.hub_quota();
  insert into app.hubs (name, description, color, icon, created_by)
  values (p_name, p_description, p_color, p_icon, v_actor) returning id into v_hub;
  insert into app.hub_members (hub_id, user_id) values (v_hub, v_actor);
  perform app.hub_log(v_hub, 'hub_created', 'hub', v_hub);
  perform app.hub_changed(v_hub);
  return v_hub;
end
$$;
-- Bản ba tham số còn cho server đang chạy mã cũ trong lúc triển khai.
create or replace function app.create_hub(p_name text, p_description text, p_color text) returns uuid
language sql security definer set search_path = ''
as $$
  select app.create_hub(p_name, p_description, p_color, null)
$$;

-- p_image NULL là gỡ ảnh. Phiên bản là của Hub, nên ảnh và tên không ghi đè lẫn nhau mà không ai biết.
create function app.set_hub_avatar(p_hub uuid, p_version bigint, p_image bytea) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_etag text := left(encode(sha256(p_image), 'hex'), 32);
begin
  perform app.hub_lock(p_hub);
  if (select version from app.hubs where id = p_hub) is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  elsif (select etag from app.hub_avatars where hub_id = p_hub) is not distinct from v_etag then
    return;
  end if;
  if p_image is null then
    delete from app.hub_avatars where hub_id = p_hub;
  else
    insert into app.hub_avatars (hub_id, image, etag) values (p_hub, p_image, v_etag)
    on conflict (hub_id) do update set image = excluded.image, etag = excluded.etag, updated_at = now();
  end if;
  update app.hubs set version = version + 1, updated_at = now() where id = p_hub;
  perform app.hub_log(p_hub, case when p_image is null then 'avatar_removed' else 'avatar_changed' end, 'hub', p_hub);
  perform app.hub_changed(p_hub);
end
$$;

-- Nhãn ------------------------------------------------------------------------------

-- Khóa Hub rồi đọc nhãn, và kiểm tra phiên bản.
create function app.hub_label_lock(p_label uuid, p_version bigint) returns app.hub_labels
language plpgsql security definer set search_path = ''
as $$
declare
  v_label app.hub_labels;
begin
  perform app.hub_lock((select hub_id from app.hub_labels where id = p_label));
  select * into v_label from app.hub_labels where id = p_label;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_label.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  end if;
  return v_label;
end
$$;

-- p_label: nhãn đang sửa, để nó không trùng với chính nó.
create function app.free_label_name(p_hub uuid, p_label uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from app.hub_labels where hub_id = p_hub and lower(name) = lower(p_name) and id is distinct from p_label) then
    raise exception using errcode = 'APP02', message = 'name', detail = 'Nhóm đã có nhãn tên này.';
  end if;
end
$$;

create function app.create_hub_label(p_hub uuid, p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.hub_lock(p_hub);
  if (select count(*) from app.hub_labels where hub_id = p_hub) >= 50 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  perform app.free_label_name(p_hub, null, p_name);
  insert into app.hub_labels (hub_id, name, color) values (p_hub, p_name, p_color) returning id into v_id;
  perform app.hub_log(p_hub, 'label_created', 'label', v_id, jsonb_build_object('label', p_name));
  perform app.hub_changed(p_hub);
  return v_id;
end
$$;

create function app.edit_hub_label(p_label uuid, p_version bigint, p_patch jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old app.hub_labels := app.hub_label_lock(p_label, p_version);
  v_new app.hub_labels := jsonb_populate_record(v_old, p_patch);
  v_diff jsonb := app.changes(
    jsonb_build_object('name', v_old.name, 'color', v_old.color), jsonb_build_object('name', v_new.name, 'color', v_new.color));
begin
  if v_diff is null then
    return;
  end if;
  perform app.free_label_name(v_old.hub_id, p_label, v_new.name);
  update app.hub_labels set name = v_new.name, color = v_new.color, version = version + 1, updated_at = now() where id = p_label;
  perform app.hub_log(v_old.hub_id, 'label_edited', 'label', p_label, jsonb_build_object('label', v_new.name) || v_diff);
  perform app.hub_changed(v_old.hub_id);
end
$$;

-- Nhãn biến khỏi mọi task theo khóa ngoại. Phiên bản của các task đó không đổi: lần gắn nhãn cũ sẽ bị báo là nhãn không còn.
create function app.delete_hub_label(p_label uuid, p_version bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_label app.hub_labels := app.hub_label_lock(p_label, p_version);
begin
  delete from app.hub_labels where id = p_label;
  perform app.hub_log(v_label.hub_id, 'label_deleted', 'label', p_label, jsonb_build_object('label', v_label.name));
  perform app.hub_changed(v_label.hub_id);
end
$$;

-- p_labels là cả danh sách nhãn của task.
create function app.set_hub_task_labels(p_task uuid, p_version bigint, p_labels uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock(p_task);
  v_now uuid[] := array(select label_id from app.hub_task_labels where task_id = p_task);
  v_diff jsonb;
begin
  if v_task.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  elsif not p_labels <@ array(select id from app.hub_labels where hub_id = v_task.hub_id) then
    raise exception using errcode = 'APP02', message = 'labelIds', detail = 'Có nhãn không còn. Hãy chọn lại.';
  elsif p_labels <@ v_now and v_now <@ p_labels then
    return;
  end if;
  select jsonb_strip_nulls(jsonb_build_object(
    'added', jsonb_agg(name order by name) filter (where id <> all (v_now)),
    'removed', jsonb_agg(name order by name) filter (where id <> all (p_labels))))
  into v_diff from app.hub_labels where id = any (p_labels || v_now);
  delete from app.hub_task_labels where task_id = p_task and label_id <> all (p_labels);
  insert into app.hub_task_labels (task_id, label_id, hub_id) select p_task, l, v_task.hub_id from unnest(p_labels) l
  on conflict do nothing;
  update app.hub_tasks set version = version + 1, updated_at = now() where id = p_task;
  perform app.hub_log(v_task.hub_id, 'task_labeled', 'task', p_task, jsonb_build_object('label', v_task.title) || v_diff);
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Bình luận ---------------------------------------------------------------------------

create function app.add_hub_comment(p_task uuid, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_task app.hub_tasks := app.hub_task_lock(p_task);
  v_id uuid;
begin
  if (select count(*) from app.hub_comments where task_id = p_task and deleted_at is null) >= 500 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.hub_comments (task_id, hub_id, author_id, body) values (p_task, v_task.hub_id, v_actor, p_body)
  returning id into v_id;
  perform app.hub_log(v_task.hub_id, 'comment_added', 'task', p_task, jsonb_build_object('label', v_task.title));
  -- Người đang được giao, và người đã bình luận mà bình luận còn đó. Chỉ những ai còn trong Hub, trừ người vừa viết.
  perform app.hub_notify(v_task.hub_id, array(
      select m.user_id from app.hub_members m where m.hub_id = v_task.hub_id and m.status = 'active' and m.user_id <> v_actor and (
        exists (select 1 from app.hub_assignments a where a.task_id = p_task and a.user_id = m.user_id and a.withdrawn_at is null)
        or exists (select 1 from app.hub_comments c where c.task_id = p_task and c.author_id = m.user_id and c.deleted_at is null))),
    'task_commented', jsonb_build_object('taskId', p_task, 'title', v_task.title,
      'personName', (select display_name from app.profiles where id = v_actor)), 'task_commented:' || v_id);
  perform app.hub_changed(v_task.hub_id);
  return v_id;
end
$$;

-- p_body NULL là xóa. Chỉ người viết.
create function app.edit_hub_comment(p_comment uuid, p_version bigint, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock((select task_id from app.hub_comments where id = p_comment));
  v_old app.hub_comments;
begin
  select * into v_old from app.hub_comments where id = p_comment and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_old.author_id is distinct from app.actor_id() then
    raise exception 'NOT_AUTHOR' using errcode = 'APP01';
  elsif v_old.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  elsif v_old.body = p_body then
    return;
  end if;
  update app.hub_comments
  set body = p_body, version = version + 1, edited_at = case when p_body is null then edited_at else now() end,
      deleted_at = case when p_body is null then now() end
  where id = p_comment;
  perform app.hub_log(v_task.hub_id, case when p_body is null then 'comment_deleted' else 'comment_edited' end, 'task', v_task.id,
    jsonb_build_object('label', v_task.title));
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Link ----------------------------------------------------------------------------------

create function app.add_hub_link(p_task uuid, p_url text, p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock(p_task);
  v_id uuid;
begin
  if (select count(*) from app.hub_task_links where task_id = p_task) >= 20 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.hub_task_links (task_id, hub_id, url, title) values (p_task, v_task.hub_id, p_url, p_title) returning id into v_id;
  perform app.hub_log(v_task.hub_id, 'link_added', 'task', p_task, jsonb_build_object('label', v_task.title, 'item', p_title));
  perform app.hub_changed(v_task.hub_id);
  return v_id;
end
$$;

create function app.remove_hub_link(p_link uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock((select task_id from app.hub_task_links where id = p_link));
  v_title text;
begin
  delete from app.hub_task_links where id = p_link returning title into v_title;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  perform app.hub_log(v_task.hub_id, 'link_removed', 'task', v_task.id, jsonb_build_object('label', v_task.title, 'item', v_title));
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Việc nhỏ ---------------------------------------------------------------------------------

create function app.add_hub_checklist_item(p_task uuid, p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock(p_task);
  v_count int := (select count(*) from app.hub_checklist where task_id = p_task);
  v_id uuid;
begin
  if v_count >= 50 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.hub_checklist (task_id, hub_id, title, rank) values (p_task, v_task.hub_id, p_title, v_count + 1) returning id into v_id;
  perform app.hub_log(v_task.hub_id, 'item_added', 'task', p_task, jsonb_build_object('label', v_task.title, 'item', p_title));
  perform app.hub_changed(v_task.hub_id);
  return v_id;
end
$$;

-- p_title, p_done NULL: giữ nguyên. p_place: có đổi chỗ không; khi đó đứng ngay trước p_before, hoặc cuối cùng khi p_before NULL
-- hay không còn. Không cần phiên bản: lệnh nói rõ giá trị muốn có. Đổi thứ tự không ghi nhật ký, như task.
create function app.edit_hub_checklist_item(p_item uuid, p_title text, p_done boolean, p_place boolean, p_before uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock((select task_id from app.hub_checklist where id = p_item));
  v_old app.hub_checklist;
  v_diff jsonb;
begin
  select * into v_old from app.hub_checklist where id = p_item;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  v_diff := app.changes(
    jsonb_build_object('title', v_old.title, 'done', v_old.done),
    jsonb_build_object('title', coalesce(p_title, v_old.title), 'done', coalesce(p_done, v_old.done)));
  if v_diff is not null then
    update app.hub_checklist set title = coalesce(p_title, title), done = coalesce(p_done, done) where id = p_item;
    perform app.hub_log(v_task.hub_id, 'item_edited', 'task', v_task.id,
      jsonb_build_object('label', v_task.title, 'item', coalesce(p_title, v_old.title)) || v_diff);
  end if;
  if p_place and p_before is distinct from p_item then
    update app.hub_checklist c set rank = n.place
    from (select id, row_number() over (order by case when id <> p_item then rank
          else coalesce((select rank from app.hub_checklist where id = p_before and task_id = v_task.id), 1000) - 0.5 end) as place
        from app.hub_checklist where task_id = v_task.id) n
    where c.id = n.id and c.rank <> n.place;
    p_place := found;
  else
    p_place := false;
  end if;
  if v_diff is not null or p_place then
    perform app.hub_changed(v_task.hub_id);
  end if;
end
$$;

create function app.remove_hub_checklist_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task app.hub_tasks := app.hub_task_lock((select task_id from app.hub_checklist where id = p_item));
  v_old app.hub_checklist;
begin
  delete from app.hub_checklist where id = p_item returning * into v_old;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  update app.hub_checklist set rank = rank - 1 where task_id = v_task.id and rank > v_old.rank;
  perform app.hub_log(v_task.hub_id, 'item_removed', 'task', v_task.id, jsonb_build_object('label', v_task.title, 'item', v_old.title));
  perform app.hub_changed(v_task.hub_id);
end
$$;

-- Mốc ----------------------------------------------------------------------------------------

create function app.milestone_lock(p_milestone uuid, p_version bigint) returns app.milestones
language plpgsql security definer set search_path = ''
as $$
declare
  v_milestone app.milestones;
begin
  perform app.hub_lock((select hub_id from app.milestones where id = p_milestone));
  select * into v_milestone from app.milestones where id = p_milestone;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_milestone.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'APP01';
  end if;
  return v_milestone;
end
$$;

create function app.create_milestone(p_hub uuid, p_title text, p_due date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.hub_lock(p_hub);
  if (select count(*) from app.milestones where hub_id = p_hub) >= 100 then
    raise exception 'LIST_LIMIT' using errcode = 'APP01';
  end if;
  insert into app.milestones (hub_id, title, due_on) values (p_hub, p_title, p_due) returning id into v_id;
  perform app.hub_log(p_hub, 'milestone_created', 'milestone', v_id, jsonb_build_object('label', p_title));
  perform app.hub_changed(p_hub);
  return v_id;
end
$$;

-- p_done NULL: giữ nguyên.
create function app.edit_milestone(p_milestone uuid, p_version bigint, p_patch jsonb, p_done boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old app.milestones := app.milestone_lock(p_milestone, p_version);
  v_new app.milestones := jsonb_populate_record(v_old, p_patch);
  v_done boolean := coalesce(p_done, v_old.done_at is not null);
  v_diff jsonb := app.changes(
    jsonb_build_object('title', v_old.title, 'dueOn', v_old.due_on, 'done', v_old.done_at is not null),
    jsonb_build_object('title', v_new.title, 'dueOn', v_new.due_on, 'done', v_done));
begin
  if v_diff is null then
    return;
  end if;
  update app.milestones
  set title = v_new.title, due_on = v_new.due_on, done_at = case when v_done then coalesce(done_at, now()) end,
      version = version + 1, updated_at = now()
  where id = p_milestone;
  perform app.hub_log(v_old.hub_id, 'milestone_edited', 'milestone', p_milestone, jsonb_build_object('label', v_new.title) || v_diff);
  perform app.hub_changed(v_old.hub_id);
end
$$;

create function app.delete_milestone(p_milestone uuid, p_version bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_milestone app.milestones := app.milestone_lock(p_milestone, p_version);
begin
  delete from app.milestones where id = p_milestone;
  perform app.hub_log(v_milestone.hub_id, 'milestone_deleted', 'milestone', p_milestone, jsonb_build_object('label', v_milestone.title));
  perform app.hub_changed(v_milestone.hub_id);
end
$$;

-- Quyền gọi, rồi chuyển chủ, như 0010. Các hàm được thay giữ nguyên chủ và quyền cũ. ----------------
do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.open from (values
      ('app.create_hub(text, text, text, text)', true),
      ('app.set_hub_avatar(uuid, bigint, bytea)', true),
      ('app.create_hub_label(uuid, text, text)', true),
      ('app.edit_hub_label(uuid, bigint, jsonb)', true),
      ('app.delete_hub_label(uuid, bigint)', true),
      ('app.set_hub_task_labels(uuid, bigint, uuid[])', true),
      ('app.add_hub_comment(uuid, text)', true),
      ('app.edit_hub_comment(uuid, bigint, text)', true),
      ('app.add_hub_link(uuid, text, text)', true),
      ('app.remove_hub_link(uuid)', true),
      ('app.add_hub_checklist_item(uuid, text)', true),
      ('app.edit_hub_checklist_item(uuid, text, boolean, boolean, uuid)', true),
      ('app.remove_hub_checklist_item(uuid)', true),
      ('app.create_milestone(uuid, text, date)', true),
      ('app.edit_milestone(uuid, bigint, jsonb, boolean)', true),
      ('app.delete_milestone(uuid, bigint)', true),
      ('app.hub_label_lock(uuid, bigint)', false),
      ('app.free_label_name(uuid, uuid, text)', false),
      ('app.milestone_lock(uuid, bigint)', false)
    ) x (name, open)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.open then execute format('grant execute on function %s to app_runtime', f.fn); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;
