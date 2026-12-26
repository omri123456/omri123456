// Runs against a real Supabase project or a local one (npx supabase start). It creates throwaway users and deletes them.
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node --test supabase/tests/
// Never point it at a project with real people's data.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
if (!url || !anon || !service) throw new Error('set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, service, opts);
const emails = [];

async function adult() {
  const email = `t${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
  emails.push(email);
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) throw error;
  const c = createClient(url, anon, opts);
  const r = await c.auth.verifyOtp({ email, token: data.properties.email_otp, type: 'email' });
  if (r.error) throw r.error;
  c.uid = r.data.user.id;
  return c;
}
async function phone() {
  const c = createClient(url, anon, opts);
  const r = await c.auth.signInAnonymously();
  if (r.error) throw r.error;
  c.uid = r.data.user.id;
  return c;
}
const ok = async (p) => {
  const r = await p;
  assert.equal(r.error, null, r.error?.message);
  return r.data;
};
const refused = async (p, code) => {
  const r = await p;
  assert.ok(r.error, 'expected a refusal');
  if (code) assert.match(r.error.message, code);
};
const meal = (pid, id, carbs = 60, extra = {}) => ({ patient_id: pid, id, eaten_at: new Date().toISOString(), total_carbs: carbs, data: { title: 'פסטה' }, ...extra });
const approve = (c, pid, id, units = 5, carbs = 60, bg = null) => c.rpc('approve_dose', { p_patient: pid, p_meal: id, p_units: units, p_carbs: carbs, p_calculated: null, p_bg: bg });
const given = (c, pid, id, units = 5, at = new Date()) => c.rpc('log_given', { p_patient: pid, p_meal: id, p_units: units, p_at: at.toISOString() });

const invite = async (c, pids, preset, permissions = null, until = null) =>
  (await ok(c.rpc('create_invite', { p_patients: [pids].flat(), p_preset: preset, p_permissions: permissions, p_until: until }))).code;
const join = (c, code, label = '') => ok(c.rpc('join_patient', { p_code: code, p_label: label, p_consent: 'test' }));
/** Connects someone and returns their access id. */
async function connect(by, who, pids, preset, permissions = null, until = null) {
  const r = await join(who, await invite(by, pids, preset, permissions, until));
  assert.equal(r.error, undefined, r.error);
  return grantOf(by, who, [pids].flat()[0]);
}
const grantOf = async (by, who, id) => (await ok(by.from('access_grants').select('id').eq('patient_id', id).eq('user_id', who.uid).is('revoked_at', null)))[0]?.id;
const read = (c, id) => ok(c.rpc('read_profile', { p_patient: id }));
const newDiary = (c, extra = {}) => ok(c.rpc('create_patient', { p_name: 'נועם', p_role: 'guardian', p_settings: { maxDose: 10, glucoseUnit: 'mg/dL', isf: 50 }, p_consent: 'test', ...extra }));

let parent, child, stranger, pid;
before(async () => {
  [parent, child, stranger] = await Promise.all([adult(), phone(), adult()]);
  pid = await ok(parent.rpc('create_patient', { p_name: 'נועם', p_role: 'guardian', p_settings: { maxDose: 10 }, p_consent: 'test' }));
  const code = await invite(parent, pid, 'child');
  assert.match(code, /^[2-9A-HJ-NP-Z]{8}$/);
  const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`; // people type it in their own way
  assert.equal((await ok(child.rpc('join_patient', { p_code: typed }))).preset, 'child');
  assert.equal((await join(stranger, code)).error, 'bad_code'); // good once
});
after(async () => {
  for (const c of [parent, stranger]) await c?.rpc('delete_my_account');
});

test('the child logs food, a parent approves, the child marks it as given', async () => {
  await ok(child.from('meals').upsert(meal(pid, 'm1')));
  await refused(given(child, pid, 'm1'), /not_approved/);
  await ok(approve(parent, pid, 'm1', 5, 60, 120));
  const [a] = await ok(child.from('dose_approvals').select().eq('meal_id', 'm1'));
  assert.equal(a.units, 5);
  await refused(given(child, pid, 'm1', 6), /not_approved/); // not another amount
  await ok(given(child, pid, 'm1'));
  await ok(given(parent, pid, 'm1')); // the same injection from the other phone
  const logs = await ok(parent.from('insulin_logs').select().eq('meal_id', 'm1'));
  assert.equal(logs.length, 1);
  assert.equal(logs[0].logged_by, child.uid);
  await refused(approve(parent, pid, 'm1', 3), /already_given/);
});

test('a child can never approve, log freely, change settings, invite or remove', async () => {
  await ok(child.from('meals').upsert(meal(pid, 'm2')));
  await refused(approve(child, pid, 'm2'), /not_allowed/);
  await refused(child.from('dose_approvals').insert({ patient_id: pid, meal_id: 'm2', units: 9, carbs: 60 }));
  await refused(child.from('insulin_logs').insert({ patient_id: pid, meal_id: 'm2', meal_units: 9, given_at: new Date().toISOString() }));
  await refused(child.rpc('log_insulin', { p_patient: pid, p_meal: 'm2', p_meal_units: 9, p_correction_units: null, p_at: null }), /not_allowed/);
  await refused(child.rpc('create_invite', { p_patients: [pid], p_preset: 'parent' }), /not_allowed/);
  await refused(child.rpc('revoke_access', { p_grant: await grantOf(parent, parent, pid) }), /not_allowed/);
  await refused(child.rpc('delete_patient', { p_patient: pid }), /not_allowed/);
  await refused(child.from('access_grants').update({ preset: 'parent' }).eq('user_id', child.uid));
  await refused(child.from('access_permissions').insert({ grant_id: await grantOf(child, child, pid), permission: 'care.approve' }));
  await child.from('patient_settings').update({ data: { maxDose: 30 } }).eq('patient_id', pid);
  await refused(child.from('patient_settings').upsert({ patient_id: pid, data: { maxDose: 30 } }));
  const [s] = await ok(parent.from('patient_settings').select().eq('patient_id', pid));
  assert.equal(s.data.maxDose, 10);
  await child.from('patients').update({ display_name: 'x' }).eq('id', pid);
  assert.equal((await ok(parent.from('patients').select().eq('id', pid)))[0].display_name, 'נועם');
});

test('a child cannot change a meal after its insulin was logged', async () => {
  await child.from('meals').update({ total_carbs: 5 }).eq('id', 'm1');
  await child.from('meals').delete().eq('id', 'm1');
  const [m] = await ok(parent.from('meals').select().eq('id', 'm1'));
  assert.equal(m.total_carbs, 60);
});

test('an approval holds only for the carbs that were approved, within the maximum, and not when low', async () => {
  await ok(child.from('meals').upsert(meal(pid, 'm3')));
  await refused(approve(parent, pid, 'm3', 5, 45), /meal_changed/);
  await refused(approve(parent, pid, 'm3', 12), /over_max/);
  await refused(approve(parent, pid, 'm3', 5, 60, 62), /low/);
  await ok(approve(parent, pid, 'm3'));
  await ok(child.from('meals').upsert(meal(pid, 'm3', 20)));
  await new Promise((r) => setTimeout(r, 50));
  await refused(given(child, pid, 'm3'), /meal_changed/);
  await ok(approve(parent, pid, 'm3', 2, 20));
  await ok(parent.rpc('revoke_dose', { p_patient: pid, p_meal: 'm3' }));
  await refused(given(child, pid, 'm3', 2), /not_approved/);
  await refused(given(child, pid, 'm3', 2, new Date(Date.now() + 3600e3)), /bad_time/);
});

test('an injection reported late by an offline phone is kept, an expired approval is not usable', async () => {
  await ok(child.from('meals').upsert(meal(pid, 'm4')));
  await ok(approve(parent, pid, 'm4'));
  const { data } = await admin.from('dose_approvals').select('id').eq('meal_id', 'm4').single();
  await ok(admin.from('dose_approvals').update({ approved_at: new Date(Date.now() - 90 * 60e3).toISOString() }).eq('id', data.id));
  await refused(given(child, pid, 'm4'), /not_approved/);
  await ok(given(child, pid, 'm4', 5, new Date(Date.now() - 60 * 60e3)));
});

test('a stranger and a signed-out visitor see nothing and change nothing', async () => {
  const visitor = createClient(url, anon, opts);
  for (const t of ['patients', 'families', 'family_members', 'access_grants', 'access_permissions', 'audit_events', 'consents', 'patient_settings', 'meals', 'meal_photos', 'dose_approvals', 'insulin_logs', 'saved_items', 'meal_changes']) {
    assert.deepEqual(await ok(stranger.from(t).select()), [], t);
    await refused(visitor.from(t).select());
  }
  await refused(stranger.from('meals').insert(meal(pid, 'x1')));
  await refused(stranger.from('meal_photos').insert({ patient_id: pid, meal_id: 'm1', data: 'data:image/png;base64,AA' }));
  await refused(approve(stranger, pid, 'm2'), /not_allowed/);
  await refused(given(stranger, pid, 'm2'), /not_allowed/);
  assert.equal(await read(stranger, pid), null);
  assert.deepEqual(await ok(stranger.rpc('my_profiles')), []);
  await refused(stranger.rpc('export_profile', { p_patient: pid }), /not_allowed/);
  await refused(stranger.rpc('set_photo_analysis', { p_patient: pid, p_on: true, p_version: 'v' }), /not_allowed/);
  await refused(stranger.rpc('log_after', { p_patient: pid, p_meal: 'm2', p_mgdl: 100, p_at: new Date().toISOString() }), /not_allowed/);
  await refused(stranger.rpc('create_patient', { p_name: '', p_role: 'guardian', p_settings: {}, p_consent: 'v', p_family: (await ok(parent.from('families').select()))[0].id }), /not_allowed/);
  for (const f of ['my_profiles', 'read_profile', 'create_invite', 'join_patient', 'export_profile', 'revoke_access']) await refused(visitor.rpc(f, {}));
});

test('codes cannot be guessed, and a phone without an account cannot become a parent or open a diary', async () => {
  const p = await phone();
  const code = await invite(parent, pid, 'parent');
  assert.equal((await join(p, code)).error, 'sign_in_first');
  await refused(p.rpc('create_patient', { p_name: 'x', p_role: 'self', p_settings: {}, p_consent: 'v' }), /not_allowed/);
  for (let i = 0; i < 10; i++) await p.rpc('join_patient', { p_code: 'AAAAAAAA' });
  assert.equal((await ok(p.rpc('join_patient', { p_code: 'AAAAAAAA' }))).error, 'too_many');
  assert.equal((await join(stranger, code)).preset, 'parent');
  await refused(stranger.rpc('revoke_access', { p_grant: await grantOf(parent, parent, pid) }), /owner/);
  await refused(stranger.rpc('delete_patient', { p_patient: pid }), /not_allowed/);
  await ok(parent.rpc('revoke_access', { p_grant: await grantOf(parent, stranger, pid) }));
  assert.deepEqual(await ok(stranger.from('meals').select()), []);
});

test('a low cannot be hidden: not by changing it, not by erasing or deleting it, not by another meal', async () => {
  const id = await ok(parent.rpc('create_patient', { p_name: '', p_role: 'guardian', p_settings: { maxDose: 10 }, p_consent: 'test' }));
  const kid = await phone();
  await connect(parent, kid, id, 'child');
  const typed = (m, bg) => ok(kid.from('meals').upsert(meal(id, m, 60, { bg_before: bg })));
  const again = (m, bg) => parent.rpc('approve_dose', { p_patient: id, p_meal: m, p_units: 5, p_carbs: 60, p_calculated: null, p_bg: bg, p_rechecked: true });
  await typed('next', null);
  await typed('low', 60);
  await refused(approve(parent, id, 'next'), /low_recent/); // written with another meal
  await typed('low', 120);
  await refused(approve(parent, id, 'low', 5, 60, 120), /low_recent/); // replaced on the child's phone
  const kept = await ok(parent.from('meal_changes').select().eq('patient_id', id));
  assert.deepEqual(kept.map((c) => [c.what, c.value, c.by_adult, c.changed_by]), [['before', 60, false, kid.uid]]);
  await refused(kid.from('meal_changes').delete().eq('patient_id', id));
  await refused(kid.from('meals').delete().eq('id', 'low'));
  await ok(kid.rpc('delete_meal', { p_patient: id, p_meal: 'low' }));
  assert.deepEqual(await ok(parent.from('meals').select('id').eq('patient_id', id)), [{ id: 'next' }]);
  await refused(approve(parent, id, 'next'), /low_recent/);
  await refused(again('next', null), /low_recent/); // a new measurement needs a number
  await refused(again('next', 65), /low/);
  await ok(again('next', 110)); // an adult measured again
  await ok(parent.rpc('revoke_dose', { p_patient: id, p_meal: 'next' }));
  await ok(approve(parent, id, 'next', 4, 60, 110)); // and it stays settled, also after a change of mind
  await typed('later', 55);
  await ok(parent.from('meals').update({ bg_before: 155 }).eq('patient_id', id).eq('id', 'later')); // an adult fixes a typing mistake
  await ok(approve(parent, id, 'later'));
  await ok(parent.rpc('delete_patient', { p_patient: id }));
  assert.deepEqual(await ok(admin.from('meal_changes').select().eq('patient_id', id)), []);
});

test('insulin that was corrected or whose meal was deleted stays on record', async () => {
  await ok(child.from('meals').upsert(meal(pid, 'h1')));
  await ok(approve(parent, pid, 'h1'));
  await ok(given(child, pid, 'h1'));
  await ok(parent.rpc('log_insulin', { p_patient: pid, p_meal: 'h1', p_meal_units: 3, p_correction_units: null, p_at: new Date().toISOString() }));
  await ok(parent.rpc('log_insulin', { p_patient: pid, p_meal: 'h1', p_meal_units: null, p_correction_units: null, p_at: null }));
  const past = async () => (await ok(child.from('meal_changes').select().eq('meal_id', 'h1').order('id'))).map((c) => [c.what, c.value, c.by_adult]);
  assert.deepEqual(await past(), [['insulin', 5, true], ['insulin', 3, true]]);
  await ok(parent.rpc('log_insulin', { p_patient: pid, p_meal: 'h1', p_meal_units: 4, p_correction_units: null, p_at: new Date().toISOString() }));
  await ok(parent.from('meal_photos').insert({ patient_id: pid, meal_id: 'h1', data: 'data:image/png;base64,AA' }));
  await child.from('meal_photos').update({ data: 'data:image/png;base64,BB' }).eq('meal_id', 'h1');
  assert.equal((await ok(parent.from('meal_photos').select().eq('meal_id', 'h1')))[0].data, 'data:image/png;base64,AA');
  await refused(child.rpc('delete_meal', { p_patient: pid, p_meal: 'h1' }), /not_allowed/);
  await refused(stranger.rpc('delete_meal', { p_patient: pid, p_meal: 'h1' }), /not_allowed/);
  await ok(parent.rpc('delete_meal', { p_patient: pid, p_meal: 'h1' }));
  assert.deepEqual(await ok(parent.from('meals').select().eq('id', 'h1')), []);
  assert.deepEqual(await ok(parent.from('meal_photos').select().eq('meal_id', 'h1')), []);
  assert.equal((await ok(parent.from('insulin_logs').select().eq('meal_id', 'h1')))[0].meal_units, 4);
  await refused(child.from('meals').upsert(meal(pid, 'h1', 5))); // a phone that was offline can't bring it back
  await ok(child.from('meals').upsert(meal(pid, 'h2')));
  await ok(child.rpc('delete_meal', { p_patient: pid, p_meal: 'h2' }));
  assert.deepEqual(await ok(admin.from('meals').select('id').in('id', ['h1', 'h2'])), [{ id: 'h1' }]); // nothing to keep about h2
});

test('only the person who opened the diary can remove another adult', async () => {
  const [mom, dad, kid] = await Promise.all([adult(), adult(), phone()]);
  for (const [who, preset] of [[mom, 'parent'], [dad, 'parent'], [kid, 'child']]) await connect(parent, who, pid, preset);
  const ids = new Map(await Promise.all([mom, dad, kid, parent].map(async (u) => [u, await grantOf(parent, u, pid)])));
  const remove = (c, u) => c.rpc('revoke_access', { p_grant: ids.get(u) });
  await refused(remove(mom, dad), /not_allowed/);
  await refused(remove(kid, mom), /not_allowed/);
  await refused(remove(mom, parent), /owner/);
  await ok(remove(mom, kid));
  await ok(remove(mom, mom));
  await ok(remove(parent, dad));
  assert.deepEqual((await read(parent, pid)).members.map((m) => m.user_id).sort(), [parent.uid, child.uid].sort());
  for (const c of [mom, dad]) await c.rpc('delete_my_account');
});

// Families, several children and single rights -----------------------------------------

const PRESETS = {
  caregiver: ['alerts.receive', 'care.log_given', 'glucose.view', 'journal.view', 'meals.add'],
  viewer: ['journal.view'],
  child: ['alerts.receive', 'care.log_given', 'glucose.view', 'journal.view', 'meals.add'],
  teen: ['alerts.receive', 'care.log_given', 'glucose.view', 'journal.view', 'meals.add', 'report.export', 'settings.view'],
};
/** One attempt for every right. True when the database let it through. */
const TRY = {
  'journal.view': async (c, id) => (await read(c, id))?.meals.length > 0 && (await ok(c.from('patients').select('id').eq('id', id))).length === 1,
  'glucose.view': async (c, id) => (await ok(c.from('meals').select('bg_before').eq('patient_id', id).eq('id', 'fixed')))[0]?.bg_before === 123 && (await read(c, id)).meals.some((m) => m.bg_before === 123),
  'meals.add': async (c, id) => !(await c.from('meals').insert(meal(id, `add-${Math.random()}`))).error,
  'meals.edit_all': async (c, id) => (await ok(c.from('meals').update({ data: { title: `x${Math.random()}` } }).eq('patient_id', id).eq('id', 'fixed').select('id'))).length === 1,
  'care.approve': async (c, id) => !(await approve(c, id, 'fixed')).error,
  'care.log_given': async (c, id) => !/not_allowed/.test((await given(c, id, 'none', 1)).error.message),
  'settings.view': async (c, id) => (await ok(c.from('patient_settings').select().eq('patient_id', id))).length === 1 && (await read(c, id)).settings.isf === 50,
  'settings.edit': async (c, id) => !(await c.from('patient_settings').upsert({ patient_id: id, data: { maxDose: 10, glucoseUnit: 'mg/dL', isf: 50 } })).error && !(await c.rpc('set_photo_analysis', { p_patient: id, p_on: true, p_version: 'v' })).error,
  'access.manage': async (c, id) => !(await c.rpc('create_invite', { p_patients: [id], p_preset: 'viewer' })).error,
  'report.export': async (c, id) => !(await c.rpc('export_profile', { p_patient: id })).error,
};
const held = async (c, id) => {
  const r = [];
  for (const [right, attempt] of Object.entries(TRY)) if (await attempt(c, id)) r.push(right);
  return r.sort();
};
const testable = (rights) => rights.filter((x) => TRY[x]).sort();

test('every right is allowed to whoever holds it, and refused to everyone else', async () => {
  const [mom, sitter, viewer] = await Promise.all([adult(), adult(), adult()]);
  const [kid, teen] = await Promise.all([phone(), phone()]);
  const id = await newDiary(mom);
  await ok(mom.from('meals').insert(meal(id, 'fixed', 60, { bg_before: 123 })));
  for (const [who, preset] of [[sitter, 'caregiver'], [viewer, 'viewer'], [kid, 'child'], [teen, 'teen']]) {
    const g = await connect(mom, who, id, preset);
    assert.deepEqual((await ok(mom.from('access_permissions').select('permission').eq('grant_id', g).order('permission'))).map((x) => x.permission), PRESETS[preset], preset);
  }
  const all = Object.keys(TRY).sort();
  assert.deepEqual(await held(mom, id), all);
  assert.deepEqual(await held(sitter, id), testable(PRESETS.caregiver));
  assert.deepEqual(await held(viewer, id), testable(PRESETS.viewer));
  assert.deepEqual(await held(kid, id), testable(PRESETS.child).concat('meals.edit_all').sort()); // the child's phone may correct any meal without insulin
  assert.deepEqual(await held(teen, id), testable(PRESETS.teen).concat('meals.edit_all').sort());

  // One right at a time, added to a viewer. What it can't work without comes with it.
  const g = await grantOf(mom, viewer, id);
  const needs = { 'glucose.view': [], 'meals.add': ['glucose.view'], 'meals.edit_all': ['meals.add', 'glucose.view'], 'care.log_given': ['glucose.view'], 'care.approve': ['care.log_given', 'meals.edit_all', 'meals.add', 'glucose.view'], 'settings.view': [], 'report.export': ['glucose.view'] };
  for (const [right, also] of Object.entries(needs)) {
    await ok(mom.rpc('change_access', { p_grant: g, p_preset: 'viewer', p_permissions: [right] }));
    assert.deepEqual(await held(viewer, id), ['journal.view', right, ...also].sort(), right);
  }
  for (const right of ['settings.edit', 'access.manage', 'nonsense']) await refused(mom.rpc('change_access', { p_grant: g, p_preset: 'viewer', p_permissions: [right] }), /bad_permission/);
  await ok(mom.rpc('delete_my_account'));
  for (const c of [sitter, viewer]) await ok(c.rpc('delete_my_account'));
});

test('two parents, two children and a grandparent who sees one of them', async () => {
  const [mom, dad, gran] = await Promise.all([adult(), adult(), adult()]);
  const [phoneA, phoneB] = await Promise.all([phone(), phone()]);
  const a = await newDiary(mom, { p_name: 'א' });
  const family = (await ok(mom.from('patients').select('family_id').eq('id', a)))[0].family_id;
  const b = await newDiary(mom, { p_name: 'ב', p_family: family });
  await connect(mom, dad, [a, b], 'parent'); // one code, both children
  const g = await connect(mom, gran, a, 'caregiver');
  await connect(dad, phoneA, a, 'child');
  await connect(mom, phoneB, b, 'child');
  await ok(phoneA.from('meals').insert(meal(a, 'a1', 60, { bg_before: 110 })));
  await ok(phoneB.from('meals').insert(meal(b, 'b1', 30, { bg_before: 55 })));
  await ok(mom.from('meal_photos').insert({ patient_id: b, meal_id: 'b1', data: 'data:image/png;base64,AA' }));

  const names = async (c) => (await ok(c.rpc('my_profiles'))).map((p) => p.name);
  assert.deepEqual(await names(mom), ['א', 'ב']);
  assert.deepEqual(await names(dad), ['א', 'ב']);
  assert.deepEqual(await names(gran), ['א']);
  assert.deepEqual((await ok(dad.rpc('my_profiles'))).map((p) => [p.waiting, p.low]), [[true, null], [false, 55]]); // a low or a waiting meal of the other child is seen
  // Nothing of the sibling, whichever way it is asked for.
  for (const c of [gran, phoneA]) {
    assert.equal(await read(c, b), null);
    for (const t of ['meals', 'meal_photos', 'patient_settings', 'dose_approvals', 'audit_events', 'access_grants', 'consents']) assert.deepEqual(await ok(c.from(t).select().eq('patient_id', b)), [], t);
    await refused(c.from('meals').insert(meal(b, 'x')));
    await refused(approve(c, b, 'b1'), /not_allowed/);
    await refused(given(c, b, 'b1'), /not_allowed/);
    await refused(c.rpc('delete_meal', { p_patient: b, p_meal: 'b1' }), /not_allowed/);
    await refused(c.rpc('export_profile', { p_patient: b }), /not_allowed/);
    await refused(c.rpc('create_invite', { p_patients: [a, b], p_preset: 'viewer' }), /not_allowed/);
  }
  await refused(gran.rpc('create_patient', { p_name: '', p_role: 'guardian', p_settings: {}, p_consent: 'v', p_family: family }), /not_allowed/);

  // A grandparent adds and marks, and never approves or changes what others wrote.
  await ok(gran.from('meals').insert(meal(a, 'g1', 20)));
  await ok(gran.from('meals').upsert(meal(a, 'g1', 25)));
  await refused(gran.from('meals').upsert(meal(a, 'a1', 5)));
  await refused(gran.rpc('delete_meal', { p_patient: a, p_meal: 'a1' }), /not_allowed/);
  await refused(approve(gran, a, 'g1', 2, 25), /not_allowed/);
  await ok(approve(dad, a, 'g1', 2, 25));
  await ok(given(gran, a, 'g1', 2));
  const after = (v) => gran.rpc('log_after', { p_patient: a, p_meal: 'g1', p_mgdl: v, p_at: new Date().toISOString() });
  await refused(after(5), /bad_value/);
  await ok(after(140));
  await refused(after(150), /already_measured/); // fills an empty place, never replaces
  await refused(gran.from('meals').upsert(meal(a, 'g1', 5))); // insulin was logged
  // A low that a caregiver replaced stands, like on a child's phone.
  await ok(gran.from('meals').insert(meal(a, 'g2', 20, { bg_before: 60 })));
  await ok(gran.from('meals').upsert(meal(a, 'g2', 20, { bg_before: 130 })));
  await refused(approve(mom, a, 'g2', 2, 20), /low_recent/);

  // Someone who came for one child sees the parents, not the other caregivers and phones. The child sees everyone.
  assert.deepEqual((await read(gran, a)).members.map((m) => m.preset).sort(), ['caregiver', 'parent', 'parent']);
  assert.deepEqual((await read(phoneA, a)).members.map((m) => m.preset).sort(), ['caregiver', 'child', 'parent', 'parent']);
  assert.equal((await read(gran, a)).settings.isf, undefined); // no medical settings
  assert.equal((await read(phoneA, a)).settings.isf, undefined);
  assert.equal((await read(phoneA, a)).settings.glucoseUnit, 'mg/dL');

  // Ended access is gone on the next request.
  await refused(gran.rpc('revoke_access', { p_grant: await grantOf(mom, phoneA, a) }), /not_allowed/);
  await ok(dad.rpc('revoke_access', { p_grant: g }));
  assert.equal(await read(gran, a), null);
  assert.deepEqual(await ok(gran.from('meals').select()), []);
  await refused(given(gran, a, 'a1'), /not_allowed/);
  assert.deepEqual(await ok(gran.from('family_members').select()), []);

  // Every change to access is in the history, for the parents and for the child. Nobody can edit it.
  const events = async (c) => (await ok(c.from('audit_events').select('action,actor,target').eq('patient_id', a).order('id'))).map((e) => e.action);
  assert.deepEqual(await events(mom), ['profile.created', 'access.invited', 'access.joined', 'access.invited', 'access.joined', 'access.invited', 'access.joined', 'access.ended']);
  assert.deepEqual(await events(phoneA), (await events(mom)).slice(1));
  await refused(mom.from('audit_events').delete().eq('patient_id', a));
  await refused(mom.from('audit_events').insert({ patient_id: a, action: 'x' }));

  // The phone leaves on its own: the parents can see that it did.
  await ok(phoneA.rpc('revoke_access', { p_grant: await grantOf(mom, phoneA, a) }));
  assert.equal((await events(mom)).at(-1), 'access.left');

  // Deleting one child leaves the other.
  await refused(dad.rpc('delete_patient', { p_patient: b }), /not_allowed/);
  await ok(mom.rpc('delete_patient', { p_patient: b }));
  assert.deepEqual(await names(dad), ['א']);
  assert.ok((await admin.auth.admin.getUserById(phoneB.uid)).error);
  await ok(mom.rpc('delete_my_account'));
  assert.deepEqual(await ok(admin.from('families').select().eq('id', family)), []);
  for (const c of [dad, gran]) await ok(c.rpc('delete_my_account'));
});

test('access that ran out is gone, and can be given again', async () => {
  const [mom, sitter] = await Promise.all([adult(), adult()]);
  const id = await newDiary(mom);
  await ok(mom.from('meals').insert(meal(id, 'm')));
  const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  await refused(mom.rpc('create_invite', { p_patients: [id], p_preset: 'caregiver', p_until: soon(-1) }), /bad_time/);
  await refused(mom.rpc('create_invite', { p_patients: [id], p_preset: 'parent', p_until: soon(1) }), /bad_time/);
  const g = await connect(mom, sitter, id, 'caregiver', null, soon(2));
  assert.equal((await read(sitter, id)).meals.length, 1);
  await ok(admin.from('access_grants').update({ expires_at: soon(-0.01) }).eq('id', g));
  assert.equal(await read(sitter, id), null);
  assert.deepEqual(await ok(sitter.rpc('my_profiles')), []);
  assert.deepEqual(await ok(sitter.from('meals').select()), []);
  await refused(sitter.from('meals').insert(meal(id, 'late')));
  await connect(mom, sitter, id, 'caregiver');
  assert.equal((await read(sitter, id)).meals.length, 1);
  // Not started yet counts as nothing too.
  await ok(admin.from('access_grants').update({ starts_at: soon(1) }).eq('user_id', sitter.uid).is('revoked_at', null));
  assert.equal(await read(sitter, id), null);
  await ok(mom.rpc('delete_my_account'));
  await ok(sitter.rpc('delete_my_account'));
});

test('nobody gives what they do not hold, and an invitation dies with the access of whoever made it', async () => {
  const [mom, dad, friend] = await Promise.all([adult(), adult(), adult()]);
  const id = await newDiary(mom);
  const g = await connect(mom, dad, id, 'parent');
  const code = await invite(dad, id, 'parent');
  await refused(mom.rpc('change_access', { p_grant: g, p_preset: 'viewer' }), /bad_role/); // a parent is ended, not quietly narrowed
  await ok(mom.rpc('revoke_access', { p_grant: g }));
  assert.equal((await join(friend, code)).error, 'bad_code');
  const f = await connect(mom, friend, id, 'caregiver', ['care.approve']);
  await refused(friend.rpc('create_invite', { p_patients: [id], p_preset: 'viewer' }), /not_allowed/);
  await refused(friend.rpc('change_access', { p_grant: f, p_preset: 'caregiver', p_permissions: ['settings.view'] }), /not_allowed/);
  await refused(mom.rpc('change_access', { p_grant: f, p_preset: 'parent' }), /bad_role/);
  // Approving comes with its limits, not with the medical settings.
  assert.deepEqual((await read(friend, id)).settings, { maxDose: 10, glucoseUnit: 'mg/dL' });
  await ok(mom.from('meals').insert(meal(id, 'm')));
  await ok(approve(friend, id, 'm'));
  await refused(approve(friend, id, 'm', 11), /over_max/);
  await ok(mom.rpc('change_access', { p_grant: f, p_preset: 'caregiver' }));
  await refused(approve(friend, id, 'm'), /not_allowed/);
  // A caregiver can become a parent with a new code, and a parent's access is not replaced by a smaller one.
  await connect(mom, friend, id, 'parent');
  assert.equal((await join(friend, await invite(mom, id, 'viewer'))).error, 'already');
  await ok(mom.rpc('delete_my_account'));
  for (const c of [dad, friend]) await ok(c.rpc('delete_my_account'));
});

test('each person agrees for themselves, and photos are sent only while a parent agrees', async () => {
  const [mom, dad] = await Promise.all([adult(), adult()]);
  const kid = await phone();
  const id = await newDiary(mom, { p_photos: true });
  const code = await invite(mom, id, 'caregiver');
  const first = await ok(dad.rpc('join_patient', { p_code: code }));
  assert.equal(first.error, 'consent_needed');
  assert.deepEqual([first.preset, first.permissions.sort(), first.people], ['caregiver', PRESETS.caregiver, [{ name: 'נועם', kind: 'child' }]]);
  assert.equal(await read(dad, id), null); // reading what the code opens opens nothing
  assert.equal((await join(dad, code)).preset, 'caregiver');
  await connect(mom, kid, id, 'child');
  const rows = await ok(mom.from('consents').select().eq('patient_id', id).order('given_at'));
  assert.deepEqual(rows.map((c) => [c.kind, c.scope, c.user_id, c.given_by]).sort(), [
    ['guardian_for_minor', 'storage', mom.uid, mom.uid], ['guardian_for_minor', 'photo_analysis', mom.uid, mom.uid], ['member', 'storage', dad.uid, dad.uid], ['child_phone', 'storage', kid.uid, mom.uid]].sort());
  assert.deepEqual((await ok(dad.from('consents').select())).map((c) => c.user_id), [dad.uid]);
  const photos = async () => (await read(kid, id)).photos;
  const set = (c, on) => c.rpc('set_photo_analysis', { p_patient: id, p_on: on, p_version: 'v2' });
  assert.equal(await photos(), true);
  for (const c of [kid, dad]) await refused(set(c, false), /not_allowed/);
  await ok(set(mom, false));
  assert.equal(await photos(), false);
  await ok(set(mom, true));
  assert.equal(await photos(), true);
  await ok(dad.rpc('revoke_access', { p_grant: await grantOf(mom, dad, id) }));
  assert.ok((await ok(mom.from('consents').select().eq('user_id', dad.uid)))[0].withdrawn_at);
  await ok(mom.rpc('delete_my_account'));
  await ok(dad.rpc('delete_my_account'));
});

test('changes to medical settings are kept, only what changed, and only for parents', async () => {
  const mom = await adult();
  const teen = await phone();
  const id = await newDiary(mom);
  await connect(mom, teen, id, 'teen');
  await ok(mom.from('patient_settings').upsert({ patient_id: id, data: { maxDose: 8, glucoseUnit: 'mg/dL', isf: 50 } }));
  await ok(mom.from('patient_settings').upsert({ patient_id: id, data: { maxDose: 8, glucoseUnit: 'mg/dL', isf: 50 } }));
  await ok(mom.from('patients').update({ display_name: 'נ' }).eq('id', id));
  const changed = await ok(mom.from('audit_events').select('action,before,after').eq('patient_id', id).in('action', ['settings.changed', 'profile.renamed']).order('id'));
  assert.deepEqual(changed, [{ action: 'settings.changed', before: { maxDose: 10 }, after: { maxDose: 8 } }, { action: 'profile.renamed', before: { name: 'נועם' }, after: { name: 'נ' } }]);
  assert.deepEqual((await ok(teen.from('audit_events').select('action'))).map((e) => e.action), ['access.invited', 'access.joined']);
  const file = await ok(mom.rpc('export_profile', { p_patient: id }));
  assert.ok(file.history.length > 3 && file.consents.length === 2 && file.settings.maxDose === 8);
  assert.equal((await ok(teen.rpc('export_profile', { p_patient: id }))).history, undefined);
  await ok(mom.rpc('delete_my_account'));
});

test('every change raises rev, and a parent corrects the log', async () => {
  const rev = async () => (await ok(child.from('patients').select('rev').single())).rev;
  const r0 = await rev();
  await ok(parent.rpc('log_insulin', { p_patient: pid, p_meal: 'm1', p_meal_units: 4, p_correction_units: 1, p_at: new Date().toISOString() }));
  assert.ok((await rev()) > r0);
  await ok(parent.from('patients').update({ clinic: { visitDate: '2027-01-02', exportedAt: null } }).eq('id', pid));
  assert.ok((await rev()) > r0 + 1);
});

test('deleting the account deletes the diary and the child phone’s account', async () => {
  await ok(parent.rpc('delete_my_account'));
  for (const t of ['patients', 'access_grants', 'audit_events', 'consents', 'meals', 'dose_approvals', 'insulin_logs', 'meal_changes']) {
    const col = t === 'patients' ? 'id' : 'patient_id';
    assert.deepEqual(await ok(admin.from(t).select().eq(col, pid)), [], t);
  }
  assert.ok((await admin.auth.admin.getUserById(child.uid)).error);
});
