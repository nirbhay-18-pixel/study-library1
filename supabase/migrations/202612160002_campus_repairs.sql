-- Additive repair migration for StudyHub Virtual Campus.
-- Safe to apply once after supabase/migrations/202612160001_virtual_campus.sql.
begin;

alter table studyhub_campus.invitations
  add column if not exists expires_at timestamptz not null default (now() + interval '7 days');

create or replace function studyhub_campus.summary(r studyhub_campus.rooms)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(r) || jsonb_build_object(
    'owner',
    case
      when r.owner_id is null then 'StudyHub'
      when r.owner_id = auth.uid() then 'You'
      else coalesce(
        (
          select left(display_name, 40)
          from public.profiles
          where id = r.owner_id and share_display_name
        ),
        'Student'
      )
    end,
    'occupancy',
    (
      select count(*)
      from studyhub_campus.members
      where room_id = r.id and expires > now()
    ),
    'code',
    (
      select i.code
      from studyhub_campus.invitations i
      where i.room_id = r.id and r.owner_id = auth.uid()
    ),
    'code_expires_at',
    (
      select i.expires_at
      from studyhub_campus.invitations i
      where i.room_id = r.id and r.owner_id = auth.uid()
    )
  )
$$;

create or replace function studyhub_campus.snapshot(rid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select studyhub_campus.summary(r) || jsonb_build_object(
    'items', f.items,
    'tv', i.tv,
    'game',
    case
      when exists (
        select 1
        from jsonb_each_text(i.game) a
        where a.key in ('one', 'two')
          and not exists (
            select 1
            from studyhub_campus.members g
            where g.room_id = rid
              and g.user_id::text = a.value
              and g.expires > now()
          )
      ) then '{}'::jsonb
      else i.game
    end,
    'server_time', floor(extract(epoch from clock_timestamp()) * 1000),
    'roster',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', m.user_id,
            'key', m.signing_key,
            'seat', m.seat,
            'is_owner', m.user_id = r.owner_id,
            'name',
            case
              when m.user_id = auth.uid() then coalesce(nullif(left(btrim(p.display_name), 40), ''), 'You')
              when coalesce(p.share_display_name, true) then coalesce(nullif(left(btrim(p.display_name), 40), ''), 'Student')
              else 'Anonymous Student'
            end
          )
          order by (m.user_id = r.owner_id) desc, m.expires asc
        )
        from studyhub_campus.members m
        left join public.profiles p on p.id = m.user_id
        where m.room_id = rid and m.expires > now()
      ),
      '[]'
    )
  )
  from studyhub_campus.rooms r
  join studyhub_campus.furniture f on f.room_id = r.id
  join studyhub_campus.interactions i on i.room_id = r.id
  where r.id = rid
$$;

create or replace function public.campus_create(p_name text, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
  clean_name text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null or p_kind not in ('study', 'relax') or length(clean_name) not between 1 and 50 then
    raise exception 'Invalid room';
  end if;
  insert into studyhub_campus.rooms(name, kind, owner_id)
  values (clean_name, p_kind, auth.uid())
  returning id into rid;
  insert into studyhub_campus.furniture
  select rid, f.items
  from studyhub_campus.furniture f
  join studyhub_campus.rooms r on r.id = f.room_id
  where r.kind = p_kind and r.visibility = 'public'
  limit 1;
  insert into studyhub_campus.invitations(room_id, expires_at)
  values (rid, now() + interval '7 days');
  insert into studyhub_campus.interactions(room_id)
  values (rid);
  return rid;
end
$$;

create or replace function public.campus_join(
  p_room uuid,
  p_code text,
  p_lease uuid,
  p_key text,
  p_renew boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r studyhub_campus.rooms;
  uid uuid := auth.uid();
  previous uuid;
  normalized_code text := lower(btrim(coalesce(p_code, '')));
begin
  if uid is null or p_lease is null or p_renew is null or p_key is null or p_key !~ '^[A-Za-z0-9+/]{87}=$' then
    raise exception 'Invalid membership';
  end if;
  if p_room is null then
    select room_id
    into p_room
    from studyhub_campus.invitations
    where code = normalized_code and expires_at > now();
  end if;
  -- All admissions and refreshes for one room serialize on this row.
  select * into r from studyhub_campus.rooms where id = p_room for update;
  select lease
  into previous
  from studyhub_campus.members
  where room_id = p_room and user_id = uid and expires > now();
  if r.id is null
    or (p_renew and previous is distinct from p_lease)
    or (
      not p_renew
      and r.visibility = 'private'
      and r.owner_id <> uid
      and not exists (
        select 1
        from studyhub_campus.invitations
        where room_id = p_room and code = normalized_code and expires_at > now()
      )
    )
  then
    raise exception 'Invitation or membership expired' using errcode = '42501';
  end if;
  delete from studyhub_campus.members where room_id = p_room and expires <= now();
  if previous is null and (select count(*) from studyhub_campus.members where room_id = p_room) >= r.capacity then
    raise exception 'Room is full' using errcode = 'P0001';
  end if;
  insert into studyhub_campus.members as m(room_id, user_id, lease, expires, signing_key)
  values (p_room, uid, p_lease, now() + interval '3 minutes', p_key)
  on conflict (room_id, user_id) do update
  set
    expires = excluded.expires,
    lease = excluded.lease,
    signing_key = excluded.signing_key,
    seat = case when m.lease = excluded.lease then m.seat end;
  return studyhub_campus.snapshot(p_room);
end
$$;

create or replace function public.campus_leave_all()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return;
  end if;
  with gone as (
    delete from studyhub_campus.members
    where user_id = uid
    returning room_id
  )
  update studyhub_campus.interactions i
  set game = '{}'::jsonb
  from gone g
  where i.room_id = g.room_id
    and uid::text in (i.game->>'one', i.game->>'two');
end
$$;

create or replace function public.campus_rotate_invite(p_room uuid, p_ttl_hours integer default 168)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r studyhub_campus.rooms;
  next_expiry timestamptz;
begin
  if auth.uid() is null or p_ttl_hours is null or p_ttl_hours not between 0 and 720 then
    raise exception 'Invalid invitation duration';
  end if;
  select * into r from studyhub_campus.rooms where id = p_room for update;
  if r.id is null or r.owner_id is distinct from auth.uid() or r.visibility <> 'private' then
    raise exception 'Owner only' using errcode = '42501';
  end if;
  next_expiry := case
    when p_ttl_hours = 0 then now() - interval '1 second'
    else now() + make_interval(hours => p_ttl_hours)
  end;
  insert into studyhub_campus.invitations(room_id, code, expires_at)
  values (p_room, replace(gen_random_uuid()::text, '-', ''), next_expiry)
  on conflict (room_id) do update
  set
    code = replace(gen_random_uuid()::text, '-', ''),
    expires_at = next_expiry;
  return studyhub_campus.summary(r);
end
$$;

create or replace function public.campus_kick(p_room uuid, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r studyhub_campus.rooms;
begin
  select * into r from studyhub_campus.rooms where id = p_room for update;
  if auth.uid() is null or r.id is null or r.owner_id is distinct from auth.uid() or r.visibility <> 'private' then
    raise exception 'Owner only' using errcode = '42501';
  end if;
  delete from studyhub_campus.members where room_id = p_room and expires <= now();
  if p_target is not null and p_target <> auth.uid() then
    delete from studyhub_campus.members where room_id = p_room and user_id = p_target;
    update studyhub_campus.interactions
    set game = '{}'::jsonb
    where room_id = p_room
      and p_target::text in (game->>'one', game->>'two');
  end if;
  return studyhub_campus.snapshot(p_room);
end
$$;

create or replace function public.campus_delete(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r studyhub_campus.rooms;
begin
  select * into r from studyhub_campus.rooms where id = p_room for update;
  if auth.uid() is null or r.id is null or r.owner_id is distinct from auth.uid() or r.visibility <> 'private' then
    raise exception 'Owner only' using errcode = '42501';
  end if;
  delete from studyhub_campus.rooms where id = p_room;
end
$$;

revoke execute on all functions in schema studyhub_campus from public, anon, authenticated;
grant execute on function studyhub_campus.may_connect(text) to authenticated;

do $permissions$
declare
  f regprocedure;
begin
  for f in
    select oid::regprocedure
    from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = any (
        array[
          'campus_directory',
          'campus_create',
          'campus_join',
          'campus_leave',
          'campus_leave_all',
          'campus_save',
          'campus_act',
          'campus_read',
          'campus_rotate_invite',
          'campus_kick',
          'campus_delete'
        ]
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$permissions$;

commit;
