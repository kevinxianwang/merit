-- Install once in the dedicated Merit database, as one migration.
create schema merit_private;
revoke all on schema merit_private from public;
grant usage on schema merit_private to authenticated;
alter default privileges in schema merit_private revoke execute on functions from public;

create table public.merit_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('parent','student')),
  name text not null check (length(trim(name)) between 1 and 40),
  theme text not null check (theme in ('twilight','meadow')),
  slot text not null default 'main',
  unique (owner_id, slot)
);
create table public.merit_codes (
  profile_id uuid primary key references public.merit_profiles on delete cascade,
  code text not null unique default upper(replace(gen_random_uuid()::text,'-',''))
);
create table public.merit_links (
  student_id uuid primary key references public.merit_profiles on delete cascade,
  parent_id uuid not null references public.merit_profiles on delete cascade
);
create index on public.merit_links(parent_id);
create table public.merit_goals (
  student_id uuid not null references public.merit_profiles on delete cascade,
  id uuid not null default gen_random_uuid(),
  period text not null check (period in ('daily','weekly')),
  subject text not null check (length(subject) <= 120),
  target bigint not null check (target between 1 and 9007199254740991),
  primary key(student_id,id)
);
create table public.merit_sessions (
  student_id uuid not null references public.merit_profiles on delete cascade,
  id uuid not null,
  subject text not null check (length(trim(subject)) between 1 and 120),
  mode text not null check (mode in ('timer','timelapse')),
  start_ms bigint not null, end_ms bigint not null,
  intervals jsonb not null,
  duration_ms bigint not null, points bigint not null,
  primary key(student_id,id)
);

create function merit_private.owns(profile uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select exists(select from public.merit_profiles where id=profile and owner_id=(select auth.uid()))
$$;
create function merit_private.manages(student uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select exists(select from public.merit_links where student_id=student and merit_private.owns(parent_id))
$$;
create function merit_private.related(profile uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select merit_private.owns(profile) or merit_private.manages(profile)
    or exists(select from public.merit_links where parent_id=profile and merit_private.owns(student_id))
$$;

alter table public.merit_profiles enable row level security;
alter table public.merit_codes enable row level security;
alter table public.merit_links enable row level security;
alter table public.merit_goals enable row level security;
alter table public.merit_sessions enable row level security;
revoke all on public.merit_profiles,public.merit_codes,public.merit_links,public.merit_goals,public.merit_sessions from public,anon,authenticated;
grant select on public.merit_profiles,public.merit_codes,public.merit_links,public.merit_goals,public.merit_sessions to authenticated;
grant update(name) on public.merit_profiles to authenticated;
grant insert,delete on public.merit_goals to authenticated;
grant update(subject,period,target) on public.merit_goals to authenticated;

create policy visible_profiles on public.merit_profiles for select to authenticated using (merit_private.related(id));
create policy edit_name on public.merit_profiles for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy own_codes on public.merit_codes for select to authenticated using (merit_private.owns(profile_id));
create policy visible_links on public.merit_links for select to authenticated using (merit_private.owns(student_id) or merit_private.owns(parent_id));
create policy visible_sessions on public.merit_sessions for select to authenticated using (merit_private.owns(student_id) or merit_private.manages(student_id));
create policy visible_goals on public.merit_goals for select to authenticated using (merit_private.owns(student_id) or merit_private.manages(student_id));
create policy create_goal on public.merit_goals for insert to authenticated with check (merit_private.manages(student_id));
create policy update_goal on public.merit_goals for update to authenticated using (merit_private.manages(student_id)) with check (merit_private.manages(student_id));
create policy delete_goal on public.merit_goals for delete to authenticated using (merit_private.manages(student_id));

create function merit_private.enroll(account_kind text, display_name text, student_theme text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  google_email text;
  parent uuid;
  child record;
  stamp bigint := floor(extract(epoch from now())*1000);
  sample_minutes integer;
begin
  if uid is null then raise exception 'Sign in with Google first.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  select lower(i.identity_data->>'email') into google_email from auth.identities i
    where i.user_id=uid and i.provider='google' and i.identity_data->>'email_verified'='true';
  if google_email is null then raise exception 'A verified Google account is required.'; end if;
  if exists(select from public.merit_profiles where owner_id=uid) then return; end if;
  if google_email='kevwangassistant@gmail.com' then
    insert into public.merit_profiles(owner_id,kind,name,theme,slot) values
      (uid,'parent','Demo Parent','twilight','parent') returning id into parent;
    for child in insert into public.merit_profiles(owner_id,kind,name,theme,slot) values
      (uid,'student','Sam','twilight','sam'),(uid,'student','Mia','meadow','mia') returning id,slot loop
      insert into public.merit_links values(child.id,parent);
      insert into public.merit_goals(student_id,period,subject,target) values
        (child.id,'daily','',case when child.slot='sam' then 60 else 45 end),
        (child.id,'weekly','',case when child.slot='sam' then 300 else 180 end),
        (child.id,'weekly',case when child.slot='sam' then 'Math' else 'Reading' end,case when child.slot='sam' then 90 else 80 end);
      sample_minutes := case when child.slot='sam' then 15 else 30 end;
      insert into public.merit_sessions values(child.id,gen_random_uuid(),case when child.slot='sam' then 'Math' else 'Reading' end,
        'timer',stamp-sample_minutes*60000,stamp,jsonb_build_array(jsonb_build_array(stamp-sample_minutes*60000,stamp)),sample_minutes*60000,sample_minutes);
    end loop;
  elsif account_kind is null then return;
  else
    insert into public.merit_profiles(owner_id,kind,name,theme) values(uid,account_kind,trim(display_name),student_theme);
  end if;
  insert into public.merit_codes(profile_id) select id from public.merit_profiles where owner_id=uid;
end $$;

create function merit_private.link_family(actor uuid, invite text) returns void language plpgsql security definer set search_path = '' as $$
declare a public.merit_profiles; b public.merit_profiles; student uuid; parent uuid;
begin
  select * into strict a from public.merit_profiles where id=actor and owner_id=auth.uid();
  select p.* into b from public.merit_codes c join public.merit_profiles p on p.id=c.profile_id where c.code=upper(trim(invite)) for update of c;
  if b.id is null or a.kind=b.kind or ((a.slot <> 'main' or b.slot <> 'main') and a.owner_id<>b.owner_id) then
    raise exception 'This family code is unavailable.';
  end if;
  student := case when a.kind='student' then a.id else b.id end;
  parent := case when a.kind='parent' then a.id else b.id end;
  insert into public.merit_links values(student,parent) on conflict(student_id) do nothing;
  if not exists(select from public.merit_links where student_id=student and parent_id=parent) then
    raise exception 'Unlink the current parent before linking a new one.';
  end if;
  update public.merit_codes set code=default where profile_id=b.id;
end $$;

create function merit_private.unlink_family(student uuid, parent uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (merit_private.owns(student) or merit_private.owns(parent)) then raise exception 'Family link unavailable.'; end if;
  delete from public.merit_links where student_id=student and parent_id=parent;
  if not found then raise exception 'Family link unavailable.'; end if;
  update public.merit_codes set code=default where profile_id in (student,parent);
end $$;

create function merit_private.finish_study(student uuid, session_id uuid, activity text, study_mode text, started bigint, ended bigint, segments jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare seg jsonb; previous numeric := started; elapsed numeric := 0; left_ms numeric; right_ms numeric; credit bigint;
begin
  perform from public.merit_profiles where id=student and owner_id=auth.uid() and kind='student' for update;
  if not found then raise exception 'Student profile unavailable.'; end if;
  select points into credit from public.merit_sessions where student_id=student and id=session_id;
  if found then return credit; end if;
  if started<0 or ended<started or ended>extract(epoch from clock_timestamp())*1000+300000 or jsonb_typeof(segments) is distinct from 'array' then raise exception 'Invalid study times.'; end if;
  for seg in select value from jsonb_array_elements(segments) loop
    if jsonb_typeof(seg)<>'array' or jsonb_array_length(seg)<>2 or jsonb_typeof(seg->0)<>'number' or jsonb_typeof(seg->1)<>'number' then raise exception 'Invalid interval.'; end if;
    left_ms := (seg->>0)::numeric; right_ms := (seg->>1)::numeric;
    if left_ms<previous or right_ms<left_ms or right_ms>ended+2 then raise exception 'Invalid interval order.'; end if;
    elapsed := elapsed+right_ms-left_ms; previous := right_ms;
  end loop;
  select floor((mod(coalesce(sum(duration_ms),0),60000)+floor(elapsed))/60000) into credit from public.merit_sessions where student_id=student;
  insert into public.merit_sessions values(student,session_id,activity,study_mode,started,ended,segments,floor(elapsed),credit);
  return credit;
end $$;

create function public.merit_enroll(account_kind text default null,display_name text default null,student_theme text default 'twilight')
returns void language sql security invoker set search_path = '' as $$ select merit_private.enroll(account_kind,display_name,student_theme) $$;
create function public.merit_link(actor uuid,invite text) returns void language sql security invoker set search_path = '' as $$ select merit_private.link_family(actor,invite) $$;
create function public.merit_unlink(student uuid,parent uuid) returns void language sql security invoker set search_path = '' as $$ select merit_private.unlink_family(student,parent) $$;
create function public.merit_finish(student uuid,session_id uuid,activity text,study_mode text,started bigint,ended bigint,segments jsonb)
returns bigint language sql security invoker set search_path = '' as $$ select merit_private.finish_study(student,session_id,activity,study_mode,started,ended,segments) $$;
revoke execute on all functions in schema merit_private from public,anon;
grant execute on all functions in schema merit_private to authenticated;
revoke all on function public.merit_enroll(text,text,text),public.merit_link(uuid,text),public.merit_unlink(uuid,uuid),public.merit_finish(uuid,uuid,text,text,bigint,bigint,jsonb) from public,anon;
grant execute on function public.merit_enroll(text,text,text),public.merit_link(uuid,text),public.merit_unlink(uuid,uuid),public.merit_finish(uuid,uuid,text,text,bigint,bigint,jsonb) to authenticated;
