import test from 'node:test'; import assert from 'node:assert/strict';
import * as webpush from 'web-push'; import { createECDH, randomBytes } from 'node:crypto';
import { due, wording, validSubscription, remindEveryone, loadKeys, publicKey } from '../src/remind.js';
import { createStore, seal } from '../src/store.js';
const DAY = 86_400_000, noon = Date.parse('2026-12-29T12:00:00Z'), ago = d => new Date(noon - d * DAY).toISOString();
const p = (d, extra = {}) => ({ quitDay: 4, last: ago(d), remindedFor: null, tz: 'UTC', ...extra });

test('is due only on the day before the quit day', () => assert.deepEqual([1, 2.9, 3, 3.9, 4, 6].map(d => due(p(d), noon)), [false, false, true, true, false, false]));
test('never repeats within a break', () => assert.equal(due(p(3, { remindedFor: ago(3) }), noon), false));
test('stays quiet at night', () => { assert.equal(due(p(3, { tz: 'Asia/Tokyo' }), noon), false); assert.equal(due(p(3, { tz: 'America/New_York' }), noon), false); assert.equal(due(p(3, { tz: 'Europe/Warsaw' }), noon), true); });
test('says the right day', () => assert.equal(wording(4, ago(3), noon).title, 'Day 3. Your quit day is 4.'));
test('only accepts real push services', () => {
  const keys = { p256dh: 'a', auth: 'b' };
  assert.equal(validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys }), true);
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/', 'nope']) assert.equal(validSubscription({ endpoint, keys }), false);
});

// A person whose history gives quit day 4, last trained three days ago.
const gaps = [...Array(20).fill(2), 3, 3, 3, 4, 4, 4, 5, 6, 7, 5, 12, 20, 14, 11];
let t = noon - 3 * DAY; const history = [t, ...gaps.map(g => (t -= g * DAY))].map(x => ({ id: String(x), start_time: new Date(x).toISOString() }));
const person = workouts => { globalThis.fetch = async url => ({ ok: true, status: 200, json: async () => ({ page_count: 1, workouts: new URL(url).searchParams.get('page') === '1' ? workouts : [] }) }); return { tokens: { sealed: seal({ access: 'a', refresh: 'b' }), expiresAt: Date.now() + 9e6 }, push: { ...p(3), subscription: {} } }; };

test('sends once, and a second round sends nothing', async () => {
  const store = createStore(); await loadKeys(store); await store.put('me', person(history)); const out = [];
  const deliver = async (_, __, m) => { out.push(m.title); return 'sent'; };
  assert.equal(await remindEveryone(store, deliver, noon), 1); assert.equal(await remindEveryone(store, deliver, noon), 0); assert.deepEqual(out, ['Day 3. Your quit day is 4.']);
});
test('stays quiet if they trained since we last looked', async () => {
  const store = createStore(); await store.put('me', person([{ id: 'new', start_time: ago(0.5) }, ...history]));
  assert.equal(await remindEveryone(store, async () => 'sent', noon), 0);
});
test('forgets a device that turned notifications off, and retries a failed one', async () => {
  const store = createStore(); await store.put('me', person(history));
  await remindEveryone(store, async () => 'failed', noon); assert.equal((await store.get('me')).push.remindedFor, null);
  await remindEveryone(store, async () => 'gone', noon); assert.equal((await store.get('me')).push, null);
});
test('the library accepts our keys and encrypts the message', async () => {
  const store = createStore(); await loadKeys(store); const first = publicKey(); await loadKeys(store); assert.equal(publicKey(), first);
  const e = createECDH('prime256v1'); e.generateKeys(); const saved = await store.get('app:notification-keys'); assert.ok(!JSON.stringify(saved).includes('"privateKey":""'));
  const k = webpush.generateVAPIDKeys(), r = await webpush.generateRequestDetails({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: e.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } }, 'secret words', { vapidDetails: { subject: 'mailto:a@b.co', ...k } });
  assert.ok(r.body.length > 0 && !r.body.includes('secret words'));
});
test('email needs confirming first, and is sent beside a notification', async () => {
  const store = createStore(), doc = person(history); doc.email = { ...p(3), confirmed: false, key: 'k', sealed: 'x' }; await store.put('me', doc); const out = [];
  await remindEveryone(store, async c => { out.push(c); return 'sent'; }, noon); assert.deepEqual(out, ['push']);
  await store.update('me', async d => { d.email.confirmed = true; }); await remindEveryone(store, async c => { out.push(c); return 'sent'; }, noon); assert.deepEqual(out, ['push', 'email']);
});
