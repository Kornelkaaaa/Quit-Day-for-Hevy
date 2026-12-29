// One message per break, just before a person's quit day. Free browser notifications, no extra service.
import * as webpush from 'web-push';
import { seal, unseal } from './store.js';
import { recentWorkouts } from './hevy.js';
import { rhythm } from './rhythm.js';
const HOUR = 3_600_000, DAY = 24 * HOUR;
const KEYS = 'app:notification-keys'; // stored beside people, never treated as one

let keys = null;
export async function loadKeys(store) {
  const saved = await store.get(KEYS);
  if (saved) keys = { publicKey: saved.publicKey, privateKey: unseal(saved.privateKey) };
  else { keys = webpush.generateVAPIDKeys(); await store.put(KEYS, { publicKey: keys.publicKey, privateKey: seal(keys.privateKey) }); }
}
export const publicKey = () => keys?.publicKey ?? null;

// Only real browser push services, so this server can't be pointed at other addresses.
const HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function validSubscription(s) {
  try { const u = new URL(s.endpoint); return u.protocol === 'https:' && HOSTS.some(h => h.test(u.hostname)) && [s.keys?.p256dh, s.keys?.auth].every(k => typeof k === 'string' && k.length < 200); }
  catch { return false; }
}
export const validZone = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return typeof tz === 'string' && tz.length < 60; } catch { return false; } };

// 'sent', 'gone' when the person turned notifications off in the browser, or 'failed'.
export async function push(subscription, message) {
  const email = process.env.CONTACT_EMAIL, subject = email?.includes('@') ? `mailto:${email}` : process.env.RENDER_EXTERNAL_URL || 'https://example.com';
  try { await webpush.sendNotification(subscription, JSON.stringify(message), { TTL: 6 * 3600, vapidDetails: { subject, ...keys } }); return 'sent'; }
  catch (e) { console.warn('notification failed:', e.statusCode || e.message); return e.statusCode === 404 || e.statusCode === 410 ? 'gone' : 'failed'; }
}

const hourIn = (tz, now) => +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(now);
// Decides without sending: the day before the quit day, in waking hours, once per break.
export function due({ quitDay, last, remindedFor, tz }, now = Date.now()) {
  if (!quitDay || !last || remindedFor === last) return false;
  const since = now - Date.parse(last), hour = hourIn(tz, now);
  return since >= Math.max(0.75, quitDay - 1) * DAY && since < quitDay * DAY && hour >= 9 && hour < 20;
}
export const wording = (quitDay, last, now = Date.now()) => {
  const day = Math.floor((now - Date.parse(last)) / DAY);
  return { title: day < 1 ? 'Your quit day is tomorrow' : `Day ${day}. Your quit day is ${quitDay}.`, body: 'Go today or tomorrow, even for 20 minutes. Tap to see when your gym is open.' };
};

const CHANNELS = ['push', 'email'];
const active = (doc, c) => Boolean(doc?.[c] && (c !== 'email' || doc.email.confirmed));

// deliver(channel, record, message, personId) answers 'sent', 'gone' or 'failed'.
export async function remindEveryone(store, deliver, now = Date.now()) {
  let sent = 0;
  for (const id of await store.ids()) {
    if (id === KEYS) continue;
    try {
      const doc = await store.get(id);
      // A newer workout only moves the message later, so most checks need no call to Hevy.
      const waiting = CHANNELS.filter(c => active(doc, c) && due(doc[c], now));
      if (!waiting.length) continue;
      const r = rhythm((await recentWorkouts(store, id)).map(w => w.start_time), { now });
      for (const c of waiting) {
        const claimed = await store.update(id, async d => {
          if (!active(d, c)) return null;
          Object.assign(d[c], { quitDay: r.quitDay ?? null, last: r.last });
          if (!due(d[c], now)) return null;
          d[c].remindedFor = r.last; return { ...d[c] }; // claimed before sending, so it can't go out twice
        });
        if (!claimed) continue;
        const result = await deliver(c, claimed, wording(claimed.quitDay, claimed.last, now), id);
        if (result === 'sent') sent++;
        else await store.update(id, async d => { if (result === 'gone') d[c] = null; else if (d[c]) d[c].remindedFor = null; });
      }
    } catch (e) { console.warn('reminder skipped:', e.code || e.message); }
  }
  return sent;
}
