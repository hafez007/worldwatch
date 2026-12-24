import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearch } from '../src/search.js';

const cams = [
  ['ca', 'SR-92 : AT S DELAWARE ST', 'San Mateo, California'], ['ca17', 'SR-17 : Summit', 'Los Gatos, California'],
  ['ia17', 'BN - US 30 (IA 17)', 'Iowa'], ['i580', 'I-580 : Grand', 'Oakland, California'], ['i5', 'I-5 at MP 80', 'Washington'], ['val', 'West of Valley Way', 'Riverside, California'],
  ['de', 'DE 1 @ MILFORD', 'Kent, Delaware'], ['river', 'Rapid Creek', 'River camera, Washington'], ['tx', 'Llano River', 'River camera, Texas'],
  ['sth', 'CVO St. Helens', 'Mount St. Helens volcano'], ['kil', 'Kīlauea summit', 'Kilauea volcano'],
].map(([id, name, place]) => ({ id, name, place }));
const search = createSearch(cams);
const ids = (q) => search(q).map((c) => c.id);

test('a state comes before streets with the same name', () => {
  assert.deepEqual(ids('delaware'), ['de', 'ca']);
  assert.deepEqual(ids('river WA'), ['river']);
  assert.deepEqual(ids('Texas'), ['tx']);
});
test('routes and place names match however they are typed', () => {
  for (const q of ['I-5', 'i5', 'i 5']) assert.deepEqual(ids(q), ['i5']);
  assert.deepEqual(ids('CA-17'), ['ca17']);
  for (const q of ['SR 17', 'sr17']) assert.deepEqual(ids(q), ['ca17', 'ia17']);
  assert.deepEqual(ids('Mt. St. Helens'), ['sth']);
  assert.deepEqual(ids('Kīlauea'), ['kil']);
  assert.deepEqual(ids('kilauea'), ['kil']);
});
test('odd input is harmless', () => {
  assert.deepEqual(ids('  '), []);
  assert.deepEqual(ids('(*['), []);
});
