-- Replace public.campus_act with seat-slot reservations for Relax Room sofas and
-- Central Plaza garden benches. Preserves the existing signature, room locking,
-- membership checks, TV/console actions, and chair/bed reservations.
-- No table, column, index, policy, grant, or stored-data changes.
begin;

create or replace function public.campus_act(
  p_room uuid,
  p_lease uuid,
  p_version integer,
  p_item text,
  p_action text,
  p_value integer,
  p_x numeric,
  p_z numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r studyhub_campus.rooms;
  obj jsonb;
  k text;
  g jsonb;
  player text := auth.uid()::text;
  other text;
  remaining integer;
  base_item text := p_item;
  slot text;
  seat_key text;
  target_x numeric;
  target_z numeric;
begin
  select * into r from studyhub_campus.rooms where id = p_room for update;
  if r.version is distinct from p_version or not exists (
    select 1 from studyhub_campus.members
    where room_id = p_room and user_id = uid and lease = p_lease and expires > now()
  ) then
    raise exception 'Membership or layout changed' using errcode = '42501';
  end if;

  delete from studyhub_campus.members where room_id = p_room and expires <= now();

  -- Match the original RPC: stand clears the seat and skips all object/position checks.
  if p_action = 'stand' then
    update studyhub_campus.members set seat = null
    where room_id = p_room and user_id = uid;
    return studyhub_campus.snapshot(p_room);
  end if;

  if p_item is not null and position(':' in p_item) > 0 then
    if p_item !~ '^[A-Za-z0-9-]{1,48}:(left|middle|right)$' then
      raise exception 'Invalid seat';
    end if;
    base_item := split_part(p_item, ':', 1);
    slot := split_part(p_item, ':', 2);
  end if;

  select e.value into obj
  from studyhub_campus.furniture f, jsonb_array_elements(f.items) e
  where f.room_id = p_room and e.value->>'id' = base_item;

  k := obj->>'kind';

  if r.kind = 'plaza' and base_item in (
    'bench-0','bench-1','bench-2','bench-3','bench-4','bench-5','bench-6',
    'bench-7','bench-8','bench-9','bench-10','bench-11','bench-12','bench-13'
  ) then
    k := 'bench';
    select b.x, b.z into target_x, target_z
    from (values
      ('bench-0', -5.5, -4), ('bench-1', -5.5, 8),
      ('bench-2', 5.5, -4), ('bench-3', 5.5, 8),
      ('bench-4', -6.2, -25.5), ('bench-5', 6.2, -25.5),
      ('bench-6', 24.5, 4), ('bench-7', 25.5, 16),
      ('bench-8', -24.5, 4), ('bench-9', -25.5, 16),
      ('bench-10', -6.2, 26), ('bench-11', 6.2, 26),
      ('bench-12', 30.5, -4.85), ('bench-13', 35.5, -4.85)
    ) as b(id, x, z)
    where b.id = base_item;
  elsif obj is not null then
    target_x := (obj->>'x')::numeric;
    target_z := (obj->>'z')::numeric;
  end if;

  if base_item is null or target_x is null or target_z is null
    or p_x is null or p_z is null
    or (r.kind <> 'plaza' and (abs(p_x) > r.width / 2.0 or abs(p_z) > r.length / 2.0))
    or (p_x - target_x)^2 + (p_z - target_z)^2 > 6.25
  then
    raise exception 'Move closer to the object';
  end if;

  if p_action = 'sit' then
    if k in ('chair', 'bed') then
      if slot is not null then
        raise exception 'Invalid seat';
      end if;
      seat_key := base_item;
    elsif k = 'sofa' then
      slot := coalesce(slot, 'left');
      if slot not in ('left', 'right') then
        raise exception 'Invalid seat';
      end if;
      seat_key := base_item || ':' || slot;
    elsif k = 'bench' then
      -- Recognized outdoor benches only: older clients send a plain ID, default to MIDDLE.
      slot := coalesce(slot, 'middle');
      if slot not in ('left', 'middle', 'right') then
        raise exception 'Invalid seat';
      end if;
      seat_key := base_item || ':' || slot;
    else
      raise exception 'Invalid activity';
    end if;

    if exists (
      select 1 from studyhub_campus.members m
      where m.room_id = p_room
        and m.user_id <> uid
        and (
          m.seat = seat_key
          or (k = 'sofa' and slot = 'left' and m.seat = base_item)
          or (k = 'bench' and slot = 'middle' and m.seat = base_item)
        )
    ) then
      raise exception 'Already occupied';
    end if;

    update studyhub_campus.members set seat = seat_key
    where room_id = p_room and user_id = uid;
  elsif slot is not null then
    raise exception 'Invalid activity';
  elsif p_action in ('play', 'pause') and k = 'tv' and p_value between 0 and 60000 then
    update studyhub_campus.interactions set tv = jsonb_build_object(
      'playing', p_action = 'play',
      'at', p_value,
      'time', floor(extract(epoch from clock_timestamp()) * 1000)
    ) where room_id = p_room;
  elsif k = 'console' and p_action in ('ready', 'take', 'quit') then
    select game into g from studyhub_campus.interactions where room_id = p_room;
    if exists (
      select 1 from jsonb_each_text(g) a
      where a.key in ('one', 'two') and not exists (
        select 1 from studyhub_campus.members m
        where m.room_id = p_room and m.user_id::text = a.value
      )
    ) then
      g := '{}';
    end if;
    if p_action = 'quit' then
      if player in (g->>'one', g->>'two') then
        g := '{}';
      end if;
    elsif p_action = 'ready' then
      if not g ? 'one' or g ? 'winner' then
        g := jsonb_build_object('one', player, 'turn', player, 'remaining', 13);
      elsif not g ? 'two' and player <> g->>'one' then
        g := g || jsonb_build_object('two', player);
      else
        raise exception 'Match in progress';
      end if;
    else
      if not g ? 'two' or g ? 'winner' or player is distinct from g->>'turn'
        or p_value is null or p_value not between 1 and 3
        or p_value > (g->>'remaining')::int
      then
        raise exception 'Invalid turn';
      end if;
      remaining := (g->>'remaining')::int - p_value;
      other := case when player = g->>'one' then g->>'two' else g->>'one' end;
      g := g || jsonb_build_object('turn', other, 'remaining', remaining);
      if remaining = 0 then
        g := g || jsonb_build_object('winner', player);
      end if;
    end if;
    update studyhub_campus.interactions set game = g where room_id = p_room;
  else
    raise exception 'Invalid activity';
  end if;

  return studyhub_campus.snapshot(p_room);
end
$$;

commit;
