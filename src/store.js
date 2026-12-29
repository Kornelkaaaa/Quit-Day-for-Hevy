// One document per connected person. Workouts are never stored: they are read from Hevy when needed.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

const key = () => createHash('sha256').update(`tokens:${process.env.SESSION_SECRET || 'local-only'}`).digest();

export function seal(value) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
export function unseal(text) {
  const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

function memoryStore() {
  const docs = new Map(), locks = new Map();
  return {
    async init() {},
    async get(id) { return docs.has(id) ? structuredClone(docs.get(id)) : null; },
    async put(id, doc) { docs.set(id, structuredClone(doc)); },
    async remove(id) { docs.delete(id); },
    async ids() { return [...docs.keys()]; },
    // Runs fn alone for this person, then saves what it changed.
    async update(id, fn) {
      const run = (locks.get(id) || Promise.resolve()).then(async () => {
        if (!docs.has(id)) return null;
        const doc = structuredClone(docs.get(id));
        const result = await fn(doc);
        if (docs.has(id)) docs.set(id, structuredClone(doc));
        return result;
      });
      locks.set(id, run.catch(() => {}));
      return run;
    },
  };
}

function postgresStore(url) {
  const pool = new pg.Pool({ connectionString: url, max: 8 });
  pool.on('error', e => console.error('database connection lost:', e.message));
  return {
    async init() { await pool.query('create table if not exists people (id text primary key, doc jsonb not null, updated_at timestamptz not null default now())'); },
    async get(id) { return (await pool.query('select doc from people where id = $1', [id])).rows[0]?.doc ?? null; },
    async put(id, doc) {
      await pool.query('insert into people (id, doc) values ($1, $2) on conflict (id) do update set doc = excluded.doc, updated_at = now()', [id, JSON.stringify(doc)]);
    },
    async remove(id) { await pool.query('delete from people where id = $1', [id]); },
    async ids() { return (await pool.query('select id from people')).rows.map(r => r.id); },
    async update(id, fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const row = (await client.query('select doc from people where id = $1 for update', [id])).rows[0];
        if (!row) { await client.query('rollback'); return null; }
        const result = await fn(row.doc);
        await client.query('update people set doc = $2, updated_at = now() where id = $1', [id, JSON.stringify(row.doc)]);
        await client.query('commit');
        return result;
      } catch (e) {
        await client.query('rollback').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
    async close() { await pool.end(); },
  };
}

export const createStore = () => (process.env.DATABASE_URL ? postgresStore(process.env.DATABASE_URL) : memoryStore());
