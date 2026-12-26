-- What was written about insulin and glucose is never lost, and a low can't be made to disappear.
--
--   * Replacing or erasing an insulin or glucose value keeps the old one in meal_changes.
--   * Deleting a meal with insulin, an approval or a low hides it. A meal without any of these is really deleted.
--   * A low from the last 15 minutes stops an approval, whichever meal it was written with, until an adult measures again.
--   * Only the person who opened the diary can remove another adult.

create table public.meal_changes (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  meal_id text not null,
  what text not null check (what in ('insulin', 'before', 'after')),
  value numeric not null,
  -- When it was measured or injected, and when it was replaced.
  happened_at timestamptz not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users (id) on delete set null,
  by_adult boolean not null,
  -- An adult saw this low, measured again and wrote down the new value.
  settled_at timestamptz,
  foreign key (patient_id, meal_id) references public.meals (patient_id, id) on delete cascade
);
create index meal_changes_recent on public.meal_changes (patient_id, changed_at desc);
alter table public.meal_changes enable row level security;
revoke all on public.meal_changes from anon, authenticated;
grant select on public.meal_changes to authenticated;
create policy "members read" on public.meal_changes for select to authenticated using (private.role_in(patient_id) is not null);
create trigger bump after insert or update on public.meal_changes for each row execute function private.bump();

create function private.keep_change(p uuid, m text, p_what text, p_value numeric, p_at timestamptz) returns void
language sql security definer set search_path = '' as $$
  insert into public.meal_changes (patient_id, meal_id, what, value, happened_at, changed_by, by_adult)
  values (p, m, p_what, p_value, p_at, auth.uid(), private.is_adult(p))
$$;

create function private.after_value(d jsonb) returns numeric language sql immutable set search_path = '' as
$$ select case when jsonb_typeof(d -> 'bgAfter2h') = 'number' then (d ->> 'bgAfter2h')::numeric end $$;
create function private.after_time(d jsonb, eaten timestamptz) returns timestamptz language sql stable set search_path = '' as
$$ select coalesce((d ->> 'bgAfterAt')::timestamptz, eaten + interval '2 hours') $$;

create function private.keep_glucose() returns trigger language plpgsql security definer set search_path = '' as $$
declare was numeric := private.after_value(old.data);
begin
  if old.bg_before is not null and new.bg_before is distinct from old.bg_before then
    perform private.keep_change(old.patient_id, old.id, 'before', old.bg_before, old.eaten_at);
  end if;
  if was is not null and private.after_value(new.data) is distinct from was then
    perform private.keep_change(old.patient_id, old.id, 'after', was, private.after_time(old.data, old.eaten_at));
  end if;
  return null;
end $$;
create trigger keep_glucose after update on public.meals for each row execute function private.keep_glucose();

create function private.keep_insulin() returns trigger language plpgsql security definer set search_path = '' as $$
declare was numeric := coalesce(old.meal_units, 0) + coalesce(old.correction_units, 0);
begin
  if tg_op = 'UPDATE' then
    if coalesce(new.meal_units, 0) + coalesce(new.correction_units, 0) = was and new.given_at = old.given_at then return null; end if;
  elsif not exists (select 1 from public.patients where id = old.patient_id) then
    return null; -- the whole diary is being deleted
  end if;
  perform private.keep_change(old.patient_id, old.meal_id, 'insulin', was, old.given_at);
  return null;
end $$;
create trigger keep_insulin after update or delete on public.insulin_logs for each row execute function private.keep_insulin();

-- Deleting ----------------------------------------------------------------------

alter table public.meals add column deleted_at timestamptz;
revoke delete on public.meals from authenticated;
drop policy "adults delete, a child only what they added" on public.meals;
drop policy "members read" on public.meals;
create policy "members read" on public.meals for select to authenticated using (deleted_at is null and private.role_in(patient_id) is not null);
drop policy "members update" on public.meals;
create policy "members update" on public.meals for update to authenticated
  using (deleted_at is null and (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and not private.insulin_logged(patient_id, id))))
  with check (private.role_in(patient_id) is not null);

create function public.delete_meal(p_patient uuid, p_meal text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; adult boolean := private.is_adult(p_patient); after_was numeric;
begin
  if private.role_in(p_patient) is null then raise exception 'not_allowed'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal and deleted_at is null for update;
  if not found then return; end if;
  if not adult and (m.created_by is distinct from auth.uid() or private.insulin_logged(p_patient, p_meal)) then raise exception 'not_allowed'; end if;
  after_was := private.after_value(m.data);
  if m.bg_before < 70 then perform private.keep_change(p_patient, p_meal, 'before', m.bg_before, m.eaten_at); end if;
  if after_was < 70 then perform private.keep_change(p_patient, p_meal, 'after', after_was, private.after_time(m.data, m.eaten_at)); end if;
  if private.insulin_logged(p_patient, p_meal)
    or exists (select 1 from public.dose_approvals where patient_id = p_patient and meal_id = p_meal)
    or exists (select 1 from public.meal_changes where patient_id = p_patient and meal_id = p_meal) then
    update public.dose_approvals set revoked_at = now() where patient_id = p_patient and meal_id = p_meal and revoked_at is null;
    delete from public.meal_photos where patient_id = p_patient and meal_id = p_meal;
    update public.meals set deleted_at = now() where patient_id = p_patient and id = p_meal;
  else
    delete from public.meals where patient_id = p_patient and id = p_meal;
  end if;
end $$;

-- A photo belongs to its meal: once insulin is logged, a child's phone can't change it either.
drop policy "members add" on public.meal_photos;
drop policy "members update" on public.meal_photos;
create policy "members add" on public.meal_photos for insert to authenticated
  with check (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and not private.insulin_logged(patient_id, meal_id)));
create policy "members update" on public.meal_photos for update to authenticated
  using (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and not private.insulin_logged(patient_id, meal_id)))
  with check (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and not private.insulin_logged(patient_id, meal_id)));

-- Lows --------------------------------------------------------------------------

-- The same rule as currentLow() in src/domain/mealLoop.ts. Sensor readings are not on the server yet.
create function private.standing_low(p uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with live as (
    select m.*, a.approved_at from public.meals m
    left join public.dose_approvals a on a.patient_id = m.patient_id and a.meal_id = m.id and a.revoked_at is null
    where m.patient_id = p and m.deleted_at is null and m.eaten_at > now() - interval '2 days'
  ), typed as (
    select coalesce(approved_at, eaten_at) as at, bg_before as mgdl from live where bg_before is not null
    union all
    select private.after_time(data, eaten_at), private.after_value(data) from live where private.after_value(data) is not null and data ->> 'bgAfterAt' is not null
  ), newest as (
    select mgdl from typed where at between now() - interval '15 minutes' and now() + interval '1 minute' order by at desc limit 1
  ), replaced as (
    -- A low that a child's phone replaced, erased or deleted. It stands until an adult measures again.
    select c.value as mgdl from public.meal_changes c
    where c.patient_id = p and c.what <> 'insulin' and c.value < 70 and not c.by_adult
      and c.changed_at > now() - interval '15 minutes' and c.happened_at > now() - interval '1 hour'
      and c.settled_at is null
  )
  select min(mgdl) from (select mgdl from newest union all select mgdl from replaced) x where mgdl < 70
$$;

drop function public.approve_dose(uuid, text, numeric, numeric, numeric, numeric);
-- p_rechecked: the adult saw the low on the screen, and p_bg is a new measurement they typed after it.
create function public.approve_dose(p_patient uuid, p_meal text, p_units numeric, p_carbs numeric, p_calculated numeric, p_bg numeric, p_rechecked boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; cap numeric;
begin
  if not private.is_adult(p_patient) then raise exception 'not_allowed'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal and deleted_at is null for update;
  if not found then raise exception 'no_meal'; end if;
  if private.insulin_logged(p_patient, p_meal) then raise exception 'already_given'; end if;
  -- The adult must be looking at the same carbs that are stored now.
  if p_carbs is null or abs(m.total_carbs - p_carbs) >= 0.05 then raise exception 'meal_changed'; end if;
  if coalesce(p_bg, m.bg_before) < 70 then raise exception 'low'; end if;
  if private.standing_low(p_patient) is not null and not (coalesce(p_rechecked, false) and p_bg is not null) then raise exception 'low_recent'; end if;
  select (data ->> 'maxDose')::numeric into cap from public.patient_settings where patient_id = p_patient;
  if p_units is null or p_units < 0 or p_units > coalesce(cap, 30) then raise exception 'over_max'; end if;
  update public.dose_approvals set revoked_at = now() where patient_id = p_patient and meal_id = p_meal and revoked_at is null;
  insert into public.dose_approvals (patient_id, meal_id, units, carbs, calculated, approved_by) values (p_patient, p_meal, p_units, p_carbs, p_calculated, auth.uid());
  if p_bg is not null then
    if p_rechecked then update public.meal_changes set settled_at = now() where patient_id = p_patient and settled_at is null and what <> 'insulin'; end if;
    update public.meals set bg_before = p_bg, data = data || jsonb_build_object('bgBefore', p_bg) where patient_id = p_patient and id = p_meal;
  end if;
end $$;

-- People --------------------------------------------------------------------------

create or replace function public.remove_member(p_patient uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare opener uuid; target text;
begin
  if private.role_in(p_patient) is null then raise exception 'not_allowed'; end if;
  select owner_id into opener from public.patients where id = p_patient;
  select role into target from public.members where patient_id = p_patient and user_id = p_user;
  if p_user = opener and private.is_adult(p_patient) then raise exception 'owner'; end if;
  -- Anyone may leave. Any adult may disconnect a child's phone. Only the opener may remove another adult.
  if p_user <> auth.uid() and auth.uid() <> opener and not (private.is_adult(p_patient) and target = 'child') then raise exception 'not_allowed'; end if;
  delete from public.members where patient_id = p_patient and user_id = p_user;
end $$;

revoke all on function private.keep_change(uuid, text, text, numeric, timestamptz), private.keep_glucose(), private.keep_insulin(),
  private.after_value(jsonb), private.after_time(jsonb, timestamptz), private.standing_low(uuid) from public;
revoke all on function public.delete_meal(uuid, text), public.approve_dose(uuid, text, numeric, numeric, numeric, numeric, boolean) from public, anon;
grant execute on function public.delete_meal(uuid, text), public.approve_dose(uuid, text, numeric, numeric, numeric, numeric, boolean) to authenticated;
