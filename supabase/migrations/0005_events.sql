-- Sự kiện đơn và lịch lặp hằng tuần (spec đợt 1, mục 3.1).
-- Khóa ngoại ghép, xóa mềm và quyền theo cùng quy tắc với 0002_academic.sql.

-- Sự kiện đơn. Thuộc đúng một người hoặc một Hub, như app.tasks; đến khi có Hub thì chỉ có sự kiện cá nhân.
create table app.calendar_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references app.profiles (id) on delete cascade,
  hub_id uuid,
  subject_id uuid,
  kind text not null check (kind in ('class', 'exam', 'meeting', 'other')),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  start_at timestamptz not null check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz not null check (end_at < '2100-01-02 00:00:00+00'),
  locked boolean not null default false,
  location text check (char_length(location) between 1 and 200),
  notes text check (char_length(notes) between 1 and 5000),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint calendar_events_one_scope check (num_nonnulls(owner_id, hub_id) = 1),
  constraint calendar_events_no_hub_yet check (hub_id is null),
  constraint calendar_events_subject_is_personal check (subject_id is null or owner_id is not null),
  constraint calendar_events_length check (end_at > start_at and end_at <= start_at + interval '744 hours'), -- 31 ngày
  foreign key (subject_id, owner_id) references app.subjects (id, user_id)
);
create index calendar_events_owner_start on app.calendar_events (owner_id, start_at) where deleted_at is null;
create index calendar_events_subject on app.calendar_events (subject_id);

-- Quy tắc lặp. Các buổi KHÔNG được lưu: src/modules/calendar/series.ts tính ra khi đọc.
create table app.event_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.profiles (id) on delete cascade,
  subject_id uuid,
  kind text not null check (kind in ('class', 'other')),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  weekday int not null check (weekday between 0 and 6), -- 0 = Chủ nhật
  -- Giờ địa phương ở `timezone`, là múi giờ hồ sơ lúc tạo. app_runtime không có quyền sửa cột timezone.
  local_start time not null,
  local_end time not null check (local_end < '24:00'),
  timezone text not null check ((timestamptz '2000-01-01 00:00:00+00' at time zone timezone) is not null),
  start_date date not null check (start_date >= '2000-01-01'),
  end_date date not null check (end_date <= '2099-12-31'),
  interval_weeks int not null default 1 check (interval_weeks between 1 and 4), -- 2 là cách tuần, đếm từ buổi đầu
  location text check (char_length(location) between 1 and 200),
  notes text check (char_length(notes) between 1 and 5000),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  constraint event_series_length check (local_end > local_start and local_end - local_start <= interval '12 hours'),
  constraint event_series_span check (end_date >= start_date and end_date - start_date <= 366),
  -- Buổi đầu là ngày đúng thứ đầu tiên từ start_date trở đi. Không có buổi nào thì quy tắc là rỗng.
  constraint event_series_not_empty check (
    start_date + (weekday - extract(dow from start_date)::int + 7) % 7 <= end_date
  ),
  foreign key (subject_id, user_id) references app.subjects (id, user_id)
);
create index event_series_user on app.event_series (user_id, end_date) where deleted_at is null;
create index event_series_subject on app.event_series (subject_id);

-- Buổi bị hủy, bị dời, hoặc chỉ đổi địa điểm. occurrence_date là ngày mà quy tắc cho ra buổi đó, và không đổi khi dời.
create table app.event_series_exceptions (
  series_id uuid not null,
  occurrence_date date not null,
  user_id uuid not null references app.profiles (id) on delete cascade,
  action text not null check (action in ('cancelled', 'moved')),
  start_at timestamptz check (start_at >= '1999-12-31 00:00:00+00'),
  end_at timestamptz check (end_at < '2100-01-02 00:00:00+00'),
  location text check (char_length(location) <= 200), -- NULL: theo quy tắc. Chữ rỗng: buổi này không có địa điểm
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (series_id, occurrence_date),
  foreign key (series_id, user_id) references app.event_series (id, user_id) on delete cascade,
  constraint event_series_exceptions_times check (
    (action = 'moved') = (start_at is not null) and (action = 'moved') = (end_at is not null)
  ),
  constraint event_series_exceptions_cancelled check (action = 'moved' or location is null),
  -- 12 giờ, cộng phần dôi ra của đêm đổi giờ mùa. Câu đọc trong calendar/fixed.ts dựa vào giới hạn này.
  constraint event_series_exceptions_length check (end_at > start_at and end_at <= start_at + interval '14 hours')
);
-- Tìm buổi được dời VÀO một khoảng ngày mà không phải đọc mọi quy tắc.
create index event_series_exceptions_moved on app.event_series_exceptions (user_id, start_at)
  where action = 'moved' and deleted_at is null;

-- RLS -------------------------------------------------------------------------

alter table app.calendar_events enable row level security;
alter table app.calendar_events force row level security;
alter table app.event_series enable row level security;
alter table app.event_series force row level security;
alter table app.event_series_exceptions enable row level security;
alter table app.event_series_exceptions force row level security;

create policy calendar_events_read on app.calendar_events for select to app_runtime
  using (owner_id = (select app.actor_id()));
create policy calendar_events_insert on app.calendar_events for insert to app_runtime
  with check (owner_id = (select app.actor_id()));
create policy calendar_events_update on app.calendar_events for update to app_runtime
  using (owner_id = (select app.actor_id()))
  with check (owner_id = (select app.actor_id()));

create policy event_series_read on app.event_series for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy event_series_insert on app.event_series for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy event_series_update on app.event_series for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

create policy event_series_exceptions_read on app.event_series_exceptions for select to app_runtime
  using (user_id = (select app.actor_id()));
create policy event_series_exceptions_insert on app.event_series_exceptions for insert to app_runtime
  with check (user_id = (select app.actor_id()));
create policy event_series_exceptions_update on app.event_series_exceptions for update to app_runtime
  using (user_id = (select app.actor_id()))
  with check (user_id = (select app.actor_id()));

-- Quyền: không có DELETE, không đổi được id, chủ, Hub, múi giờ của quy tắc hay created_at ---------

grant select, insert on app.calendar_events, app.event_series, app.event_series_exceptions to app_runtime;
grant update (subject_id, kind, title, start_at, end_at, locked, location, notes, version, updated_at, deleted_at)
  on app.calendar_events to app_runtime;
grant update (subject_id, kind, title, weekday, local_start, local_end, start_date, end_date, interval_weeks, location,
  notes, version, updated_at, deleted_at) on app.event_series to app_runtime;
-- series_id sửa được: tách quy tắc thì ngoại lệ về sau chuyển sang quy tắc mới. Khóa ngoại ghép giữ đúng chủ.
grant update (series_id, action, start_at, end_at, location, updated_at, deleted_at)
  on app.event_series_exceptions to app_runtime;
