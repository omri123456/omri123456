-- Families, several children, and access that is given to one person, for one child, right by right.
--
--   * A family gives no access by itself. Access is always to one person's diary, so a caregiver of one child can't see a sibling.
--   * Every rule asks one question: private.can(patient, right). It is true only for access that started, has not expired and was not ended.
--   * Nobody can give a right they don't hold. Medical settings and managing access stay with parents and with an adult patient.
--   * Access is ended, never erased, and every change to it is written in audit_events.
--   * Everyone who joins with an account agrees for themselves. A parent's consent covers the child's phone.

create table public.families (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- May add another child to the family.
  manages boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index family_members_user on public.family_members (user_id);

alter table public.patients
  add column family_id uuid references public.families (id) on delete restrict,
  add column kind text not null default 'child' check (kind in ('child', 'adult'));
create index patients_family on public.patients (family_id);

create table public.permissions (key text primary key);
insert into public.permissions values
  ('journal.view'), ('glucose.view'), ('meals.add'), ('meals.edit_all'), ('care.approve'), ('care.log_given'),
  ('settings.view'), ('settings.edit'), ('access.manage'), ('report.export'), ('alerts.receive');

create table public.access_grants (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  preset text not null check (preset in ('parent', 'caregiver', 'viewer', 'child', 'teen', 'self')),
  label text not null default '' check (char_length(label) <= 60),
  granted_by uuid references auth.users (id) on delete set null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  last_seen_at timestamptz
);
create unique index one_live_grant on public.access_grants (patient_id, user_id) where revoked_at is null;
create index access_grants_user on public.access_grants (user_id) where revoked_at is null;
create table public.access_permissions (
  grant_id uuid not null references public.access_grants (id) on delete cascade,
  permission text not null references public.permissions (key),
  primary key (grant_id, permission)
);

-- Written only by the functions and triggers below. Gone only when the whole diary is deleted.
create table public.audit_events (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  actor uuid references auth.users (id) on delete set null,
  action text not null,
  -- The person it was about, when there is one.
  target uuid references auth.users (id) on delete set null,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_by_patient on public.audit_events (patient_id, at desc);

-- What each kind of access holds. The same lists are in src/domain/access.ts, and a test compares them.
create function private.preset_permissions(p_preset text) returns text[] language sql immutable set search_path = '' as $$
  select case p_preset
    when 'parent' then array['journal.view', 'glucose.view', 'meals.add', 'meals.edit_all', 'care.approve', 'care.log_given', 'settings.view', 'settings.edit', 'access.manage', 'report.export', 'alerts.receive']
    when 'self' then array['journal.view', 'glucose.view', 'meals.add', 'meals.edit_all', 'care.approve', 'care.log_given', 'settings.view', 'settings.edit', 'access.manage', 'report.export', 'alerts.receive']
    when 'caregiver' then array['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'alerts.receive']
    when 'viewer' then array['journal.view']
    when 'child' then array['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'alerts.receive']
    when 'teen' then array['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'settings.view', 'report.export', 'alerts.receive']
  end
$$;

-- Moving what exists ---------------------------------------------------------------

do $$
declare p record; f uuid; was int; now_is int;
begin
  -- One family per person who opened a diary.
  for p in select distinct owner_id from public.patients loop
    insert into public.families (created_by) values (p.owner_id) returning id into f;
    update public.patients set family_id = f where owner_id = p.owner_id;
  end loop;
  update public.patients x set kind = 'adult' where exists (select 1 from public.members m where m.patient_id = x.id and m.role = 'self');

  insert into public.access_grants (patient_id, user_id, preset, label, starts_at)
    select patient_id, user_id, case role when 'guardian' then 'parent' else role end, label, joined_at from public.members;
  insert into public.access_permissions (grant_id, permission) select g.id, unnest(private.preset_permissions(g.preset)) from public.access_grants g;
  insert into public.family_members (family_id, user_id, manages, joined_at)
    select x.family_id, m.user_id, true, min(m.joined_at) from public.members m join public.patients x on x.id = m.patient_id where m.role <> 'child' group by 1, 2;

  select count(*) into was from public.members;
  select count(*) into now_is from public.access_grants g join public.members m using (patient_id, user_id)
    where g.preset = case m.role when 'guardian' then 'parent' else m.role end and g.revoked_at is null;
  if was <> now_is or exists (select 1 from public.patients where family_id is null) then
    raise exception 'the move lost access: % people before, % after', was, now_is;
  end if;
end $$;
alter table public.patients alter column family_id set not null;

-- Who may do what --------------------------------------------------------------------

create view private.live_grants as
  select * from public.access_grants where revoked_at is null and starts_at <= now() and (expires_at is null or expires_at > now());

create function private.can(p uuid, p_right text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.live_grants g join public.access_permissions a on a.grant_id = g.id
    where g.patient_id = p and g.user_id = (select auth.uid()) and a.permission = p_right)
$$;

create function private.my_preset(p uuid) returns text
language sql stable security definer set search_path = '' as
$$ select preset from private.live_grants where patient_id = p and user_id = (select auth.uid()) $$;

/* The person the diary is about always sees who else can see it, and so do those who manage access. */
create function private.sees_people(p uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.my_preset(p) in ('child', 'teen', 'self'), false) or private.can(p, 'access.manage') $$;

/* All meals for those who may edit everything. The child's phones: any meal without insulin. Others: only what they added themselves, without insulin. */
create function private.can_edit_meal(p uuid, m text, p_created_by uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can(p, 'meals.edit_all')
    or (private.can(p, 'meals.add') and not private.insulin_logged(p, m)
      and (p_created_by = (select auth.uid()) or private.my_preset(p) in ('child', 'teen')))
$$;
create function private.can_edit_photo(p uuid, m text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meals x where x.patient_id = p and x.id = m and x.deleted_at is null and private.can_edit_meal(p, m, x.created_by))
$$;

-- New rules on every table -------------------------------------------------------------

drop policy "members read" on public.patients;
drop policy "adults update" on public.patients;
create policy "with access" on public.patients for select to authenticated using (private.can(id, 'journal.view'));
create policy "settings.edit" on public.patients for update to authenticated using (private.can(id, 'settings.edit')) with check (private.can(id, 'settings.edit'));

drop policy "adults read" on public.consents;
create policy "own, or access.manage" on public.consents for select to authenticated using (user_id = (select auth.uid()) or private.can(patient_id, 'access.manage'));

drop policy "members read" on public.patient_settings;
drop policy "adults add" on public.patient_settings;
drop policy "adults update" on public.patient_settings;
create policy "settings.view" on public.patient_settings for select to authenticated using (private.can(patient_id, 'settings.view'));
create policy "settings.edit adds" on public.patient_settings for insert to authenticated with check (private.can(patient_id, 'settings.edit'));
create policy "settings.edit" on public.patient_settings for update to authenticated using (private.can(patient_id, 'settings.edit')) with check (private.can(patient_id, 'settings.edit'));

-- A meal row holds glucose too. Someone who may see only the food reads it through read_profile, without the glucose.
drop policy "members read" on public.meals;
drop policy "members add" on public.meals;
drop policy "members update" on public.meals;
create policy "glucose.view" on public.meals for select to authenticated using (deleted_at is null and private.can(patient_id, 'glucose.view'));
create policy "meals.add" on public.meals for insert to authenticated with check (private.can(patient_id, 'meals.add'));
create policy "may edit" on public.meals for update to authenticated
  using (deleted_at is null and private.can_edit_meal(patient_id, id, created_by)) with check (private.can(patient_id, 'meals.add'));

drop policy "members read" on public.meal_photos;
drop policy "members add" on public.meal_photos;
drop policy "members update" on public.meal_photos;
drop policy "adults delete" on public.meal_photos;
create policy "journal.view" on public.meal_photos for select to authenticated using (private.can(patient_id, 'journal.view'));
create policy "may edit the meal adds" on public.meal_photos for insert to authenticated with check (private.can_edit_photo(patient_id, meal_id));
create policy "may edit the meal" on public.meal_photos for update to authenticated using (private.can_edit_photo(patient_id, meal_id)) with check (private.can_edit_photo(patient_id, meal_id));
create policy "meals.edit_all" on public.meal_photos for delete to authenticated using (private.can(patient_id, 'meals.edit_all'));

drop policy "members read" on public.saved_items;
drop policy "adults add" on public.saved_items;
drop policy "adults update" on public.saved_items;
drop policy "adults delete" on public.saved_items;
create policy "journal.view" on public.saved_items for select to authenticated using (private.can(patient_id, 'journal.view'));
create policy "meals.edit_all adds" on public.saved_items for insert to authenticated with check (private.can(patient_id, 'meals.edit_all'));
create policy "meals.edit_all" on public.saved_items for update to authenticated using (private.can(patient_id, 'meals.edit_all')) with check (private.can(patient_id, 'meals.edit_all'));
create policy "meals.edit_all deletes" on public.saved_items for delete to authenticated using (private.can(patient_id, 'meals.edit_all'));

drop policy "members read" on public.dose_approvals;
drop policy "members read" on public.insulin_logs;
drop policy "members read" on public.meal_changes;
create policy "glucose.view" on public.dose_approvals for select to authenticated using (private.can(patient_id, 'glucose.view'));
create policy "glucose.view" on public.insulin_logs for select to authenticated using (private.can(patient_id, 'glucose.view'));
create policy "glucose.view" on public.meal_changes for select to authenticated using (private.can(patient_id, 'glucose.view'));

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.permissions enable row level security;
alter table public.access_grants enable row level security;
alter table public.access_permissions enable row level security;
alter table public.audit_events enable row level security;
revoke all on public.families, public.family_members, public.permissions, public.access_grants, public.access_permissions, public.audit_events from anon, authenticated;
grant select on public.families, public.family_members, public.access_grants, public.access_permissions, public.audit_events to authenticated;
create policy "own family" on public.families for select to authenticated
  using (exists (select 1 from public.family_members m where m.family_id = id and m.user_id = (select auth.uid())));
create policy "own row" on public.family_members for select to authenticated using (user_id = (select auth.uid()));
create policy "own, or sees people" on public.access_grants for select to authenticated using (user_id = (select auth.uid()) or private.sees_people(patient_id));
create policy "with the grant" on public.access_permissions for select to authenticated using (exists (select 1 from public.access_grants g where g.id = grant_id));
-- The child sees every change to who can see them. Settings and the rest are for those who manage access.
create policy "access.manage, or about access" on public.audit_events for select to authenticated
  using (private.can(patient_id, 'access.manage') or (action like 'access.%' and private.sees_people(patient_id)));

drop table public.members;

-- History --------------------------------------------------------------------------------

create function private.note(p uuid, p_action text, p_target uuid default null, p_before jsonb default null, p_after jsonb default null) returns void
language sql security definer set search_path = '' as
$$ insert into public.audit_events (patient_id, actor, action, target, before, after) values (p, auth.uid(), p_action, p_target, p_before, p_after) $$;

create function private.describe_grant(g public.access_grants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('preset', g.preset, 'label', g.label, 'until', g.expires_at,
    'permissions', (select coalesce(jsonb_agg(permission order by permission), '[]') from public.access_permissions where grant_id = g.id))
$$;

/* Only the values that changed. */
create function private.keep_settings() returns trigger language plpgsql security definer set search_path = '' as $$
declare was jsonb; is_now jsonb;
begin
  select jsonb_object_agg(k, old.data -> k), jsonb_object_agg(k, new.data -> k) into was, is_now
    from (select jsonb_object_keys(old.data || new.data) as k) x where old.data -> k is distinct from new.data -> k;
  if was is not null then perform private.note(new.patient_id, 'settings.changed', null, was, is_now); end if;
  return null;
end $$;
create trigger keep after update on public.patient_settings for each row execute function private.keep_settings();

create function private.keep_name() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.note(new.id, 'profile.renamed', null, jsonb_build_object('name', old.display_name), jsonb_build_object('name', new.display_name));
  return null;
end $$;
create trigger keep_name after update of display_name on public.patients for each row when (old.display_name is distinct from new.display_name) execute function private.keep_name();

create trigger bump after insert or update of revoked_at, expires_at, preset, label on public.access_grants for each row execute function private.bump();

/* A low replaced from any phone that can't approve stands until someone who can approve measures again. */
create or replace function private.keep_change(p uuid, m text, p_what text, p_value numeric, p_at timestamptz) returns void
language sql security definer set search_path = '' as $$
  insert into public.meal_changes (patient_id, meal_id, what, value, happened_at, changed_by, by_adult)
  values (p, m, p_what, p_value, p_at, auth.uid(), private.can(p, 'care.approve'))
$$;

-- Consent ----------------------------------------------------------------------------------

alter table public.consents drop constraint consents_kind_check;
alter table public.consents
  add constraint consents_kind_check check (kind in ('self', 'guardian_for_minor', 'member', 'child_phone')),
  -- storage: keeping the data here. photo_analysis: sending food photos and messages to the recognition service.
  add column scope text not null default 'storage' check (scope in ('storage', 'photo_analysis')),
  add column language text not null default 'he' check (char_length(language) <= 10),
  add column given_by uuid references auth.users (id) on delete set null,
  add column withdrawn_at timestamptz,
  add constraint version_size check (char_length(version) <= 40);
update public.consents set given_by = user_id;
create trigger bump after insert or update on public.consents for each row execute function private.bump();

create function private.photos_allowed(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.consents where patient_id = p and scope = 'photo_analysis' and withdrawn_at is null) $$;

/* For everyone who uses this diary, decided by whoever may change its settings. */
create function public.set_photo_analysis(p_patient uuid, p_on boolean, p_version text, p_language text default 'he') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can(p_patient, 'settings.edit') then raise exception 'not_allowed'; end if;
  if p_on is not true then
    update public.consents set withdrawn_at = now() where patient_id = p_patient and scope = 'photo_analysis' and withdrawn_at is null;
    if found then perform private.note(p_patient, 'consent.withdrawn', null, null, jsonb_build_object('scope', 'photo_analysis')); end if;
  elsif not private.photos_allowed(p_patient) then
    if coalesce(p_version, '') = '' then raise exception 'consent_needed'; end if;
    insert into public.consents (patient_id, user_id, given_by, kind, version, scope, language)
      select p_patient, auth.uid(), auth.uid(), case kind when 'adult' then 'self' else 'guardian_for_minor' end, p_version, 'photo_analysis', p_language from public.patients where id = p_patient;
    perform private.note(p_patient, 'consent.given', null, null, jsonb_build_object('scope', 'photo_analysis', 'version', p_version));
  end if;
end $$;

-- Opening, inviting, joining -----------------------------------------------------------------

/* Adds what a right can't work without. */
create function private.with_needed(p text[]) returns text[] language plpgsql immutable set search_path = '' as $$
begin
  if 'care.approve' = any (p) then p := p || array['care.log_given', 'meals.edit_all']; end if;
  if 'meals.edit_all' = any (p) then p := p || 'meals.add'::text; end if;
  if p && array['meals.add', 'care.log_given', 'report.export'] then p := p || 'glucose.view'::text; end if;
  return array(select distinct unnest(p || 'journal.view'::text) order by 1);
end $$;

/* The rights an invitation or a change may really give. Only a caregiver's and a viewer's can be chosen one by one. */
create function private.allowed_permissions(p_patient uuid, p_preset text, p_asked text[]) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare r text[]; x text;
begin
  if p_preset in ('caregiver', 'viewer') and p_asked is not null then
    r := private.with_needed(p_asked);
    if not r <@ array['journal.view', 'glucose.view', 'meals.add', 'meals.edit_all', 'care.approve', 'care.log_given', 'settings.view', 'report.export', 'alerts.receive'] then
      raise exception 'bad_permission';
    end if;
  else
    r := private.preset_permissions(p_preset);
  end if;
  foreach x in array r loop
    if not private.can(p_patient, x) then raise exception 'not_allowed'; end if;
  end loop;
  return r;
end $$;

create function private.give(p_patient uuid, p_user uuid, p_preset text, p_permissions text[], p_label text, p_until timestamptz, p_by uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  insert into public.access_grants (patient_id, user_id, preset, label, expires_at, granted_by, last_seen_at)
    values (p_patient, p_user, p_preset, left(coalesce(trim(p_label), ''), 60), p_until, p_by, now()) returning id into gid;
  insert into public.access_permissions (grant_id, permission) select gid, unnest(p_permissions);
  return gid;
end $$;

/* Who belongs to a family follows from who has access to someone in it. The child's phones are not people of their own. */
create function private.sync_family(p_patient uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f uuid; n int; leads boolean;
begin
  select family_id into f from public.patients where id = p_patient;
  select count(*), coalesce(bool_or(g.preset in ('parent', 'self')), false) into n, leads
    from private.live_grants g join public.patients x on x.id = g.patient_id
    where x.family_id = f and g.user_id = p_user and g.preset not in ('child', 'teen');
  if n = 0 then
    delete from public.family_members where family_id = f and user_id = p_user;
  else
    insert into public.family_members (family_id, user_id, manages) values (f, p_user, leads)
      on conflict (family_id, user_id) do update set manages = excluded.manages;
  end if;
end $$;

drop function public.create_patient(text, text, jsonb, text);
create function public.create_patient(p_name text, p_role text, p_settings jsonb, p_consent text, p_family uuid default null, p_photos boolean default false, p_language text default 'he') returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; f uuid := p_family; uid uuid := auth.uid(); mine text;
begin
  if uid is null or private.is_anonymous() then raise exception 'not_allowed'; end if;
  if p_role is null or p_role not in ('guardian', 'self') then raise exception 'bad_role'; end if;
  if coalesce(p_consent, '') = '' then raise exception 'consent_needed'; end if;
  if (select count(*) from public.patients where owner_id = uid) >= 8 then raise exception 'too_many_profiles'; end if;
  if f is null then
    insert into public.families (created_by) values (uid) returning id into f;
  elsif not exists (select 1 from public.family_members where family_id = f and user_id = uid and manages) then
    raise exception 'not_allowed';
  end if;
  mine := case p_role when 'guardian' then 'parent' else 'self' end;
  insert into public.patients (display_name, owner_id, family_id, kind)
    values (coalesce(trim(p_name), ''), uid, f, case p_role when 'guardian' then 'child' else 'adult' end) returning id into pid;
  perform private.give(pid, uid, mine, private.preset_permissions(mine), '', null, uid);
  perform private.sync_family(pid, uid);
  insert into public.consents (patient_id, user_id, given_by, kind, version, language)
    values (pid, uid, uid, case p_role when 'guardian' then 'guardian_for_minor' else 'self' end, p_consent, p_language);
  insert into public.patient_settings (patient_id, data) values (pid, p_settings);
  perform private.note(pid, 'profile.created');
  if p_photos then perform public.set_photo_analysis(pid, true, p_consent, p_language); end if;
  return pid;
end $$;

drop function public.create_invite(uuid, text);
drop table private.invites;
create table private.invites (
  code_hash bytea primary key,
  patient_ids uuid[] not null,
  preset text not null check (preset in ('parent', 'caregiver', 'viewer', 'child', 'teen')),
  permissions text[] not null,
  access_until timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table private.invites enable row level security;

create function private.check_until(p_preset text, p_until timestamptz) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_until is not null and (p_preset not in ('caregiver', 'viewer') or p_until <= now() or p_until > now() + interval '2 years') then raise exception 'bad_time'; end if;
end $$;

-- One code can open several children of the family for the same person, with the same rights.
create function public.create_invite(p_patients uuid[], p_preset text, p_permissions text[] default null, p_until timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; bytes bytea; code text := ''; until timestamptz := now() + interval '15 minutes'; p uuid; rights text[];
begin
  p_patients := array(select x from unnest(p_patients) with ordinality u (x, n) where x is not null group by x order by min(n)); -- the first one is the diary that opens
  if p_preset is null or p_preset not in ('parent', 'caregiver', 'viewer', 'child', 'teen') then raise exception 'bad_role'; end if;
  if cardinality(p_patients) not between 1 and 8 or (p_preset in ('child', 'teen') and cardinality(p_patients) > 1) then raise exception 'bad_role'; end if;
  perform private.check_until(p_preset, p_until);
  foreach p in array p_patients loop
    if not private.can(p, 'access.manage') then raise exception 'not_allowed'; end if;
    rights := private.allowed_permissions(p, p_preset, p_permissions);
  end loop;
  bytes := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  for i in 0..7 loop code := code || substr(alphabet, (get_byte(bytes, i) & 31) + 1, 1); end loop;
  delete from private.invites where (created_by = auth.uid() and preset = p_preset and used_at is null) or expires_at < now() - interval '1 day';
  insert into private.invites (code_hash, patient_ids, preset, permissions, access_until, created_by, expires_at)
    values (private.code_hash(code), p_patients, p_preset, rights, p_until, auth.uid(), until);
  foreach p in array p_patients loop
    perform private.note(p, 'access.invited', null, null, jsonb_build_object('preset', p_preset, 'permissions', to_jsonb(rights), 'until', p_until));
  end loop;
  return jsonb_build_object('code', code, 'expires_at', until);
end $$;

-- Returns an error instead of raising one, so that a wrong code stays counted.
-- Without consent it only says what the code would open. The code stays good, so the person can read it and then agree.
drop function public.join_patient(text, text);
create function public.join_patient(p_code text, p_label text default '', p_consent text default null, p_language text default 'he') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv private.invites; uid uuid := auth.uid(); p uuid; have public.access_grants; gid uuid; added uuid[] := '{}'; phone boolean;
begin
  if uid is null then raise exception 'not_allowed'; end if;
  delete from private.join_attempts where at < now() - interval '1 day';
  if (select count(*) from private.join_attempts where user_id = uid and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'too_many');
  end if;
  select * into inv from private.invites where code_hash = private.code_hash(p_code) and used_at is null and expires_at > now() for update;
  if found then
    -- An invitation is worth only what the person who made it may still give.
    inv.patient_ids := array(select g.patient_id from private.live_grants g join public.access_permissions a on a.grant_id = g.id
      where g.user_id = inv.created_by and a.permission = 'access.manage' and g.patient_id = any (inv.patient_ids)
      order by array_position(inv.patient_ids, g.patient_id));
  end if;
  if inv.code_hash is null or cardinality(inv.patient_ids) = 0 or inv.access_until <= now() then
    insert into private.join_attempts (user_id) values (uid);
    return jsonb_build_object('error', 'bad_code');
  end if;
  phone := inv.preset in ('child', 'teen');
  if not phone and private.is_anonymous() then return jsonb_build_object('error', 'sign_in_first'); end if;
  if not phone and coalesce(p_consent, '') = '' then
    return jsonb_build_object('error', 'consent_needed', 'preset', inv.preset, 'permissions', to_jsonb(inv.permissions), 'until', inv.access_until,
      'people', (select jsonb_agg(jsonb_build_object('name', display_name, 'kind', kind) order by created_at) from public.patients where id = any (inv.patient_ids)));
  end if;
  foreach p in array inv.patient_ids loop
    select * into have from public.access_grants where patient_id = p and user_id = uid and revoked_at is null for update;
    if found then
      -- A new code can replace a caregiver's access, never a parent's. Access that ran out makes room for the new one.
      if (have.expires_at is null or have.expires_at > now()) and (have.preset in ('parent', 'self') or have.preset = inv.preset) then continue; end if;
      update public.access_grants set revoked_at = least(now(), coalesce(expires_at, now())) where id = have.id;
    end if;
    gid := private.give(p, uid, inv.preset, inv.permissions, p_label, inv.access_until, inv.created_by);
    perform private.sync_family(p, uid);
    insert into public.consents (patient_id, user_id, given_by, kind, version, language)
      select p, uid, case when phone then inv.created_by else uid end, case when phone then 'child_phone' else 'member' end,
        case when phone then coalesce((select version from public.consents where patient_id = p and scope = 'storage' and user_id in (inv.created_by, x.owner_id) order by given_at desc limit 1), 'unknown') else p_consent end, p_language
      from public.patients x where x.id = p;
    perform private.note(p, 'access.joined', uid, null, (select private.describe_grant(g) from public.access_grants g where g.id = gid));
    added := added || p;
  end loop;
  if cardinality(added) = 0 then return jsonb_build_object('error', 'already'); end if;
  update private.invites set used_at = now() where code_hash = inv.code_hash;
  return jsonb_build_object('patient_id', added[1], 'patient_ids', to_jsonb(added), 'preset', inv.preset);
end $$;

-- Changing and ending -------------------------------------------------------------------------

create function public.change_access(p_grant uuid, p_preset text, p_permissions text[] default null, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.access_grants; was jsonb; rights text[];
begin
  select * into g from public.access_grants where id = p_grant and revoked_at is null for update;
  if not found or not private.can(g.patient_id, 'access.manage') then raise exception 'not_allowed'; end if;
  -- A phone stays a phone and a caregiver stays a caregiver. Parents hold everything, so there is nothing to change.
  if p_preset is null or not ((g.preset in ('caregiver', 'viewer') and p_preset in ('caregiver', 'viewer')) or (g.preset in ('child', 'teen') and p_preset in ('child', 'teen'))) then
    raise exception 'bad_role';
  end if;
  perform private.check_until(p_preset, p_until);
  rights := private.allowed_permissions(g.patient_id, p_preset, p_permissions);
  was := private.describe_grant(g);
  delete from public.access_permissions where grant_id = g.id and permission <> all (rights);
  insert into public.access_permissions (grant_id, permission) select g.id, unnest(rights) on conflict do nothing;
  update public.access_grants set preset = p_preset, expires_at = p_until where id = g.id returning * into g;
  perform private.note(g.patient_id, 'access.changed', g.user_id, was, private.describe_grant(g));
end $$;

-- Anyone may leave. Whoever manages access may end a caregiver's or a child's phone. Only the opener may end another parent's.
create function public.revoke_access(p_grant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.access_grants; opener uuid; leaving boolean;
begin
  select * into g from public.access_grants where id = p_grant and revoked_at is null for update;
  if not found or private.my_preset(g.patient_id) is null then raise exception 'not_allowed'; end if;
  select owner_id into opener from public.patients where id = g.patient_id;
  leaving := g.user_id = auth.uid();
  if not leaving and not private.can(g.patient_id, 'access.manage') then raise exception 'not_allowed'; end if;
  if g.user_id = opener then raise exception 'owner'; end if;
  if not leaving and g.preset in ('parent', 'self') and auth.uid() <> opener then raise exception 'not_allowed'; end if;
  update public.access_grants set revoked_at = now(), revoked_by = auth.uid() where id = g.id;
  update public.consents set withdrawn_at = now() where patient_id = g.patient_id and user_id = g.user_id and scope = 'storage' and withdrawn_at is null;
  perform private.sync_family(g.patient_id, g.user_id);
  perform private.note(g.patient_id, case when leaving then 'access.left' else 'access.ended' end, g.user_id, private.describe_grant(g), null);
end $$;
drop function public.remove_member(uuid, uuid);

-- Reading ----------------------------------------------------------------------------------------

/* Every diary this account can open, and whether something in it needs a look now. */
create function public.my_profiles() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.access_grants set last_seen_at = now() where user_id = auth.uid() and revoked_at is null and coalesce(last_seen_at, '-infinity') < now() - interval '10 minutes';
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.display_name, 'kind', x.kind, 'preset', g.preset, 'rev', x.rev, 'owner', x.owner_id = g.user_id,
      'low', case when s.sees then private.standing_low(x.id) end,
      'waiting', s.sees and exists (
        select 1 from public.meals m where m.patient_id = x.id and m.deleted_at is null and m.total_carbs >= 1 and coalesce(m.bg_before, 100) >= 70
          and m.eaten_at between now() - interval '1 hour' and now() + interval '5 minutes' and not private.insulin_logged(x.id, m.id)
          and not exists (select 1 from public.dose_approvals a where a.patient_id = x.id and a.meal_id = m.id and a.revoked_at is null))
    ) order by x.created_at, x.id), '[]')
    from private.live_grants g join public.patients x on x.id = g.patient_id
      cross join lateral (select private.can(x.id, 'glucose.view') as sees) s
    where g.user_id = auth.uid());
end $$;

/* The whole diary as this person may see it, in one answer. Null without access. */
create function private.profile_for(p uuid, p_all boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare x public.patients; g public.access_grants; rights text[]; food boolean; health boolean; sees boolean; s jsonb; n int := case when p_all then 1000000 else 500 end;
begin
  select * into g from private.live_grants where patient_id = p and user_id = auth.uid();
  if not found then return null; end if;
  rights := array(select permission from public.access_permissions where grant_id = g.id order by 1);
  food := 'journal.view' = any (rights);
  if not food then return null; end if;
  health := 'glucose.view' = any (rights);
  sees := private.sees_people(p);
  select * into x from public.patients where id = p;
  select data into s from public.patient_settings where patient_id = p;
  if not 'settings.view' = any (rights) then
    -- The unit is needed to show a number. The limits are needed only by someone who approves.
    select jsonb_object_agg(key, value) into s from jsonb_each(s)
      where key = 'glucoseUnit' or ('care.approve' = any (rights) and key in ('maxDose', 'doseStep', 'deliveryMethod', 'insulinDurationHours'));
  end if;
  return jsonb_build_object(
    'patient', jsonb_build_object('id', x.id, 'display_name', x.display_name, 'clinic', case when 'report.export' = any (rights) then x.clinic end, 'rev', x.rev, 'owner_id', x.owner_id, 'kind', x.kind, 'family_id', x.family_id),
    'access', jsonb_build_object('grant_id', g.id, 'preset', g.preset, 'permissions', to_jsonb(rights), 'until', g.expires_at),
    'photos', private.photos_allowed(p),
    'settings', s,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('grant_id', l.id, 'user_id', l.user_id, 'preset', l.preset, 'label', l.label, 'joined_at', l.starts_at, 'until', l.expires_at,
        'seen_at', case when 'access.manage' = any (rights) then l.last_seen_at end,
        'permissions', (select jsonb_agg(permission order by permission) from public.access_permissions where grant_id = l.id)) order by l.starts_at), '[]')
      from private.live_grants l where l.patient_id = p and (sees or l.user_id = g.user_id or l.preset in ('parent', 'self'))),
    'meals', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from (
        select id, eaten_at, total_carbs, created_by, case when health then bg_before end as bg_before,
          case when health then data else data - array['bgBefore', 'bgAfter2h', 'bgAfterAt'] end as data
        from public.meals where patient_id = p and deleted_at is null order by eaten_at desc limit n) m),
    'approvals', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from (
        select meal_id, units, carbs, calculated, approved_at from public.dose_approvals where health and patient_id = p and revoked_at is null order by approved_at desc limit n) a),
    'insulin', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from (
        select meal_id, meal_units, correction_units, given_at, logged_by from public.insulin_logs where health and patient_id = p order by given_at desc limit n * 2) i),
    'changes', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from (
        select meal_id, what, value, happened_at, changed_at, changed_by, by_adult, settled_at from public.meal_changes where health and patient_id = p order by changed_at desc limit n) c),
    'saved', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'data', data)), '[]') from public.saved_items where patient_id = p));
end $$;
create function public.read_profile(p_patient uuid) returns jsonb language sql stable security definer set search_path = '' as
$$ select private.profile_for(p_patient, false) $$;

/* Everything this person may see, to keep. The history and the consents go only to those who manage access. */
create function public.export_profile(p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.can(p_patient, 'report.export') then raise exception 'not_allowed'; end if;
  r := private.profile_for(p_patient, true) || jsonb_build_object('exported_at', now());
  if private.can(p_patient, 'access.manage') then
    r := r || jsonb_build_object(
      'history', (select coalesce(jsonb_agg(to_jsonb(e) - 'patient_id' order by e.id), '[]') from public.audit_events e where e.patient_id = p_patient),
      'consents', (select coalesce(jsonb_agg(to_jsonb(c) - 'patient_id' order by c.given_at), '[]') from public.consents c where c.patient_id = p_patient));
  end if;
  perform private.note(p_patient, 'profile.exported');
  return r;
end $$;

-- The checked actions, now by right -----------------------------------------------------------------

create or replace function public.approve_dose(p_patient uuid, p_meal text, p_units numeric, p_carbs numeric, p_calculated numeric, p_bg numeric, p_rechecked boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; cap numeric;
begin
  if not private.can(p_patient, 'care.approve') then raise exception 'not_allowed'; end if;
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

create or replace function public.revoke_dose(p_patient uuid, p_meal text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can(p_patient, 'care.approve') then raise exception 'not_allowed'; end if;
  perform 1 from public.meals where patient_id = p_patient and id = p_meal for update;
  if private.insulin_logged(p_patient, p_meal) then raise exception 'already_given'; end if;
  update public.dose_approvals set revoked_at = now() where patient_id = p_patient and meal_id = p_meal and revoked_at is null;
end $$;

create or replace function public.log_given(p_patient uuid, p_meal text, p_units numeric, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; a public.dose_approvals; logged public.insulin_logs;
begin
  if not private.can(p_patient, 'care.log_given') then raise exception 'not_allowed'; end if;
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

create or replace function public.log_insulin(p_patient uuid, p_meal text, p_meal_units numeric, p_correction_units numeric, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can(p_patient, 'care.approve') then raise exception 'not_allowed'; end if;
  if p_meal_units is null and p_correction_units is null then
    delete from public.insulin_logs where patient_id = p_patient and meal_id = p_meal;
    return;
  end if;
  insert into public.insulin_logs (patient_id, meal_id, meal_units, correction_units, given_at, logged_by)
    values (p_patient, p_meal, p_meal_units, p_correction_units, coalesce(p_at, now()), auth.uid())
  on conflict (patient_id, meal_id) do update
    set meal_units = excluded.meal_units, correction_units = excluded.correction_units, given_at = excluded.given_at, logged_by = excluded.logged_by, logged_at = now();
end $$;

-- Glucose measured after a meal, from someone who may add but not edit. It fills an empty place and never replaces a value.
create function public.log_after(p_patient uuid, p_meal text, p_mgdl numeric, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; was numeric;
begin
  if not private.can(p_patient, 'meals.add') then raise exception 'not_allowed'; end if;
  if p_mgdl is null or p_mgdl not between 20 and 600 then raise exception 'bad_value'; end if;
  if p_at is null or p_at > now() + interval '2 minutes' or p_at < now() - interval '1 day' then raise exception 'bad_time'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal and deleted_at is null for update;
  if not found then raise exception 'no_meal'; end if;
  was := private.after_value(m.data);
  if was = p_mgdl then return; end if;
  if was is not null then raise exception 'already_measured'; end if;
  update public.meals set data = data || jsonb_build_object('bgAfter2h', p_mgdl, 'bgAfterAt', p_at) where patient_id = p_patient and id = p_meal;
end $$;

create or replace function public.delete_meal(p_patient uuid, p_meal text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meals; after_was numeric;
begin
  if not private.can(p_patient, 'meals.add') then raise exception 'not_allowed'; end if;
  select * into m from public.meals where patient_id = p_patient and id = p_meal and deleted_at is null for update;
  if not found then return; end if;
  if not private.can(p_patient, 'meals.edit_all') and (m.created_by is distinct from auth.uid() or private.insulin_logged(p_patient, p_meal)) then raise exception 'not_allowed'; end if;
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

create or replace function public.delete_patient(p_patient uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f uuid; phones uuid[];
begin
  select family_id into f from public.patients where id = p_patient and owner_id = auth.uid();
  if not found then raise exception 'not_allowed'; end if;
  -- Phones that joined with a code have no other use for their account.
  phones := array(select g.user_id from public.access_grants g join auth.users u on u.id = g.user_id
    where g.patient_id = p_patient and u.is_anonymous and not exists (select 1 from public.access_grants o where o.user_id = g.user_id and o.patient_id <> p_patient));
  delete from public.patients where id = p_patient;
  delete from auth.users where id = any (phones);
  if not exists (select 1 from public.patients where family_id = f) then
    delete from public.families where id = f;
  else
    -- Whoever had access only to this child is no longer part of the family.
    delete from public.family_members m where m.family_id = f and not exists (
      select 1 from private.live_grants g join public.patients x on x.id = g.patient_id where x.family_id = f and g.user_id = m.user_id);
  end if;
end $$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare p uuid; g public.access_grants;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  for p in select id from public.patients where owner_id = auth.uid() loop perform public.delete_patient(p); end loop;
  for g in select * from private.live_grants where user_id = auth.uid() loop
    perform private.note(g.patient_id, 'access.left', null, private.describe_grant(g), null);
    update public.patients set rev = rev + 1 where id = g.patient_id;
  end loop;
  delete from auth.users where id = auth.uid();
end $$;

drop function private.is_adult(uuid);
drop function private.role_in(uuid);

-- Nothing in private is callable from outside, except what the rules above ask.
revoke all on all functions in schema private from public;
revoke all on private.live_grants from public;
grant execute on function private.can(uuid, text), private.my_preset(uuid), private.sees_people(uuid), private.can_edit_meal(uuid, text, uuid), private.can_edit_photo(uuid, text) to authenticated;
do $$ declare f text; begin
  foreach f in array array[
    'create_patient(text, text, jsonb, text, uuid, boolean, text)', 'create_invite(uuid[], text, text[], timestamptz)', 'join_patient(text, text, text, text)',
    'change_access(uuid, text, text[], timestamptz)', 'revoke_access(uuid)', 'set_photo_analysis(uuid, boolean, text, text)', 'my_profiles()', 'read_profile(uuid)',
    'export_profile(uuid)', 'log_after(uuid, text, numeric, timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
