import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createStore } from './store.js';
import { hevyReady, authorizeUrl, exchangeCode, recentWorkouts, accessToken, saveRoutine, HevyError } from './hevy.js';
import { easier, toRoutine, REASONS, TITLE } from './easier.js';
import { rhythm } from './rhythm.js';
import { nextVisit, gymDays, instant } from './next.js';
import { ics, googleLink, REMINDERS } from './calendar.js';
import { gymsReady, searchGyms, gymDetails, validPlaceId } from './gyms.js';

const PORT = Number(process.env.PORT) || 3000;
const APP_URL = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const SECURE = APP_URL.startsWith('https:');
if (SECURE && !(process.env.SESSION_SECRET?.length >= 32)) { console.error('Set SESSION_SECRET to at least 32 characters.'); process.exit(1); }
const SECRET = process.env.SESSION_SECRET || 'local-only';
const store = createStore();
const DAY = 86_400_000;

const sign = v => createHmac('sha256', SECRET).update(v).digest('base64url');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const cookie = (n, v, s) => `${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${s}${SECURE ? '; Secure' : ''}`;
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const session = id => { const v = `${id}.${Date.now() + 30 * DAY}`; return `${v}.${sign(v)}`; };
function userOf(req) {
  const [id, exp, mac] = (cookies(req).quitday || '').split('.');
  return mac && same(mac, sign(`${id}.${exp}`)) && Number(exp) > Date.now() ? id : null;
}
const HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
};
const send = (res, status, body, h = {}) => { res.writeHead(status, { ...HEADERS, ...h }); res.end(body); };
const json = (res, status, data, h) => send(res, status, JSON.stringify(data), { 'content-type': 'application/json; charset=utf-8', ...h });
const go = (res, location, set) => send(res, 302, '', { location, ...(set && { 'set-cookie': set }) });

async function body(req) {
  let text = ''; for await (const c of req) { text += c; if (text.length > 4000) throw new HevyError('That request is too large.', { status: 413 }); }
  try { return JSON.parse(text || '{}') || {}; } catch { throw new HevyError('That request could not be read.', { status: 400 }); }
}
const MAX_GYMS = 5;

// Everything the "next visit" part shows. A Google problem never hides the quit day itself.
async function visitFor(starts, result, places) {
  const now = Date.now(), pick = gyms => nextVisit({ starts, quitDay: result.quitDay, gyms, now });
  // Each gym also gets its own suggestion, so the phone can choose the nearest one without telling us where it is.
  const card = place => {
    const week = gymDays(place, now), at = place.location;
    return { id: place.id, name: place.displayName?.text || 'Your gym', address: place.formattedAddress || '', site: place.websiteUri || null, maps: place.googleMapsUri || null, tz: week?.tz || null,
      where: at ? [at.latitude, at.longitude] : null, closedForNow: Boolean(place.businessStatus && place.businessStatus !== 'OPERATIONAL'),
      days: (week?.days || []).map(({ key, special, allDay, open }) => ({ key, special, allDay, open })), next: pick([place]) };
  };
  const next = pick(places);
  return { next, gyms: places.map(card) };
}

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'], '/icon-192.png': ['icon-192.png', 'image/png'], '/icon-512.png': ['icon-512.png', 'image/png'], '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/archivo-latin-wdth-normal.woff2': ['archivo-latin-wdth-normal.woff2', 'font/woff2'], '/archivo-latin-ext-wdth-normal.woff2': ['archivo-latin-ext-wdth-normal.woff2', 'font/woff2'],
};

// An invented athlete, so anyone can see a result without connecting.
function sample(now = Date.now()) {
  const gaps = [2, 1, 3, 2, 2, 4, 1, 3, 2, 12, 2, 1, 3, 6, 2, 2, 1, 4, 3, 2, 17, 1, 2, 5, 2, 3, 1, 2, 7, 2, 1, 26, 3, 2, 5, 1, 2, 4, 2, 11, 2, 1, 3, 2, 8, 2, 1, 2];
  let t = now - 3 * DAY - 3_600_000; const out = [t];
  for (const g of gaps) out.push((t -= g * DAY));
  return out.map(x => new Date(x).toISOString());
}

function sampleGym(now = Date.now()) {
  const day = i => { const d = new Date(now + i * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
  return { id: 'sample', displayName: { text: 'Sample Gym' }, timeZone: { id: 'UTC' }, currentOpeningHours: { periods: [0, 1, 2, 3, 4, 5, 6].map(i => ({ open: { date: day(i), hour: 6 }, close: { date: day(i), hour: 22 } })) } };
}

const page = (res, status, heading, text, form = '') => send(res, status, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quit Day</title><link rel="stylesheet" href="/styles.css"></head><body><main><p class="name"><a href="/">Quit Day</a></p><h1>${heading}</h1><p class="lead">${text}</p>${form}</main></body></html>`, { 'content-type': 'text/html; charset=utf-8' });

async function handle(req, res) {
  const url = new URL(req.url, APP_URL), path = url.pathname, route = `${req.method} ${path}`;
  if (req.method === 'GET' && FILES[path]) { const [f, type] = FILES[path]; return send(res, 200, await readFile(new URL(`../public/${f}`, import.meta.url)), { 'content-type': type }); }
  if (route === 'GET /privacy' || route === 'GET /terms') {
    const contact = (process.env.CONTACT_EMAIL || 'the contact address in our repository').replace(/[<>&"]/g, '');
    return send(res, 200, (await readFile(new URL(`../public${path}.html`, import.meta.url), 'utf8')).replaceAll('{{CONTACT}}', contact), { 'content-type': 'text/html; charset=utf-8' });
  }
  if (route === 'GET /visit.ics') {
    const [data = '', mac = ''] = (url.searchParams.get('v') || '').split('.');
    if (!same(mac, sign(`visit:${data}`))) return page(res, 400, 'This link doesn’t work.', 'Open Quit Day and add the visit again.');
    return send(res, 200, ics(JSON.parse(Buffer.from(data, 'base64url'))), { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="gym.ics"' });
  }
  if (route === 'GET /healthz') return json(res, 200, { ok: true });
  if (route === 'GET /api/demo') { const starts = sample(), r = rhythm(starts); return json(res, 200, { ...r, sample: true, visit: await visitFor(starts, r, [sampleGym()]) }); }
  if (route === 'GET /connect') {
    if (!hevyReady()) return go(res, '/?problem=not_ready');
    const state = randomBytes(24).toString('base64url');
    return go(res, authorizeUrl(`${APP_URL}/oauth/callback`, state), cookie('quitday_state', state, 600));
  }
  if (route === 'GET /oauth/callback') {
    const clear = cookie('quitday_state', '', 0), expected = cookies(req).quitday_state;
    if (!expected || !same(expected, url.searchParams.get('state') || '')) return go(res, '/?problem=expired', clear);
    if (url.searchParams.get('error')) return go(res, '/?problem=declined', clear);
    try {
      const { userId, username, tokens } = await exchangeCode(url.searchParams.get('code') || '');
      if (!await store.update(userId, async d => { d.tokens = tokens; return true; })) await store.put(userId, { username, tokens });
      return go(res, '/', [clear, cookie('quitday', session(userId), 30 * DAY / 1000)]);
    } catch (e) { console.error('connecting failed:', e.code || e.message); return go(res, '/?problem=hevy', clear); }
  }
  const userId = userOf(req), doc = userId && await store.get(userId);
  if (route === 'GET /api/result') {
    if (!doc) return json(res, 200, { connected: false, canConnect: hevyReady() });
    // Only start times are used, and nothing about the workouts is stored.
    const starts = (await recentWorkouts(store, userId)).map(w => w.start_time), result = rhythm(starts);
    let visit = null, gymProblem = null;
    if (gymsReady() && doc.gyms?.length) {
      try { visit = await visitFor(starts, result, await Promise.all(doc.gyms.map(gymDetails))); }
      catch (e) { gymProblem = e instanceof HevyError ? e.message : 'We couldn’t check your gym’s hours. Refresh to try again.'; }
    }
    return json(res, 200, { connected: true, ...result, visit, gymProblem, gymsOn: gymsReady(), gymCount: doc.gyms?.length || 0, maxGyms: MAX_GYMS });
  }
  if (req.method === 'POST' && req.headers.origin !== new URL(APP_URL).origin) return json(res, 403, { error: 'Open the app and try again.' });
  if (route === 'POST /api/easier' || route === 'POST /api/easier/save') {
    if (!doc) return json(res, 401, { error: 'Connect your Hevy account first.' });
    const { why } = await body(req);
    if (!Object.hasOwn(REASONS, why)) return json(res, 400, { error: 'Choose why you were away.' });
    const plan = easier(await recentWorkouts(store, userId), why);
    if (!plan) return json(res, 409, { error: 'We need at least one logged workout with weights to make an easier one.' });
    if (path === '/api/easier') return json(res, 200, plan);
    const routineId = await saveRoutine(store, userId, toRoutine(plan), doc.routineId);
    await store.update(userId, async d => { d.routineId = routineId; });
    return json(res, 200, { saved: TITLE });
  }
  if (route === 'POST /api/visit') {
    if (!doc) return json(res, 401, { error: 'Connect your Hevy account first.' });
    const { id, day, time, quitDay, remind } = await body(req);
    if (!doc.gyms?.includes(id) || !/^\d{4}-\d\d-\d\d$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return json(res, 400, { error: 'Choose a time first.' });
    const place = await gymDetails(id), week = gymDays(place, Date.now()), [h, m] = time.split(':').map(Number);
    const start = week && instant(day, h * 60 + m, week.tz);
    if (!start || start < Date.now()) return json(res, 400, { error: 'That time has passed. Choose a later one.' });
    if (!week.days[0].spans.some(([a, b]) => start >= a && start + 3_600_000 <= b)) return json(res, 400, { error: 'Your gym isn’t open for a full hour then. Choose another time.' });
    const visit = { gym: place.displayName?.text || 'Your gym', address: place.formattedAddress || '', start, quitDay: Number.isInteger(quitDay) ? quitDay : null, remind: Object.hasOwn(REMINDERS, remind) ? remind : 'hour', uid: randomBytes(6).toString('hex') };
    const data = Buffer.from(JSON.stringify(visit)).toString('base64url');
    return json(res, 200, { ics: `/visit.ics?v=${data}.${sign(`visit:${data}`)}`, google: googleLink(visit) });
  }
  if (path.startsWith('/api/gyms')) {
    if (!doc) return json(res, 401, { error: 'Connect your Hevy account first.' });
    if (!gymsReady()) return json(res, 503, { error: 'Gym hours aren’t switched on yet.' });
    if (route === 'POST /api/gyms/search') {
      const q = String((await body(req)).query || '').trim().slice(0, 100);
      if (q.length < 3) return json(res, 400, { error: 'Type your gym’s name and town.' });
      return json(res, 200, { places: await searchGyms(q) });
    }
    if (route === 'POST /api/gyms/add' || route === 'POST /api/gyms/remove') {
      const { id } = await body(req), adding = path.endsWith('add');
      if (!validPlaceId(id)) return json(res, 400, { error: 'Choose a gym from the list.' });
      const full = await store.update(userId, async d => {
        const rest = (d.gyms || []).filter(g => g !== id);
        if (adding && rest.length >= MAX_GYMS) return true;
        d.gyms = adding ? [...rest, id] : rest; return false;
      });
      return full ? json(res, 409, { error: `You can save ${MAX_GYMS} gyms. Remove one first.` }) : json(res, 200, { ok: true });
    }
  }
  if (route === 'POST /api/delete') {
    if (userId) await store.remove(userId);
    return json(res, 200, { ok: true }, { 'set-cookie': cookie('quitday', '', 0) });
  }
  return json(res, 404, { error: 'Not found.' });
}
await store.init();

// Runs whenever the free server wakes. Drops data from the reminders we no longer offer, and checks each connection:
// accessToken deletes anyone who has disconnected Quit Day inside Hevy.
async function tidy() {
  await store.remove('app:notification-keys');
  for (const id of await store.ids()) {
    await store.update(id, async d => { delete d.push; delete d.email; delete d.emailTries; });
    await accessToken(store, id).catch(e => { if (e.code !== 'disconnected') console.warn('connection check:', e.code || e.message); });
  }
}
const check = () => tidy().catch(e => console.error('tidy failed:', e.message));
check();
setInterval(check, DAY).unref();
http.createServer((req, res) => handle(req, res).catch(e => {
  if (!(e instanceof HevyError)) console.error(e);
  json(res, e instanceof HevyError ? e.status : 500, { error: e instanceof HevyError ? e.message : 'Something went wrong on our side. Try again.' });
})).listen(PORT, () => console.log(`Quit Day is running at ${APP_URL}`));
