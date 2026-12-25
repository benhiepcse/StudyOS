-- Biểu quyết: xóa và nhận lại thành viên, xóa và khôi phục Hub. Luật ở PRD 6.1.
-- Chỉ app.settle_vote kiểm phiếu và quyết định kết quả. Mọi lệnh khóa Hub trước, nên trong một Hub các lệnh chạy lần lượt.
-- Quá closes_at là hết hạn, dù `state` còn là 'open': job close_vote chỉ ghi lại và báo tin. Trong lệnh ghi phải so với
-- clock_timestamp(), vì now() là lúc transaction bắt đầu, có thể trước khi chờ khóa rất lâu.

-- Bảng ------------------------------------------------------------------------

create table app.hub_votes (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references app.hubs (id) on delete cascade,
  action text not null check (action in ('remove_member', 'readmit_member', 'delete_hub', 'restore_hub')),
  target_user_id uuid references app.profiles (id) on delete cascade,
  opened_by uuid references app.profiles (id) on delete set null,
  state text not null default 'open' check (state in ('open', 'passed', 'rejected', 'expired', 'cancelled')),
  -- withdrawn: người mở rút; hub_deleted: Hub bị xóa; too_few_voters: còn dưới 2 cử tri để xóa một người;
  -- hub_full, target_hub_limit: đủ phiếu nhận lại nhưng Hub đã đủ người, hoặc người đó đã ở đủ số Hub.
  cancel_reason text check (cancel_reason in
    ('withdrawn', 'hub_deleted', 'too_few_voters', 'hub_full', 'target_hub_limit')),
  created_at timestamptz not null default clock_timestamp(),
  closes_at timestamptz not null,
  decided_at timestamptz, -- hết hạn thì bằng closes_at, dù job ghi muộn
  check ((target_user_id is not null) = (action in ('remove_member', 'readmit_member'))),
  check ((state = 'open') = (decided_at is null)),
  check ((state = 'cancelled') = (cancel_reason is not null))
);
create unique index hub_votes_one_open on app.hub_votes (hub_id, action, target_user_id) nulls not distinct
  where state = 'open';
create index hub_votes_hub on app.hub_votes (hub_id, created_at desc);

-- Danh sách cử tri chốt lúc mở: mỗi người một dòng, choice trống là chưa bỏ phiếu.
create table app.hub_vote_ballots (
  vote_id uuid not null references app.hub_votes (id) on delete cascade,
  user_id uuid not null references app.profiles (id) on delete cascade,
  choice text check (choice in ('yes', 'no')),
  voted_at timestamptz,
  voided_at timestamptz, -- cử tri đã rời hoặc bị xóa khỏi Hub; vào lại cũng không có phiếu nữa
  primary key (vote_id, user_id),
  check ((choice is null) = (voted_at is null))
);
create index hub_vote_ballots_user on app.hub_vote_ballots (user_id);

-- Quyền đọc -------------------------------------------------------------------

-- Ai thấy biểu quyết: thành viên; và khi Hub đã bị xóa bằng biểu quyết thì những người là thành viên lúc đó, nhưng chỉ
-- biểu quyết khôi phục.
create function app.sees_vote(p_hub uuid, p_action text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_active_member(p_hub) or (p_action = 'restore_hub' and exists (
    select 1 from app.deleted_hubs() d where d.id = p_hub and d.delete_reason = 'vote'
  ))
$$;

-- Khác 0008: người được bỏ phiếu khôi phục cũng thấy tên các cử tri khác. Hàm thuộc app_access nên phải mượn quyền để thay.
grant app_access to postgres with inherit true;
grant create on schema app to app_access;
create or replace function app.hub_people(p_hub uuid)
returns table (user_id uuid, name text, status text, joined_at timestamptz, left_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, p.display_name, m.status, m.joined_at, m.left_at
  from app.hub_members m join app.profiles p on p.id = m.user_id
  where m.hub_id = p_hub and app.sees_vote(p_hub, 'restore_hub')
$$;
revoke execute on function app.sees_vote(uuid, text) from public;
grant execute on function app.sees_vote(uuid, text) to app_runtime, app_hub;
alter function app.sees_vote(uuid, text) owner to app_access;
revoke create on schema app from app_access;
grant app_access to postgres with inherit false;

alter table app.hub_votes enable row level security;
alter table app.hub_votes force row level security;
alter table app.hub_vote_ballots enable row level security;
alter table app.hub_vote_ballots force row level security;

create policy hub_votes_read on app.hub_votes for select to app_runtime using (app.sees_vote(hub_id, action));
-- Câu con này cũng qua policy ở trên.
create policy hub_vote_ballots_read on app.hub_vote_ballots for select to app_runtime
  using (exists (select 1 from app.hub_votes v where v.id = vote_id));
grant select on app.hub_votes, app.hub_vote_ballots to app_runtime;

create policy hub_votes_hub on app.hub_votes to app_hub using (true) with check (true);
create policy hub_vote_ballots_hub on app.hub_vote_ballots to app_hub using (true) with check (true);
grant select on app.hub_votes, app.hub_vote_ballots to app_hub;
grant insert (hub_id, action, target_user_id, opened_by, closes_at) on app.hub_votes to app_hub;
grant update (state, cancel_reason, decided_at) on app.hub_votes to app_hub;
grant insert (vote_id, user_id, choice, voted_at) on app.hub_vote_ballots to app_hub;
grant update (choice, voted_at, voided_at) on app.hub_vote_ballots to app_hub;
grant delete on app.hubs to app_hub; -- chỉ purge_hub dùng

-- Những biểu quyết người gọi có thể mở, và lý do chưa mở được. Màn hình và open_vote cùng hỏi hàm này.
--   open: đang có biểu quyết đó; wait: chưa qua 24 giờ từ lần không thông qua, `until` là lúc mở lại được;
--   too_few_members: xóa người cần 3 thành viên, xóa Hub cần 2; hub_full: Hub đã đủ 50 người.
create function app.vote_options(p_hub uuid)
returns table (action text, target_user_id uuid, blocked text, until timestamptz)
language sql stable security definer set search_path = ''
as $$
  with size as (
    select count(*) as n, app.is_active_member(p_hub) as alive
    from app.hub_members m where m.hub_id = p_hub and m.status = 'active'
  ), options (action, target, blocked) as (
    -- Không tự đề nghị xóa mình: người mở được rút, nên họ sẽ giữ chỗ để không ai khác mở được.
    select 'remove_member', m.user_id, case when n < 3 then 'too_few_members' end
    from size, app.hub_members m
    where alive and m.hub_id = p_hub and m.status = 'active' and m.user_id <> app.actor_id()
    union all
    select 'readmit_member', m.user_id, case when n >= 50 then 'hub_full' end
    from size, app.hub_members m where alive and m.hub_id = p_hub and m.status = 'removed'
    union all
    select 'delete_hub', null, case when n < 2 then 'too_few_members' end from size where alive
    union all
    select 'restore_hub', null, null from size where not alive and app.sees_vote(p_hub, 'restore_hub')
  )
  select o.action, o.target,
    case when last.is_open then 'open' when last.ended is not null then 'wait' else o.blocked end,
    case when not last.is_open then last.ended + interval '24 hours' end
  from options o left join lateral (
    select v.state = 'open' and v.closes_at > now() as is_open, coalesce(v.decided_at, v.closes_at) as ended
    from app.hub_votes v
    where v.hub_id = p_hub and v.action = o.action and v.target_user_id is not distinct from o.target
      -- Rút thì chỉ người rút phải chờ, nếu không họ mở rồi rút mãi để xóa phiếu của người khác. Ai khác cũng mở lại được ngay.
      and (v.state in ('open', 'rejected', 'expired') or v.cancel_reason = 'withdrawn' and v.opened_by = app.actor_id())
      and coalesce(v.decided_at, v.closes_at) + interval '24 hours' > now()
    order by ended desc limit 1
  ) last on true
$$;

-- Hàm nội bộ --------------------------------------------------------------------

-- Khác 0008: chỉ bỏ qua người gọi khi báo cho cả Hub. Danh sách p_users được báo đủ, kể cả người gọi.
create or replace function app.hub_notify(p_hub uuid, p_users uuid[], p_kind text, p_data jsonb, p_dedup text) returns void
language sql security definer set search_path = ''
as $$
  insert into app.notifications (user_id, kind, hub_id, data, dedup_key)
  select u.id, p_kind, h.id, p_data || jsonb_build_object('hubName', h.name), p_dedup
  from app.hubs h, unnest(coalesce(p_users,
    array(select user_id from app.hub_members where hub_id = p_hub and status = 'active'))) u (id)
  where h.id = p_hub and (p_users is not null or u.id is distinct from app.actor_id())
  on conflict (user_id, dedup_key) do nothing
$$;

-- Khóa Hub rồi khóa biểu quyết, cho lệnh lên một biểu quyết phải còn đang mở.
create function app.vote_lock(p_vote uuid) returns app.hub_votes
language plpgsql security definer set search_path = ''
as $$
declare
  v_vote app.hub_votes;
begin
  -- Khóa cả Hub đã xóa. Không tìm thấy dòng nào nghĩa là Hub vừa bị xóa hẳn, và biểu quyết mất theo.
  perform 1 from app.hubs where id = (select hub_id from app.hub_votes where id = p_vote) for update;
  if found then
    select * into v_vote from app.hub_votes where id = p_vote for update;
  end if;
  if v_vote.id is null or not app.sees_vote(v_vote.hub_id, v_vote.action) then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  elsif v_vote.state <> 'open' or v_vote.closes_at <= clock_timestamp() then
    raise exception 'VOTE_CLOSED' using errcode = 'APP01';
  end if;
  return v_vote;
end
$$;

-- Ghi kết quả vào biểu quyết, nhật ký và báo tin; chưa thực hiện việc được biểu quyết.
-- p_told: người đã thấy kết quả này trong câu trả lời của lệnh, nên không cần báo.
create function app.end_vote(p_vote app.hub_votes, p_state text, p_reason text, p_told uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb := jsonb_strip_nulls(jsonb_build_object('action', p_vote.action, 'state', p_state, 'reason', p_reason));
begin
  update app.hub_votes
  set state = p_state, cancel_reason = p_reason,
      decided_at = case p_state when 'expired' then closes_at else clock_timestamp() end
  where id = p_vote.id;
  perform app.hub_log(p_vote.hub_id, 'vote_closed', 'vote', p_vote.id,
    v_result || jsonb_strip_nulls(jsonb_build_object('targetId', p_vote.target_user_id)));
  -- Người bị xóa hoặc được nhận lại có thông báo riêng, do settle_vote gửi.
  perform app.hub_notify(p_vote.hub_id,
    array(select user_id from app.hub_members
      where hub_id = p_vote.hub_id and status = 'active' and user_id is distinct from p_told
        and not (p_state = 'passed' and user_id is not distinct from p_vote.target_user_id)),
    case
      when p_state = 'passed' and p_vote.action = 'delete_hub' then 'hub_deleted'
      when p_state = 'passed' and p_vote.action = 'restore_hub' then 'hub_restored'
      else 'vote_closed' end,
    v_result || jsonb_strip_nulls(jsonb_build_object('voteId', p_vote.id,
      'personName', (select display_name from app.profiles where id = p_vote.target_user_id))),
    'vote_closed:' || p_vote.id);
end
$$;

-- Nơi duy nhất kiểm phiếu. Đủ điều kiện thì kết thúc biểu quyết và thực hiện luôn; chưa đủ, hoặc đã kết thúc, thì không
-- làm gì. Người gọi hàm này đang giữ khóa của Hub, và tự gọi hub_changed với danh sách người vừa mất quyền được trả về.
create function app.settle_vote(p_vote uuid, p_told uuid default null) returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_vote app.hub_votes;
  n int;
  yes int;
  no int;
  v_state text;
  v_reason text;
begin
  select * into v_vote from app.hub_votes where id = p_vote for update;
  if v_vote.state is distinct from 'open' then
    return '{}';
  end if;
  select count(*), count(*) filter (where choice = 'yes'), count(*) filter (where choice = 'no') into n, yes, no
  from app.hub_vote_ballots where vote_id = p_vote and voided_at is null;

  if v_vote.closes_at <= clock_timestamp() then
    v_state := 'expired';
  elsif v_vote.action = 'remove_member' and n < 2 then
    v_reason := 'too_few_voters';
  elsif v_vote.action = 'delete_hub' and n < 2
      and (select count(*) from app.hub_members where hub_id = v_vote.hub_id and status = 'active') > 1 then
    v_reason := 'too_few_voters'; -- Hub đã đông thêm từ lúc mở; một phiếu còn lại không được quyết thay mọi người.
  elsif yes * 2 > n then
    v_state := 'passed';
    if v_vote.action = 'readmit_member' then
      -- Giới hạn có thể đã đầy từ lúc mở. Số Hub của người đó được đếm không khóa: cùng lắm họ có 51 Hub.
      v_reason := case
        when (select count(*) from app.hub_members where hub_id = v_vote.hub_id and status = 'active') >= 50 then 'hub_full'
        when (select count(*) from app.hub_members m join app.hubs h on h.id = m.hub_id
              where m.user_id = v_vote.target_user_id and m.status = 'active' and h.deleted_at is null) >= 50
          then 'target_hub_limit' end;
    end if;
  elsif (n - no) * 2 <= n then
    v_state := 'rejected';
  else
    return '{}';
  end if;
  if v_reason is not null then v_state := 'cancelled'; end if;

  perform app.end_vote(v_vote, v_state, v_reason, p_told);
  if v_state <> 'passed' then
    return '{}';
  end if;

  if v_vote.action = 'remove_member' then
    -- Người đó tự rời trước cũng thành 'removed': rời rồi vào lại bằng mã không phải là cách né biểu quyết.
    update app.hub_members set status = 'removed', left_at = coalesce(left_at, now())
    where hub_id = v_vote.hub_id and user_id = v_vote.target_user_id;
    update app.hub_invites set revoked_at = now() where hub_id = v_vote.hub_id and revoked_at is null;
    perform app.hub_log(v_vote.hub_id, 'member_removed', 'member', v_vote.target_user_id);
    perform app.hub_notify(v_vote.hub_id, array[v_vote.target_user_id], 'member_removed', '{}', 'member_removed:' || p_vote);
    return app.void_ballots(v_vote.hub_id, v_vote.target_user_id) || v_vote.target_user_id;
  elsif v_vote.action = 'readmit_member' then
    update app.hub_members set status = 'active', joined_at = now(), left_at = null
    where hub_id = v_vote.hub_id and user_id = v_vote.target_user_id;
    perform app.hub_log(v_vote.hub_id, 'member_readmitted', 'member', v_vote.target_user_id);
    perform app.hub_notify(v_vote.hub_id, array[v_vote.target_user_id], 'member_readmitted', '{}', 'member_readmitted:' || p_vote);
  elsif v_vote.action = 'delete_hub' then
    perform app.hub_trash(v_vote.hub_id, 'vote');
  else
    update app.hubs
    set deleted_at = null, deleted_by = null, delete_reason = null, purge_after = null,
        version = version + 1, updated_at = now()
    where id = v_vote.hub_id;
    perform app.hub_log(v_vote.hub_id, 'hub_restored', 'hub', v_vote.hub_id);
  end if;
  return '{}';
end
$$;

-- p_user vừa rời hoặc bị xóa khỏi Hub: hủy phiếu của họ rồi kiểm lại các biểu quyết đang mở, cũ trước. Một biểu quyết
-- thông qua ở đây có thể xóa thêm người hoặc xóa cả Hub; những cái đã kết thúc theo thì settle_vote bỏ qua.
create function app.void_ballots(p_hub uuid, p_user uuid) returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_vote uuid;
  v_lost uuid[] := '{}';
begin
  update app.hub_vote_ballots b set voided_at = clock_timestamp()
  from app.hub_votes v
  where v.id = b.vote_id and v.hub_id = p_hub and v.state = 'open' and b.user_id = p_user and b.voided_at is null;
  for v_vote in select id from app.hub_votes where hub_id = p_hub and state = 'open' order by created_at, id loop
    v_lost := v_lost || app.settle_vote(v_vote);
  end loop;
  return v_lost;
end
$$;

-- Khác 0008: hủy các biểu quyết đang mở. Cái đã quá giờ thì để nguyên cho close_vote: kết quả của nó là hết hạn.
create or replace function app.hub_trash(p_hub uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_purge timestamptz := now() + interval '30 days';
  v_vote app.hub_votes;
begin
  update app.hubs
  set deleted_at = now(), deleted_by = app.actor_id(), delete_reason = p_reason, purge_after = v_purge,
      version = version + 1, updated_at = now()
  where id = p_hub;
  -- Hub được khôi phục thì mã cũ và biểu quyết cũ không tự sống lại.
  update app.hub_invites set revoked_at = now() where hub_id = p_hub and revoked_at is null;
  for v_vote in
    update app.hub_votes set state = 'cancelled', cancel_reason = 'hub_deleted', decided_at = clock_timestamp()
    where hub_id = p_hub and state = 'open' and closes_at > clock_timestamp() returning *
  loop
    -- Chỉ ghi nhật ký; mọi người đã được báo là Hub bị xóa.
    perform app.hub_log(p_hub, 'vote_closed', 'vote', v_vote.id, jsonb_strip_nulls(jsonb_build_object(
      'action', v_vote.action, 'targetId', v_vote.target_user_id, 'state', 'cancelled', 'reason', 'hub_deleted')));
  end loop;
  perform app.hub_log(p_hub, 'hub_deleted', 'hub', p_hub, jsonb_build_object('reason', p_reason));
  perform app.add_job('purge_hub', p_hub::text || ':' || extract(epoch from v_purge),
    jsonb_build_object('hubId', p_hub), v_purge);
end
$$;

-- Lệnh: app_runtime gọi được ------------------------------------------------------

create function app.open_vote(p_hub uuid, p_action text, p_target uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_blocked text;
  v_vote app.hub_votes;
  v_lost uuid[];
begin
  -- Không dùng hub_lock, vì restore_hub mở trên Hub đã xóa. Quyền của người gọi do vote_options kiểm tra.
  perform 1 from app.hubs where id = p_hub for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'APP01';
  end if;
  select blocked into v_blocked from app.vote_options(p_hub)
  where action = p_action and target_user_id is not distinct from p_target;
  if not found or v_blocked is not null then
    raise exception using errcode = 'APP01', message = case
      when v_blocked in ('open', 'wait') then 'VOTE_WAIT'
      when v_blocked = 'hub_full' then 'HUB_FULL'
      when app.is_active_member(p_hub) then 'VOTE_NOT_ALLOWED'
      else 'NOT_FOUND' end;
  end if;
  -- Lần trước hết hạn đã hơn 24 giờ mà job chưa ghi: ghi giúp, vì chỉ được có một dòng 'open'.
  perform app.settle_vote(v.id) from app.hub_votes v
  where v.hub_id = p_hub and v.action = p_action and v.target_user_id is not distinct from p_target and v.state = 'open';

  -- Khôi phục phải xong trước khi Hub bị xóa hẳn.
  insert into app.hub_votes (hub_id, action, target_user_id, opened_by, closes_at)
  select p_hub, p_action, p_target, v_actor, least(clock_timestamp() + interval '72 hours', purge_after)
  from app.hubs where id = p_hub
  returning * into v_vote;
  insert into app.hub_vote_ballots (vote_id, user_id, choice, voted_at)
  select v_vote.id, user_id, case when user_id = v_actor then 'yes' end, case when user_id = v_actor then clock_timestamp() end
  from app.hub_members where hub_id = p_hub and status = 'active' and user_id is distinct from p_target;
  perform app.add_job('close_vote', v_vote.id::text, jsonb_build_object('voteId', v_vote.id, 'hubId', p_hub), v_vote.closes_at);
  perform app.hub_log(p_hub, 'vote_opened', 'vote', v_vote.id,
    jsonb_strip_nulls(jsonb_build_object('action', p_action, 'targetId', p_target)));
  perform app.hub_notify(p_hub, null, 'vote_opened', jsonb_strip_nulls(jsonb_build_object('voteId', v_vote.id,
    'action', p_action, 'personName', (select display_name from app.profiles where id = p_target))), 'vote_opened:' || v_vote.id);
  -- Hub một người: phiếu của người mở đã quá nửa.
  v_lost := app.settle_vote(v_vote.id, v_actor);
  perform app.hub_changed(p_hub, v_lost);
  return v_vote.id;
end
$$;

-- Trả trạng thái của biểu quyết sau phiếu này: người gọi có thể không còn thấy nó nữa (Hub vừa bị xóa).
-- Gửi lại đúng lựa chọn cũ thì không đổi gì.
create function app.cast_ballot(p_vote uuid, p_choice text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_vote app.hub_votes := app.vote_lock(p_vote);
  v_old text;
  v_lost uuid[];
begin
  select choice into v_old from app.hub_vote_ballots
  where vote_id = p_vote and user_id = v_actor and voided_at is null;
  if not found then
    raise exception 'VOTE_NOT_ALLOWED' using errcode = 'APP01';
  elsif v_old = p_choice then
    return v_vote.state;
  end if;
  update app.hub_vote_ballots set choice = p_choice, voted_at = clock_timestamp()
  where vote_id = p_vote and user_id = v_actor;
  perform app.hub_log(v_vote.hub_id, 'ballot_cast', 'vote', p_vote,
    jsonb_strip_nulls(jsonb_build_object('action', v_vote.action, 'targetId', v_vote.target_user_id))
      || jsonb_build_object('choice', jsonb_build_object('from', v_old, 'to', p_choice)));
  v_lost := app.settle_vote(p_vote, v_actor);
  perform app.hub_changed(v_vote.hub_id, v_lost);
  return (select state from app.hub_votes where id = p_vote);
end
$$;

-- Chỉ người mở rút được, và chỉ khi phiếu của họ còn hiệu lực: rời rồi vào lại thì biểu quyết là của những người còn lại.
create function app.cancel_vote(p_vote uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_vote app.hub_votes := app.vote_lock(p_vote);
begin
  if v_vote.opened_by is distinct from app.actor_id() or not exists (
      select 1 from app.hub_vote_ballots where vote_id = p_vote and user_id = v_vote.opened_by and voided_at is null) then
    raise exception 'VOTE_NOT_ALLOWED' using errcode = 'APP01';
  end if;
  perform app.end_vote(v_vote, 'cancelled', 'withdrawn', app.actor_id());
  perform app.hub_changed(v_vote.hub_id);
end
$$;

-- Khác 0008: phiếu của người rời bị hủy và các biểu quyết đang mở được kiểm lại.
create or replace function app.leave_hub(p_hub uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_lost uuid[] := '{}';
begin
  perform app.hub_lock(p_hub);
  update app.hub_members set status = 'left', left_at = now() where hub_id = p_hub and user_id = v_actor;
  perform app.hub_log(p_hub, 'member_left', 'member', v_actor);
  -- Hai người cuối cùng cùng rời: người thứ hai chờ ở hub_lock, nên chắc chắn thấy mình là người cuối.
  if exists (select 1 from app.hub_members where hub_id = p_hub and status = 'active') then
    v_lost := app.void_ballots(p_hub, v_actor);
  else
    perform app.hub_trash(p_hub, 'last_member_left');
  end if;
  perform app.hub_changed(p_hub, v_lost || v_actor);
end
$$;

-- Tác vụ nền: app_worker gọi được. Chạy lại lần nữa thì không làm gì.

create function app.close_vote(p_vote uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_hub uuid := (select hub_id from app.hub_votes where id = p_vote);
begin
  perform 1 from app.hubs where id = v_hub for update;
  if exists (select 1 from app.hub_votes where id = p_vote and state = 'open' and closes_at <= clock_timestamp()) then
    perform app.settle_vote(p_vote);
    perform app.hub_changed(v_hub);
  end if;
end
$$;

-- Xem lại purge_after: Hub có thể đã được khôi phục, hoặc khôi phục rồi bị xóa lần nữa.
create function app.purge_hub(p_hub uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from app.hubs where id = p_hub and purge_after <= now() for update;
  if found then
    -- Trước khi xóa: người đang đọc thông báo khóa user_state rồi mới tới notifications, mà xóa Hub thì chạm notifications
    -- của mọi người từng ở đây, kể cả người đã rời.
    perform app.hub_changed(p_hub, array(select user_id from app.hub_members where hub_id = p_hub));
    delete from app.hubs where id = p_hub;
  end if;
end
$$;

-- Quyền gọi, rồi chuyển chủ, như 0008. Các hàm được thay giữ nguyên chủ và quyền cũ.
do $$
declare
  f record;
begin
  grant create on schema app to app_hub;
  for f in
    select x.name::regprocedure as fn, x.caller from (values
      ('app.vote_options(uuid)', 'app_runtime'),
      ('app.open_vote(uuid, text, uuid)', 'app_runtime'),
      ('app.cast_ballot(uuid, text)', 'app_runtime'),
      ('app.cancel_vote(uuid)', 'app_runtime'),
      ('app.close_vote(uuid)', 'app_worker'),
      ('app.purge_hub(uuid)', 'app_worker'),
      ('app.vote_lock(uuid)', null),
      ('app.end_vote(app.hub_votes, text, text, uuid)', null),
      ('app.settle_vote(uuid, uuid)', null),
      ('app.void_ballots(uuid, uuid)', null)
    ) x (name, caller)
  loop
    execute format('revoke execute on function %s from public', f.fn);
    if f.caller is not null then execute format('grant execute on function %s to %I', f.fn, f.caller); end if;
    execute format('alter function %s owner to app_hub', f.fn);
  end loop;
  revoke create on schema app from app_hub;
end
$$;
