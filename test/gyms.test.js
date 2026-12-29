import test from 'node:test'; import assert from 'node:assert/strict';
const asked = [];
const town = { id: 'town', displayName: { text: 'Morgantown' }, formattedAddress: 'WV', types: ['locality', 'political'] };
const rec = { id: 'rec', displayName: { text: 'WVU Rec' }, formattedAddress: '2001 Rec Center Dr', types: ['gym', 'establishment'] };
globalThis.fetch = async (_, o) => { const q = JSON.parse(o.body).textQuery; asked.push(q); return { ok: true, json: async () => ({ places: q === 'Morgantown' ? [town] : [town, rec] }) }; };
const { searchGyms } = await import('../src/gyms.js');
test('a town alone gives its gyms, never the town', async () => {
  assert.deepEqual((await searchGyms('Morgantown')).map(p => p.id), ['rec']);
  assert.deepEqual(asked, ['Morgantown', 'gyms in Morgantown']);
});
test('a gym name needs one search', async () => { asked.length = 0; assert.equal((await searchGyms('WVU Rec'))[0].name, 'WVU Rec'); assert.equal(asked.length, 1); });
