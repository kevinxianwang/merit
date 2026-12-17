-- One wallet per student. The session and its credit commit in the same transaction.
create table public.merit_wallets (
  student_id uuid primary key references public.merit_profiles on delete cascade,
  points bigint not null, remainder_ms integer not null check (remainder_ms between 0 and 59999)
);
alter table public.merit_wallets enable row level security;
revoke all on public.merit_wallets from public,anon,authenticated;
grant select on public.merit_wallets to authenticated;
create policy visible_wallet on public.merit_wallets for select to authenticated using (merit_private.owns(student_id) or merit_private.manages(student_id));
insert into public.merit_wallets select student_id,sum(points),mod(sum(duration_ms),60000) from public.merit_sessions group by student_id;
create index merit_session_dates on public.merit_sessions(student_id,end_ms,start_ms);
alter table public.merit_sessions add constraint timer_sessions_only check(mode='timer') not valid;

create function merit_private.credit_timer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.merit_wallets as w values(new.student_id,new.points,mod(new.duration_ms,60000))
    on conflict(student_id) do update set points=w.points+excluded.points,remainder_ms=mod(w.remainder_ms+excluded.remainder_ms,60000);
  return new;
end $$;
revoke all on function merit_private.credit_timer() from public,anon,authenticated;
create trigger credit_timer after insert on public.merit_sessions for each row execute function merit_private.credit_timer();

create function public.merit_family() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'people',coalesce((select jsonb_agg(to_jsonb(p) order by p.slot,p.id) from public.merit_profiles p),'[]'::jsonb),
    'relations',coalesce((select jsonb_agg(to_jsonb(l)) from public.merit_links l),'[]'::jsonb),
    'codes',coalesce((select jsonb_agg(to_jsonb(c)) from public.merit_codes c),'[]'::jsonb))
$$;
revoke all on function public.merit_family() from public,anon;
grant execute on function public.merit_family() to authenticated;
create or replace function merit_private.finish_study(student uuid, session_id uuid, activity text, study_mode text, started bigint, ended bigint, segments jsonb)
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
  select floor((coalesce((select remainder_ms from public.merit_wallets where student_id=student),0)+floor(elapsed))/60000) into credit;
  insert into public.merit_sessions values(student,session_id,activity,study_mode,started,ended,segments,floor(elapsed),credit);
  return credit;
end $$;
