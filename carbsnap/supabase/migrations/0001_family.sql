-- CarbSnap: shared diary for a person with diabetes, their parents and their phones.
--
-- Rules the database itself enforces, whatever the app sends:
--   * Only members of a patient can read anything about them.
--   * A child's phone can log food. It can't approve a dose, change settings or invite anyone.
--   * Insulin can be logged from a child's phone only for a dose an adult approved, unchanged, in the last hour.
--   * Children sign in without an email or a name, using a one-time code from a parent.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Tables --------------------------------------------------------------------

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  display_name text not null default '' check (char_length(display_name) <= 60),
  owner_id uuid not null references auth.users (id) on delete cascade,
  clinic jsonb,
  -- Goes up on every change below, so a phone can ask "anything new?" with one tiny request.
  rev bigint not null default 1,
  created_at timestamptz not null default now()
);

create table public.members (
  patient_id uuid not null references public.patients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('guardian', 'self', 'child')),
  label text not null default '' check (char_length(label) <= 60),
  joined_at timestamptz not null default now(),
  primary key (patient_id, user_id)
);
create index members_user on public.members (user_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('self', 'guardian_for_minor')),
  version text not null,
  given_at timestamptz not null default now()
);
create index consents_patient on public.consents (patient_id);

create table public.patient_settings (
  patient_id uuid primary key references public.patients (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 20000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint plausible_max_dose check (data ->> 'maxDose' is null or (data ->> 'maxDose')::numeric between 0.5 and 30)
);

create table public.meals (
  patient_id uuid not null references public.patients (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  eaten_at timestamptz not null,
  total_carbs numeric not null check (total_carbs between 0 and 2000),
  bg_before numeric check (bg_before between 10 and 1000),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 60000),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (patient_id, id)
);
create index meals_recent on public.meals (patient_id, eaten_at desc);

create table public.meal_photos (
  patient_id uuid not null,
  meal_id text not null,
  data text not null check (data like 'data:image/%' and char_length(data) <= 600000),
  primary key (patient_id, meal_id),
  foreign key (patient_id, meal_id) references public.meals (patient_id, id) on delete cascade
);

-- History is kept: a new approval replaces the last one by revoking it, never by overwriting it.
create table public.dose_approvals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null,
  meal_id text not null,
  units numeric not null check (units between 0 and 30),
  carbs numeric not null,
  calculated numeric,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (patient_id, meal_id) references public.meals (patient_id, id) on delete cascade
);
create unique index one_live_approval on public.dose_approvals (patient_id, meal_id) where revoked_at is null;

create table public.insulin_logs (
  patient_id uuid not null,
  meal_id text not null,
  meal_units numeric check (meal_units between 0 and 60),
  correction_units numeric check (correction_units between 0 and 60),
  given_at timestamptz not null,
  approval_id uuid references public.dose_approvals (id) on delete set null,
  logged_by uuid references auth.users (id) on delete set null,
  logged_at timestamptz not null default now(),
  -- One row per meal, so two phones can't log the same injection twice.
  primary key (patient_id, meal_id),
  foreign key (patient_id, meal_id) references public.meals (patient_id, id) on delete cascade
);

-- Foods and meals the family saved for next time.
create table public.saved_items (
  patient_id uuid not null references public.patients (id) on delete cascade,
  kind text not null check (kind in ('food', 'meal')),
  id text not null check (char_length(id) between 1 and 64),
  data jsonb not null check (pg_column_size(data) < 60000),
  primary key (patient_id, kind, id)
);

-- Join codes are stored hashed. Attempts are counted so codes can't be guessed.
create table private.invites (
  code_hash bytea primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  role text not null check (role in ('guardian', 'child')),
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table private.join_attempts (user_id uuid not null, at timestamptz not null default now());
create index join_attempts_user on private.join_attempts (user_id, at);

-- Who is asking ---------------------------------------------------------------

create function private.role_in(p uuid) returns text
language sql stable security definer set search_path = '' as
$$ select role from public.members where patient_id = p and user_id = (select auth.uid()) $$;

create function private.is_adult(p uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.role_in(p) in ('guardian', 'self'), false) $$;

create function private.is_anonymous() returns boolean
language sql stable set search_path = '' as
$$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;

create function private.insulin_logged(p uuid, m text) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.insulin_logs where patient_id = p and meal_id = m) $$;

revoke all on all functions in schema private from public;
grant execute on function private.role_in(uuid), private.is_adult(uuid), private.is_anonymous(), private.insulin_logged(uuid, text) to authenticated;

-- Row level security ------------------------------------------------------------

alter table public.patients enable row level security;
alter table public.members enable row level security;
alter table public.consents enable row level security;
alter table public.patient_settings enable row level security;
alter table public.meals enable row level security;
alter table public.meal_photos enable row level security;
alter table public.dose_approvals enable row level security;
alter table public.insulin_logs enable row level security;
alter table public.saved_items enable row level security;
alter table private.invites enable row level security;
alter table private.join_attempts enable row level security;

-- Supabase grants everything on new public tables by default. Start from nothing instead.
revoke all on public.patients, public.members, public.consents, public.patient_settings, public.meals, public.meal_photos,
  public.dose_approvals, public.insulin_logs, public.saved_items from anon, authenticated;
grant select on public.patients, public.members, public.consents, public.patient_settings, public.meals, public.meal_photos,
  public.dose_approvals, public.insulin_logs, public.saved_items to authenticated;
grant update (display_name, clinic) on public.patients to authenticated;
grant insert (patient_id, data), update (patient_id, data) on public.patient_settings to authenticated;
grant insert (patient_id, id, eaten_at, total_carbs, bg_before, data), update (patient_id, id, eaten_at, total_carbs, bg_before, data), delete on public.meals to authenticated;
grant insert, update, delete on public.meal_photos, public.saved_items to authenticated;

create policy "members read" on public.patients for select to authenticated using (private.role_in(id) is not null);
create policy "adults update" on public.patients for update to authenticated using (private.is_adult(id)) with check (private.is_adult(id));

create policy "members read" on public.members for select to authenticated using (private.role_in(patient_id) is not null);
create policy "adults read" on public.consents for select to authenticated using (private.is_adult(patient_id));

create policy "members read" on public.patient_settings for select to authenticated using (private.role_in(patient_id) is not null);
create policy "adults add" on public.patient_settings for insert to authenticated with check (private.is_adult(patient_id));
create policy "adults update" on public.patient_settings for update to authenticated using (private.is_adult(patient_id)) with check (private.is_adult(patient_id));

-- Once insulin is logged for a meal, only an adult can change it.
create policy "members read" on public.meals for select to authenticated using (private.role_in(patient_id) is not null);
create policy "members add" on public.meals for insert to authenticated with check (private.role_in(patient_id) is not null);
create policy "members update" on public.meals for update to authenticated
  using (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and not private.insulin_logged(patient_id, id)))
  with check (private.role_in(patient_id) is not null);
create policy "adults delete, a child only what they added" on public.meals for delete to authenticated
  using (private.is_adult(patient_id) or (private.role_in(patient_id) = 'child' and created_by = (select auth.uid()) and not private.insulin_logged(patient_id, id)));

create policy "members read" on public.meal_photos for select to authenticated using (private.role_in(patient_id) is not null);
create policy "members add" on public.meal_photos for insert to authenticated with check (private.role_in(patient_id) is not null);
create policy "members update" on public.meal_photos for update to authenticated using (private.role_in(patient_id) is not null) with check (private.role_in(patient_id) is not null);
create policy "adults delete" on public.meal_photos for delete to authenticated using (private.is_adult(patient_id));

create policy "members read" on public.saved_items for select to authenticated using (private.role_in(patient_id) is not null);
create policy "adults add" on public.saved_items for insert to authenticated with check (private.is_adult(patient_id));
create policy "adults update" on public.saved_items for update to authenticated using (private.is_adult(patient_id)) with check (private.is_adult(patient_id));
create policy "adults delete" on public.saved_items for delete to authenticated using (private.is_adult(patient_id));

-- No write policies on purpose: these change only through the functions below.
create policy "members read" on public.dose_approvals for select to authenticated using (private.role_in(patient_id) is not null);
create policy "members read" on public.insulin_logs for select to authenticated using (private.role_in(patient_id) is not null);

-- Bookkeeping -----------------------------------------------------------------

create function private.stamp_meal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); else new.created_by := old.created_by; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger stamp before insert or update on public.meals for each row execute function private.stamp_meal();

create function private.stamp_settings() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger stamp before insert or update on public.patient_settings for each row execute function private.stamp_settings();

create function private.bump() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.patients set rev = rev + 1 where id = coalesce(new.patient_id, old.patient_id);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['members', 'patient_settings', 'meals', 'meal_photos', 'dose_approvals', 'insulin_logs', 'saved_items'] loop
    execute format('create trigger bump after insert or update or delete on public.%I for each row execute function private.bump()', t);
  end loop;
end $$;
create function private.bump_self() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.rev = old.rev then new.rev := old.rev + 1; end if;
  return new;
end $$;
create trigger bump before update on public.patients for each row execute function private.bump_self();

-- Actions ---------------------------------------------------------------------
-- Refusals raise P0001 with a short code the app translates.

create function public.create_patient(p_name text, p_role text, p_settings jsonb, p_consent text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; uid uuid := auth.uid();
begin
  if uid is null or private.is_anonymous() then raise exception 'not_allowed'; end if;
  if p_role is null or p_role not in ('guardian', 'self') then raise exception 'bad_role'; end if;
  if coalesce(p_consent, '') = '' then raise exception 'consent_needed'; end if;
  if (select count(*) from public.patients where owner_id = uid) >= 8 then raise exception 'too_many'; end if;
  insert into public.patients (display_name, owner_id) values (coalesce(trim(p_name), ''), uid) returning id into pid;
  insert into public.members (patient_id, user_id, role) values (pid, uid, p_role);
  insert into public.consents (patient_id, user_id, kind, version)
    values (pid, uid, case p_role when 'guardian' then 'guardian_for_minor' else 'self' end, p_consent);
  insert into public.patient_settings (patient_id, data) values (pid, p_settings);
  return pid;
end $$;

create function private.code_hash(p_code text) returns bytea language sql immutable set search_path = '' as
$$ select sha256(convert_to(upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), 'UTF8')) $$;

-- Eight characters from 32 that are hard to confuse (no 0, 1, I, O), good once, for 15 minutes.
create function public.create_invite(p_patient uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; bytes bytea; code text := ''; until timestamptz := now() + interval '15 minutes';
begin
  if not private.is_adult(p_patient) then raise exception 'not_allowed'; end if;
  if p_role is null or p_role not in ('guardian', 'child') then raise exception 'bad_role'; end if;
  bytes := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  for i in 0..7 loop code := code || substr(alphabet, (get_byte(bytes, i) & 31) + 1, 1); end loop;
  delete from private.invites where (patient_id = p_patient and role = p_role and used_at is null) or expires_at < now() - interval '1 day';
  insert into private.invites (code_hash, patient_id, role, created_by, expires_at) values (private.code_hash(code), p_patient, p_role, auth.uid(), until);
  return jsonb_build_object('code', code, 'expires_at', until);
end $$;

-- Returns an error instead of raising one, so that the failed attempt stays counted.
create function public.join_patient(p_code text, p_label text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv private.invites; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_allowed'; end if;
  delete from private.join_attempts where at < now() - interval '1 day';
  if (select count(*) from private.join_attempts where user_id = uid and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into private.join_attempts (user_id) values (uid);
  select * into inv from private.invites where code_hash = private.code_hash(p_code) and used_at is null and expires_at > now() for update;
  if not found then return jsonb_build_object('error', 'bad_code'); end if;
  if inv.role = 'guardian' and private.is_anonymous() then return jsonb_build_object('error', 'sign_in_first'); end if;
  if exists (select 1 from public.members where patient_id = inv.patient_id and user_id = uid) then return jsonb_build_object('error', 'already'); end if;
  insert into public.members (patient_id, user_id, role, label) values (inv.patient_id, uid, inv.role, coalesce(trim(p_label), ''));
  update private.invites set used_at = now() where code_hash = inv.code_hash;
  return jsonb_build_object('patient_id', inv.patient_id, 'role', inv.role);
end $$;

create function public.remove_member(p_patient uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_adult(p_patient) or p_user = auth.uid()) or private.role_in(p_patient) is null then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.patients where id = p_patient and owner_id = p_user) then raise exception 'owner'; end if;
  delete from public.members where patient_id = p_patient and user_id = p_user;
end $$;

create function public.approve_dose(p_patient uuid, p_meal text, p_units numeric, p_carbs numeric, p_calculated numeric, p_bg numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; cap numeric;
begin
  if not private.is_adult(p_patient) then raise exception 'not_allowed'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal for update;
  if not found then raise exception 'no_meal'; end if;
  if private.insulin_logged(p_patient, p_meal) then raise exception 'already_given'; end if;
  -- The adult must be looking at the same carbs that are stored now.
  if p_carbs is null or abs(m.total_carbs - p_carbs) >= 0.05 then raise exception 'meal_changed'; end if;
  if coalesce(p_bg, m.bg_before) < 70 then raise exception 'low'; end if;
  select (data ->> 'maxDose')::numeric into cap from public.patient_settings where patient_id = p_patient;
  if p_units is null or p_units < 0 or p_units > coalesce(cap, 30) then raise exception 'over_max'; end if;
  update public.dose_approvals set revoked_at = now() where patient_id = p_patient and meal_id = p_meal and revoked_at is null;
  insert into public.dose_approvals (patient_id, meal_id, units, carbs, calculated, approved_by) values (p_patient, p_meal, p_units, p_carbs, p_calculated, auth.uid());
  if p_bg is not null then
    update public.meals set bg_before = p_bg, data = data || jsonb_build_object('bgBefore', p_bg) where patient_id = p_patient and id = p_meal;
  end if;
end $$;

create function public.revoke_dose(p_patient uuid, p_meal text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_adult(p_patient) then raise exception 'not_allowed'; end if;
  perform 1 from public.meals where patient_id = p_patient and id = p_meal for update;
  if private.insulin_logged(p_patient, p_meal) then raise exception 'already_given'; end if;
  update public.dose_approvals set revoked_at = now() where patient_id = p_patient and meal_id = p_meal and revoked_at is null;
end $$;

-- "I injected", from any phone. p_at is when it happened: a phone that was offline reports it later.
create function public.log_given(p_patient uuid, p_meal text, p_units numeric, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; a public.dose_approvals; logged public.insulin_logs;
begin
  if private.role_in(p_patient) is null then raise exception 'not_allowed'; end if;
  if p_at is null or p_at > now() + interval '2 minutes' or p_at < now() - interval '1 day' then raise exception 'bad_time'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal for update;
  if not found then raise exception 'no_meal'; end if;
  select * into logged from public.insulin_logs where patient_id = p_patient and meal_id = p_meal;
  if found then
    if coalesce(logged.meal_units, 0) + coalesce(logged.correction_units, 0) = p_units then return; end if; -- the same injection from the other phone
    raise exception 'already_given';
  end if;
  -- The approval that was in force when it was injected.
  select * into a from public.dose_approvals
    where patient_id = p_patient and meal_id = p_meal and units = p_units
      and approved_at - interval '2 minutes' <= p_at and p_at <= approved_at + interval '62 minutes'
      and (revoked_at is null or revoked_at > p_at)
    order by approved_at desc limit 1;
  if not found then raise exception 'not_approved'; end if;
  if abs(m.total_carbs - a.carbs) >= 0.05 and m.updated_at < p_at then raise exception 'meal_changed'; end if;
  insert into public.insulin_logs (patient_id, meal_id, meal_units, given_at, approval_id, logged_by) values (p_patient, p_meal, p_units, p_at, a.id, auth.uid());
end $$;

-- An adult writes down, corrects or clears what was actually injected.
create function public.log_insulin(p_patient uuid, p_meal text, p_meal_units numeric, p_correction_units numeric, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_adult(p_patient) then raise exception 'not_allowed'; end if;
  if p_meal_units is null and p_correction_units is null then
    delete from public.insulin_logs where patient_id = p_patient and meal_id = p_meal;
    return;
  end if;
  insert into public.insulin_logs (patient_id, meal_id, meal_units, correction_units, given_at, logged_by)
    values (p_patient, p_meal, p_meal_units, p_correction_units, coalesce(p_at, now()), auth.uid())
  on conflict (patient_id, meal_id) do update
    set meal_units = excluded.meal_units, correction_units = excluded.correction_units, given_at = excluded.given_at, logged_by = excluded.logged_by, logged_at = now();
end $$;

create function public.delete_patient(p_patient uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.patients where id = p_patient and owner_id = auth.uid()) then raise exception 'not_allowed'; end if;
  -- Phones that joined with a code have no other use for their account.
  delete from auth.users u using public.members m
    where m.patient_id = p_patient and m.role = 'child' and u.id = m.user_id and u.is_anonymous
      and not exists (select 1 from public.members o where o.user_id = u.id and o.patient_id <> p_patient);
  delete from public.patients where id = p_patient;
end $$;

-- Deletes the signed-in account, every diary it owns, and its access to the others.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  for p in select id from public.patients where owner_id = auth.uid() loop perform public.delete_patient(p); end loop;
  delete from auth.users where id = auth.uid();
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'create_patient(text, text, jsonb, text)', 'create_invite(uuid, text)', 'join_patient(text, text)', 'remove_member(uuid, uuid)',
    'approve_dose(uuid, text, numeric, numeric, numeric, numeric)', 'revoke_dose(uuid, text)', 'log_given(uuid, text, numeric, timestamptz)',
    'log_insulin(uuid, text, numeric, numeric, timestamptz)', 'delete_patient(uuid)', 'delete_my_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Live updates: one row per patient is enough, because rev changes with everything else.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.patients;
  end if;
end $$;
