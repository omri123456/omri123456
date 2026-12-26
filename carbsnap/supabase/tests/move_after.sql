-- After 0003: the same people see the same diaries, with the same rights, and nothing was lost.
do $$
declare got text; want text; mom constant uuid := '00000000-0000-4000-8000-000000000001'; dad constant uuid := '00000000-0000-4000-8000-000000000002'; kid constant uuid := '00000000-0000-4000-8000-000000000003'; a constant uuid := '10000000-0000-4000-8000-000000000001';
begin
  select string_agg(right(patient_id::text, 1) || right(user_id::text, 1) || preset || label || starts_at::date, ' ' order by starts_at) into got from public.access_grants where revoked_at is null;
  want := '11parent2026-01-01 12parentאבא2026-01-02 13child2026-01-03 21parent2026-01-04 32self2026-01-05';
  if got is distinct from want then raise exception 'access: % instead of %', got, want; end if;
  if (select count(*) from public.families) <> 2 or (select count(distinct family_id) from public.patients where owner_id = mom) <> 1 then raise exception 'families'; end if;
  if (select string_agg(right(user_id::text, 1) || manages, ' ' order by user_id, joined_at) from public.family_members) <> '1true 2true 2true' then raise exception 'family members'; end if;
  if (select string_agg(kind, ' ' order by id) from public.patients) <> 'child child adult' then raise exception 'kinds'; end if;
  if (select count(*) from public.meals) <> 1 or (select meal_units from public.insulin_logs) <> 4 or (select count(*) from public.patient_settings) <> 3 or (select given_by from public.consents) <> mom then raise exception 'records'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', dad)::text, true), set_config('request.jwt.claim.sub', dad::text, true);
  if not private.can(a, 'care.approve') or private.can('10000000-0000-4000-8000-000000000002', 'journal.view') then raise exception 'the second parent'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', kid)::text, true), set_config('request.jwt.claim.sub', kid::text, true);
  if not private.can(a, 'care.log_given') or private.can(a, 'care.approve') or private.can(a, 'settings.view') then raise exception 'the child'; end if;
  raise notice 'moved: ok';
end $$;
