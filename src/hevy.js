// Hevy OAuth and API calls. See developers.hevy.com/authentication.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { seal, unseal } from './store.js';

const SITE = process.env.HEVY_SITE_URL || 'https://hevy.com';
const API = process.env.HEVY_API_URL || 'https://api.hevyapp.com';
const id = () => process.env.HEVY_CLIENT_ID;
const secret = () => process.env.HEVY_CLIENT_SECRET;

export const hevyReady = () => Boolean(id() && secret());
export class HevyError extends Error {
  constructor(message, { status = 502, code = null } = {}) { super(message); this.status = status; this.code = code; }
}

export const authorizeUrl = (redirectUri, state) =>
  `${SITE}/oauth/authorize?${new URLSearchParams({ client_id: id(), redirect_uri: redirectUri, state })}`;

async function token(params) {
  const res = await fetch(`${SITE}/api/token`, {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ ...params, client_id: id(), client_secret: secret() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HevyError('Hevy did not accept the connection. Connect again.', { code: body.error || `http_${res.status}` });
  return body;
}

const pack = t => ({ sealed: seal({ access: t.access_token, refresh: t.refresh_token }), expiresAt: Date.now() + t.expires_in * 1000 });

export async function exchangeCode(code) {
  const t = await token({ grant_type: 'authorization_code', code });
  if (!t.user_id || !t.access_token || !t.refresh_token) throw new HevyError('Hevy sent an incomplete connection. Connect again.');
  return { userId: t.user_id, username: t.username, tokens: pack(t) };
}

// Refresh tokens work once, so the refresh runs under this person's lock and is saved before use.
export async function accessToken(store, userId, force = false) {
  const access = await store.update(userId, async doc => {
    const { access, refresh } = unseal(doc.tokens.sealed);
    if (!force && Date.now() < doc.tokens.expiresAt - 60_000) return access;
    const t = await token({ grant_type: 'refresh_token', refresh_token: refresh });
    doc.tokens = pack(t);
    return t.access_token;
  }).catch(async e => {
    // The person disconnected us in Hevy: the terms require their data to go too.
    if (e.code === 'invalid_grant') { await store.remove(userId); throw new HevyError('Your Hevy connection has ended. Connect again to continue.', { status: 401, code: 'disconnected' }); }
    throw e;
  });
  if (!access) throw new HevyError('Connect your Hevy account first.', { status: 401, code: 'disconnected' });
  return access;
}

export async function call(store, userId, path, { method = 'GET', body } = {}) {
  for (let attempt = 0; ; attempt++) {
    const access = await accessToken(store, userId, attempt > 0);
    const res = await fetch(API + path, {
      method, signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${access}`, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    if (res.status === 401 && attempt === 0) continue;
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    if (res.status === 429) throw new HevyError('Hevy is receiving too many requests. Try again in five minutes.', { status: 429 });
    throw new HevyError('Hevy could not complete that request. Try again.', { code: data.error || `http_${res.status}` });
  }
}

export async function recentWorkouts(store, userId, days = 365) {
  const since = Date.now() - days * 86_400_000, all = [];
  for (let page = 1; page <= 40; page++) {
    const data = await call(store, userId, `/v1/workouts?page=${page}&pageSize=10`);
    all.push(...(data.workouts || []));
    const oldest = data.workouts?.at(-1);
    if (!oldest || page >= data.page_count || Date.parse(oldest.start_time) < since) break;
  }
  return all;
}

// The app keeps one routine of its own and updates it. It never touches the person's other routines.
export async function saveRoutine(store, userId, routine, ownId) {
  if (ownId) {
    try { await call(store, userId, `/v1/routines/${ownId}`, { method: 'PUT', body: { routine } }); return ownId; }
    catch (e) { if (e.code !== 'http_404' && !/not.?found/i.test(e.code || '')) throw e; } // deleted in Hevy: make a new one
  }
  try {
    const data = await call(store, userId, '/v1/routines', { method: 'POST', body: { routine: { ...routine, folder_id: null } } });
    return [data.routine].flat()[0]?.id || data.id || null;
  } catch (e) {
    if (e.code === 'routine-limit-exceeded') throw new HevyError('Your Hevy routines are full, because free accounts can keep only 4. You can still do this workout today: start an empty workout in Hevy and follow the list above, or copy it. To save it as a routine, delete one in Hevy first, then try again.', { status: 409, code: e.code });
    throw e;
  }
}

export function validSignature(raw, header) {
  if (!secret() || typeof header !== 'string') return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret()).update(raw).digest('hex')}`);
  const received = Buffer.from(header);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
