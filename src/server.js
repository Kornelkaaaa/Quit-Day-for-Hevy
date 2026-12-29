import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createStore } from './store.js';
import { hevyReady, authorizeUrl, exchangeCode, recentWorkouts, HevyError } from './hevy.js';
import { rhythm } from './rhythm.js';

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

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/archivo-latin-wdth-normal.woff2': ['archivo-latin-wdth-normal.woff2', 'font/woff2'], '/archivo-latin-ext-wdth-normal.woff2': ['archivo-latin-ext-wdth-normal.woff2', 'font/woff2'],
};

// An invented athlete, so anyone can see a result without connecting.
function sample(now = Date.now()) {
  const gaps = [2, 1, 3, 2, 2, 4, 1, 3, 2, 12, 2, 1, 3, 6, 2, 2, 1, 4, 3, 2, 17, 1, 2, 5, 2, 3, 1, 2, 7, 2, 1, 26, 3, 2, 5, 1, 2, 4, 2, 11, 2, 1, 3, 2, 8, 2, 1, 2];
  let t = now - 3 * DAY - 3_600_000; const out = [t];
  for (const g of gaps) out.push((t -= g * DAY));
  return out.map(x => new Date(x).toISOString());
}

async function handle(req, res) {
  const url = new URL(req.url, APP_URL), path = url.pathname, route = `${req.method} ${path}`;
  if (req.method === 'GET' && FILES[path]) { const [f, type] = FILES[path]; return send(res, 200, await readFile(new URL(`../public/${f}`, import.meta.url)), { 'content-type': type }); }
  if (route === 'GET /privacy') {
    const contact = (process.env.CONTACT_EMAIL || 'the contact address in our repository').replace(/[<>&"]/g, '');
    return send(res, 200, (await readFile(new URL('../public/privacy.html', import.meta.url), 'utf8')).replaceAll('{{CONTACT}}', contact), { 'content-type': 'text/html; charset=utf-8' });
  }
  if (route === 'GET /healthz') return json(res, 200, { ok: true });
  if (route === 'GET /api/demo') return json(res, 200, { ...rhythm(sample()), sample: true });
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
    return json(res, 200, { connected: true, ...rhythm((await recentWorkouts(store, userId)).map(w => w.start_time)) });
  }
  if (route === 'POST /api/delete') {
    if (req.headers.origin !== new URL(APP_URL).origin) return json(res, 403, { error: 'Open the app and try again.' });
    if (userId) await store.remove(userId);
    return json(res, 200, { ok: true }, { 'set-cookie': cookie('quitday', '', 0) });
  }
  return json(res, 404, { error: 'Not found.' });
}
await store.init();
http.createServer((req, res) => handle(req, res).catch(e => {
  if (!(e instanceof HevyError)) console.error(e);
  json(res, e instanceof HevyError ? e.status : 500, { error: e instanceof HevyError ? e.message : 'Something went wrong on our side. Try again.' });
})).listen(PORT, () => console.log(`Quit Day is running at ${APP_URL}`));
