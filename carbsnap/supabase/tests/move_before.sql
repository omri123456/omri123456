-- People and meals as they were before 0003_family_access.sql. Loaded after 0002, for a throwaway database only.
insert into auth.users (id, email) select ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'move' || n || '@example.com' from generate_series(1, 4) n;
insert into public.patients (id, display_name, owner_id) values
  ('10000000-0000-4000-8000-000000000001', 'א', '00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', 'ב', '00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000003', '', '00000000-0000-4000-8000-000000000002');
insert into public.members (patient_id, user_id, role, label, joined_at) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'guardian', '', '2026-01-01'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'guardian', 'אבא', '2026-01-02'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'child', '', '2026-01-03'),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'guardian', '', '2026-01-04'),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'self', '', '2026-01-05');
insert into public.consents (patient_id, user_id, kind, version) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'guardian_for_minor', '2026-12-22');
insert into public.patient_settings (patient_id, data) select id, '{"maxDose": 10}' from public.patients;
insert into public.meals (patient_id, id, eaten_at, total_carbs, bg_before, data) values ('10000000-0000-4000-8000-000000000001', 'm1', now(), 60, 110, '{"title": "פסטה"}');
insert into public.insulin_logs (patient_id, meal_id, meal_units, given_at) values ('10000000-0000-4000-8000-000000000001', 'm1', 4, now());
