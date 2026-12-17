-- Apply once after the existing StudyHub schema.
begin;
create schema studyhub_campus;
revoke all on schema studyhub_campus from public, anon, authenticated;

create table studyhub_campus.rooms(
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) between 1 and 50),
 kind text not null check(kind in ('study','relax','plaza')),
 visibility text not null default 'private' check(visibility in ('public','private')),
 owner_id uuid references auth.users on delete cascade,
 capacity integer not null default 100 check(capacity between 1 and 100),
 width integer not null default 14 check(width between 10 and 32),
 length integer not null default 12 check(length between 10 and 32),
 version integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((visibility='public')=(owner_id is null))
);
create index rooms_by_owner on studyhub_campus.rooms(owner_id);
create table studyhub_campus.furniture(
 room_id uuid primary key references studyhub_campus.rooms on delete cascade,
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)<=100)
);
create table studyhub_campus.invitations(
 room_id uuid primary key references studyhub_campus.rooms on delete cascade,
 code text not null unique default replace(gen_random_uuid()::text,'-','')
);
create table studyhub_campus.members(
 room_id uuid references studyhub_campus.rooms on delete cascade,
 user_id uuid references auth.users on delete cascade,
 lease uuid not null,
 expires timestamptz not null,
 signing_key text not null,
 seat text,
 primary key(room_id,user_id), unique(room_id,seat)
);
create index live_members on studyhub_campus.members(room_id,expires);
create index member_rooms on studyhub_campus.members(user_id);
create table studyhub_campus.interactions(
 room_id uuid primary key references studyhub_campus.rooms on delete cascade,
 tv jsonb not null default '{"at":0,"playing":false,"time":0}',
 game jsonb not null default '{}'
);
do $lockdown$
declare t text;
begin
 foreach t in array array['rooms','furniture','members','invitations','interactions'] loop
   execute format('alter table studyhub_campus.%I enable row level security', t);
 end loop;
end $lockdown$;
revoke all on all tables in schema studyhub_campus from public,anon,authenticated;

insert into studyhub_campus.rooms(id,name,kind,visibility) values
 ('a0000000-0000-4000-8000-000000000001','Central Plaza','plaza','public'),
 ('a0000000-0000-4000-8000-000000000002','Willow Reading Room','study','public'),
 ('a0000000-0000-4000-8000-000000000003','Sunset Lounge','relax','public');
insert into studyhub_campus.furniture select id,case kind
 when 'study' then '[{"id":"base0","kind":"plant","x":-6,"z":-5,"turn":0},{"id":"base1","kind":"plant","x":6,"z":5,"turn":0},{"id":"base2","kind":"shelf","x":-3.8,"z":-5.5,"turn":0},{"id":"base3","kind":"lamp","x":5.6,"z":-4.7,"turn":0},{"id":"base4","kind":"table","x":-4,"z":-3,"turn":0},{"id":"base5","kind":"chair","x":-4,"z":-1.8,"turn":2},{"id":"base6","kind":"table","x":-4,"z":1,"turn":0},{"id":"base7","kind":"chair","x":-4,"z":2.2,"turn":2},{"id":"base8","kind":"table","x":0,"z":-3,"turn":0},{"id":"base9","kind":"chair","x":0,"z":-1.8,"turn":2},{"id":"base10","kind":"table","x":0,"z":1,"turn":0},{"id":"base11","kind":"chair","x":0,"z":2.2,"turn":2},{"id":"base12","kind":"table","x":4,"z":-3,"turn":0},{"id":"base13","kind":"chair","x":4,"z":-1.8,"turn":2},{"id":"base14","kind":"table","x":4,"z":1,"turn":0},{"id":"base15","kind":"chair","x":4,"z":2.2,"turn":2}]'::jsonb
 when 'relax' then '[{"id":"base0","kind":"plant","x":-6,"z":-5,"turn":0},{"id":"base1","kind":"plant","x":6,"z":5,"turn":0},{"id":"base2","kind":"shelf","x":-3.8,"z":-5.5,"turn":0},{"id":"base3","kind":"lamp","x":5.6,"z":-4.7,"turn":0},{"id":"base4","kind":"tv","x":0,"z":-5.4,"turn":0},{"id":"base5","kind":"console","x":2,"z":-5.4,"turn":0},{"id":"base6","kind":"sofa","x":0,"z":-1.6,"turn":2},{"id":"base7","kind":"bed","x":-5,"z":-2,"turn":0},{"id":"base8","kind":"dining","x":4.5,"z":0,"turn":0},{"id":"base9","kind":"chair","x":4.5,"z":1.3,"turn":2},{"id":"base10","kind":"chair","x":4.5,"z":-1.3,"turn":0},{"id":"base11","kind":"table","x":-4,"z":3,"turn":0},{"id":"base12","kind":"chair","x":-4,"z":4.2,"turn":2},{"id":"base13","kind":"lamp","x":-5.6,"z":4,"turn":0},{"id":"base14","kind":"plant","x":3,"z":4,"turn":0}]'::jsonb
 else '[]'::jsonb end from studyhub_campus.rooms;
insert into studyhub_campus.interactions(room_id) select id from studyhub_campus.rooms;

create function studyhub_campus.summary(r studyhub_campus.rooms)
returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(r) || jsonb_build_object(
   'owner',case when r.owner_id is null then 'StudyHub' when r.owner_id=auth.uid() then 'You'
      else coalesce((select left(display_name,40) from public.profiles where id=r.owner_id and share_display_name),'Student') end,
   'occupancy',(select count(*) from studyhub_campus.members where room_id=r.id and expires>now()),
   'code',(select code from studyhub_campus.invitations where room_id=r.id and r.owner_id=auth.uid()))
$$;

create function public.campus_directory() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(studyhub_campus.summary(r) order by r.created_at desc),'[]')
 from studyhub_campus.rooms r where auth.uid() is not null and r.kind<>'plaza'
 and (r.visibility='public' or r.owner_id=auth.uid())
$$;

create function public.campus_create(p_name text,p_kind text) returns uuid
language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 if auth.uid() is null or p_kind not in ('study','relax') then raise exception 'Invalid room'; end if;
 insert into studyhub_campus.rooms(name,kind,owner_id) values (btrim(p_name),p_kind,auth.uid()) returning id into rid;
 insert into studyhub_campus.furniture select rid,f.items from studyhub_campus.furniture f
 join studyhub_campus.rooms r on r.id=f.room_id where r.kind=p_kind and r.visibility='public' limit 1;
 insert into studyhub_campus.invitations(room_id) values (rid);
 insert into studyhub_campus.interactions(room_id) values (rid);
 return rid;
end $$;

create function studyhub_campus.snapshot(rid uuid) returns jsonb
language sql stable set search_path='' as $$
 select studyhub_campus.summary(r) || jsonb_build_object('items',f.items,'tv',i.tv,'game',case when exists(
 select 1 from jsonb_each_text(i.game) a where a.key in ('one','two') and not exists(
 select 1 from studyhub_campus.members g where g.room_id=rid and g.user_id::text=a.value and g.expires>now()
 )) then '{}'::jsonb else i.game end,
 'server_time',floor(extract(epoch from clock_timestamp())*1000),
 'roster',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'key',m.signing_key,'seat',m.seat))
 from studyhub_campus.members m where m.room_id=rid and m.expires>now()),'[]'))
 from studyhub_campus.rooms r join studyhub_campus.furniture f on f.room_id=r.id
 join studyhub_campus.interactions i on i.room_id=r.id where r.id=rid
$$;

create function public.campus_join(p_room uuid,p_code text,p_lease uuid,p_key text,p_renew boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r studyhub_campus.rooms; uid uuid:=auth.uid(); previous uuid;
begin
 if uid is null or p_lease is null or p_renew is null or p_key is null or p_key !~ '^[A-Za-z0-9+/]{87}=$' then raise exception 'Invalid membership'; end if;
 if p_room is null then
   select room_id into p_room from studyhub_campus.invitations where code=p_code;
 end if;
 -- All admissions and refreshes for one room serialize on this row.
 select * into r from studyhub_campus.rooms where id=p_room for update;
 select lease into previous from studyhub_campus.members where room_id=p_room and user_id=uid and expires>now();
 if r.id is null or (p_renew and previous is distinct from p_lease)
 or (not p_renew and r.visibility='private' and r.owner_id<>uid and
 not exists(select 1 from studyhub_campus.invitations where room_id=p_room and code=p_code))
 then raise exception 'Invitation or membership expired' using errcode='42501'; end if;
 delete from studyhub_campus.members where room_id=p_room and expires<=now();
 if previous is null and (select count(*) from studyhub_campus.members where room_id=p_room)>=r.capacity
 then raise exception 'Room is full' using errcode='P0001'; end if;
 insert into studyhub_campus.members as m(room_id,user_id,lease,expires,signing_key)
 values(p_room,uid,p_lease,now()+interval '3 minutes',p_key)
 on conflict(room_id,user_id) do update set expires=excluded.expires,lease=excluded.lease,
 signing_key=excluded.signing_key,seat=case when m.lease=excluded.lease then m.seat end;
 return studyhub_campus.snapshot(p_room);
end $$;

create function public.campus_leave(p_room uuid,p_lease uuid) returns void
language sql security definer set search_path='' as $$
 with gone as (delete from studyhub_campus.members where room_id=p_room and user_id=auth.uid() and lease=p_lease returning user_id)
 update studyhub_campus.interactions set game='{}' where room_id=p_room and exists(
 select 1 from gone where user_id::text in (game->>'one',game->>'two'))
$$;

create function public.campus_save(p_room uuid,p_version integer,p_width integer,p_length integer,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r studyhub_campus.rooms; obj jsonb; k text; spec numeric[];
 x numeric; z numeric; a numeric; b numeric; odd boolean;
 rect box; occupied box[]:='{}'; prior box;
begin
 select * into r from studyhub_campus.rooms where id=p_room for update;
 if auth.uid() is null or r.owner_id is distinct from auth.uid() or r.visibility<>'private'
 then raise exception 'Owner only' using errcode='42501'; end if;
 if r.version is distinct from p_version then raise exception 'Layout changed. Reopen the editor.'; end if;
 if p_width is null or p_length is null or p_width not between 10 and 32 or p_length not between 10 and 32
 or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>100
 then raise exception 'Invalid room size or quantity'; end if;
 if (select count(distinct value->>'id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items)
 then raise exception 'Invalid object IDs'; end if;
 foreach obj in array array(select value from jsonb_array_elements(p_items)) loop
   if jsonb_typeof(obj)<>'object' or not obj ?& array['kind','id','x','z','turn']
   or obj-array['kind','id','x','z','turn']<>'{}'::jsonb or jsonb_typeof(obj->'id')<>'string'
   or obj->>'id' !~ '^[a-zA-Z0-9-]{1,48}$' or jsonb_typeof(obj->'x')<>'number'
   or jsonb_typeof(obj->'z')<>'number' or jsonb_typeof(obj->'turn')<>'number'
   or obj->>'turn' not in ('0','1','2','3') then raise exception 'Malformed item'; end if;
   k:=obj->>'kind';
   spec:=case k
     when 'table' then array[1.8,1,24] when 'chair' then array[0.8,0.8,48]
     when 'bed' then array[1.6,2.4,12] when 'sofa' then array[2.6,1.2,12]
     when 'dining' then array[2.4,1.2,8] when 'plant' then array[0.8,0.8,24]
     when 'shelf' then array[1.8,0.6,12] when 'tv' then array[2.4,0.6,1]
     when 'console' then array[1,0.6,1] when 'lamp' then array[0.6,0.6,12] end;
   if spec is null or (select count(*) from jsonb_array_elements(p_items) where value->>'kind'=k)>spec[3]
   then raise exception 'Unknown furniture or quantity exceeded'; end if;
   odd:=obj->>'turn' in ('1','3');
   a:=spec[case when odd then 2 else 1 end]/2;
   b:=spec[case when odd then 1 else 2 end]/2;
   x:=(obj->>'x')::numeric; z:=(obj->>'z')::numeric;
   if round(x,1)<>x or round(z,1)<>z or abs(x)+a>p_width/2.0 or abs(z)+b>p_length/2.0
   or (abs(x)<1.25+a and z+b>p_length/2.0-3) then raise exception 'Outside room or blocked entrance'; end if;
   rect:=box(point(x-a,z-b),point(x+a,z+b));
   foreach prior in array occupied loop
     if rect && prior and area(rect # prior)>0 then raise exception 'Objects overlap'; end if;
   end loop;
   occupied:=array_append(occupied,rect);
 end loop;
 update studyhub_campus.rooms set width=p_width,length=p_length,updated_at=now(),version=version+1 where id=p_room;
 update studyhub_campus.furniture set items=p_items where room_id=p_room;
 update studyhub_campus.members set seat=null where room_id=p_room;
 update studyhub_campus.interactions set game='{}',tv='{"at":0,"playing":false,"time":0}' where room_id=p_room;
 return studyhub_campus.snapshot(p_room);
end $$;

create function public.campus_act(p_room uuid,p_lease uuid,p_version integer,p_item text,
 p_action text,p_value integer,p_x numeric,p_z numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); r studyhub_campus.rooms; obj jsonb; k text; g jsonb;
 player text:=auth.uid()::text; other text; remaining integer;
begin
 select * into r from studyhub_campus.rooms where id=p_room for update;
 if r.version is distinct from p_version or not exists(select 1 from studyhub_campus.members
 where room_id=p_room and user_id=uid and lease=p_lease and expires>now())
 then raise exception 'Membership or layout changed' using errcode='42501'; end if;
 delete from studyhub_campus.members where room_id=p_room and expires<=now();
 select e.value into obj from studyhub_campus.furniture f,jsonb_array_elements(f.items) e
 where f.room_id=p_room and e.value->>'id'=p_item;
 k:=obj->>'kind';
 if p_action is distinct from 'stand' and (obj is null or p_x is null or p_z is null or
 abs(p_x)>r.width/2.0 or abs(p_z)>r.length/2.0 or
 (p_x-(obj->>'x')::numeric)^2+(p_z-(obj->>'z')::numeric)^2>6.25)
 then raise exception 'Move closer to the object'; end if;
 if p_action='stand' then
   update studyhub_campus.members set seat=null where room_id=p_room and user_id=uid;
 elsif p_action='sit' and k in ('chair','bed','sofa') then
   if exists(select 1 from studyhub_campus.members where room_id=p_room and seat=p_item and user_id<>uid)
   then raise exception 'Already occupied'; end if;
   update studyhub_campus.members set seat=p_item where room_id=p_room and user_id=uid;
 elsif p_action in ('play','pause') and k='tv' and p_value between 0 and 60000 then
   update studyhub_campus.interactions set tv=jsonb_build_object('playing',p_action='play','at',p_value,
   'time',floor(extract(epoch from clock_timestamp())*1000)) where room_id=p_room;
 elsif k='console' and p_action in ('ready','take','quit') then
   select game into g from studyhub_campus.interactions where room_id=p_room;
   if exists(select 1 from jsonb_each_text(g) a where a.key in ('one','two') and not exists
     (select 1 from studyhub_campus.members m where m.room_id=p_room and m.user_id::text=a.value))
   then g:='{}'; end if;
   if p_action='quit' then
     if player in (g->>'one',g->>'two') then g:='{}'; end if;
   elsif p_action='ready' then
     if not g?'one' or g?'winner' then
       g:=jsonb_build_object('one',player,'turn',player,'remaining',13);
     elsif not g?'two' and player<>g->>'one' then
       g:=g||jsonb_build_object('two',player);
     else raise exception 'Match in progress'; end if;
   else
     if not g?'two' or g?'winner' or player is distinct from g->>'turn'
     or p_value is null or p_value not between 1 and 3 or p_value>(g->>'remaining')::int
     then raise exception 'Invalid turn'; end if;
     remaining:=(g->>'remaining')::int-p_value;
     other:=case when player=g->>'one' then g->>'two' else g->>'one' end;
     g:=g||jsonb_build_object('turn',other,'remaining',remaining);
     if remaining=0 then g:=g||jsonb_build_object('winner',player); end if;
   end if;
   update studyhub_campus.interactions set game=g where room_id=p_room;
 else raise exception 'Invalid activity'; end if;
 return studyhub_campus.snapshot(p_room);
end $$;

create function public.campus_read(p_room uuid,p_lease uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from studyhub_campus.members where room_id=p_room and user_id=auth.uid()
 and lease=p_lease and expires>now()) then raise exception 'Membership expired' using errcode='42501'; end if;
 return studyhub_campus.snapshot(p_room);
end $$;

create function studyhub_campus.may_connect(topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from studyhub_campus.members m where m.user_id=auth.uid()
 and m.expires>now() and topic='studyhub-campus:'||m.room_id::text)
$$;
-- Restrictive guard also applies if an existing application has broad permissive policies.
create policy campus_guard on realtime.messages as restrictive for all to public
 using (coalesce((select realtime.topic()),'') not like 'studyhub-campus:%'
 or ((select auth.uid()) is not null and studyhub_campus.may_connect((select realtime.topic()))))
 with check (coalesce((select realtime.topic()),'') not like 'studyhub-campus:%'
 or ((select auth.uid()) is not null and studyhub_campus.may_connect((select realtime.topic()))));
create policy campus_receive on realtime.messages for select to authenticated
 using (extension in ('broadcast','presence') and studyhub_campus.may_connect((select realtime.topic())));
create policy campus_send on realtime.messages for insert to authenticated
 with check (extension in ('broadcast','presence') and studyhub_campus.may_connect((select realtime.topic())));

-- Only these RPCs are exposed to authenticated app users.
revoke execute on all functions in schema studyhub_campus from public,anon,authenticated;
grant execute on function studyhub_campus.may_connect(text) to authenticated,anon;
do $permissions$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname=any(array['campus_directory','campus_create','campus_join','campus_leave','campus_save','campus_act','campus_read']) loop
  execute format('revoke execute on function %s from public,anon,authenticated', f);
  execute format('grant execute on function %s to authenticated', f);
 end loop;
end $permissions$;
commit;
