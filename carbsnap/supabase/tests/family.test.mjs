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

let parent, child, stranger, pid;
before(async () => {
  [parent, child, stranger] = await Promise.all([adult(), phone(), adult()]);
  pid = await ok(parent.rpc('create_patient', { p_name: 'נועם', p_role: 'guardian', p_settings: { maxDose: 10 }, p_consent: 'test' }));
  const inv = await ok(parent.rpc('create_invite', { p_patient: pid, p_role: 'child' }));
  assert.match(inv.code, /^[2-9A-HJ-NP-Z]{8}$/);
  const typed = `${inv.code.slice(0, 4).toLowerCase()}-${inv.code.slice(4)}`; // people type it in their own way
  assert.equal((await ok(child.rpc('join_patient', { p_code: typed }))).role, 'child');
  assert.equal((await ok(stranger.rpc('join_patient', { p_code: inv.code }))).error, 'bad_code'); // good once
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
  await refused(child.rpc('create_invite', { p_patient: pid, p_role: 'guardian' }), /not_allowed/);
  await refused(child.rpc('remove_member', { p_patient: pid, p_user: parent.uid }), /not_allowed/);
  await refused(child.rpc('delete_patient', { p_patient: pid }), /not_allowed/);
  await refused(child.from('members').update({ role: 'guardian' }).eq('user_id', child.uid));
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
  for (const t of ['patients', 'members', 'consents', 'patient_settings', 'meals', 'meal_photos', 'dose_approvals', 'insulin_logs', 'saved_items', 'meal_changes']) {
    assert.deepEqual(await ok(stranger.from(t).select()), [], t);
    await refused(visitor.from(t).select());
  }
  await refused(stranger.from('meals').insert(meal(pid, 'x1')));
  await refused(stranger.from('meal_photos').insert({ patient_id: pid, meal_id: 'm1', data: 'data:image/png;base64,AA' }));
  await refused(approve(stranger, pid, 'm2'), /not_allowed/);
  await refused(given(stranger, pid, 'm2'), /not_allowed/);
  await refused(visitor.rpc('create_invite', { p_patient: pid, p_role: 'child' }));
});

test('codes cannot be guessed, and a phone without an account cannot become a parent or open a diary', async () => {
  const p = await phone();
  const inv = await ok(parent.rpc('create_invite', { p_patient: pid, p_role: 'guardian' }));
  assert.equal((await ok(p.rpc('join_patient', { p_code: inv.code }))).error, 'sign_in_first');
  await refused(p.rpc('create_patient', { p_name: 'x', p_role: 'self', p_settings: {}, p_consent: 'v' }), /not_allowed/);
  for (let i = 0; i < 9; i++) await p.rpc('join_patient', { p_code: 'AAAAAAAA' });
  assert.equal((await ok(p.rpc('join_patient', { p_code: 'AAAAAAAA' }))).error, 'too_many');
  assert.equal((await ok(stranger.rpc('join_patient', { p_code: inv.code }))).role, 'guardian');
  await refused(stranger.rpc('remove_member', { p_patient: pid, p_user: parent.uid }), /owner/);
  await refused(stranger.rpc('delete_patient', { p_patient: pid }), /not_allowed/);
  await ok(parent.rpc('remove_member', { p_patient: pid, p_user: stranger.uid }));
  assert.deepEqual(await ok(stranger.from('meals').select()), []);
});

test('a low cannot be hidden: not by changing it, not by erasing or deleting it, not by another meal', async () => {
  const id = await ok(parent.rpc('create_patient', { p_name: '', p_role: 'guardian', p_settings: { maxDose: 10 }, p_consent: 'test' }));
  const inv = await ok(parent.rpc('create_invite', { p_patient: id, p_role: 'child' }));
  const kid = await phone();
  await ok(kid.rpc('join_patient', { p_code: inv.code }));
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
  for (const [who, role] of [[mom, 'guardian'], [dad, 'guardian'], [kid, 'child']]) {
    const inv = await ok(parent.rpc('create_invite', { p_patient: pid, p_role: role }));
    assert.equal((await ok(who.rpc('join_patient', { p_code: inv.code }))).role, role);
  }
  const remove = (c, u) => c.rpc('remove_member', { p_patient: pid, p_user: u.uid });
  await refused(remove(mom, dad), /not_allowed/);
  await refused(remove(kid, mom), /not_allowed/);
  await refused(remove(mom, parent), /owner/);
  await ok(remove(mom, kid));
  await ok(remove(mom, mom));
  await ok(remove(parent, dad));
  assert.deepEqual((await ok(parent.from('members').select().eq('patient_id', pid))).map((m) => m.user_id).sort(), [parent.uid, child.uid].sort());
  for (const c of [mom, dad]) await c.rpc('delete_my_account');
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
  for (const t of ['patients', 'members', 'consents', 'meals', 'dose_approvals', 'insulin_logs', 'meal_changes']) {
    const col = t === 'patients' ? 'id' : 'patient_id';
    assert.deepEqual(await ok(admin.from(t).select().eq(col, pid)), [], t);
  }
  assert.ok((await admin.auth.admin.getUserById(child.uid)).error);
});
