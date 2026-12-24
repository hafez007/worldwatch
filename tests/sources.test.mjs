import assert from 'node:assert/strict';
import test from 'node:test';
import { packSource } from '../scripts/normalize.mjs';
import { parse, parseOpenTraffic, usable } from '../scripts/sources.mjs';
import { unpackCameras } from '../src/unpack.js';

test('packing and unpacking gives the same cameras back', () => {
  const cameras = [
    { id: 'a', name: 'A', place: 'P', lat: 1.5, lon: 2.5, image: 'https://x.test/1.jpg', video: null, refresh: 60 },
    { id: 'b', name: 'B', place: 'P', lat: 1.5, lon: 2.5, image: 'https://x.test/2.jpg', video: 'https://v.test/2.m3u8', refresh: 60 },
    { id: 'c', name: 'C', place: 'P', lat: 1, lon: 2, image: null, video: 'https://v.test/2.m3u8', refresh: 60 },
  ];
  const out = unpackCameras([JSON.parse(JSON.stringify(packSource({ id: 's', name: 'S', kind: 'road' }, cameras)))]);
  assert.deepEqual(out.map(({ source, sourceId, kind, fit, ...c }) => c), cameras);
  assert.equal(out[0].source, 'S');
});

test('rivers skips hidden and stopped cameras', () => {
  const now = Date.parse('2026-12-24T08:00:00Z');
  const cam = { camId: 'x', camName: 'Creek', lat: '39', lng: '-89', stateAbrv: 'IL', hideCam: false, newestImageDT: '2026-12-24T07:00:00Z', smallDir: 'https://i.test/x/' };
  const out = parse.rivers([cam, { ...cam, hideCam: true }, { ...cam, newestImageDT: '2026-12-01T00:00:00Z' }], now);
  assert.equal(out.length, 1);
  assert.equal(out[0].image, 'https://i.test/x/x_newest.jpg');
});

test('open dataset keeps secure links only and drops repeats', () => {
  const row = { description: 'I-10', latitude: 30, longitude: -88, direction: 'E', url: 'https://a.test/1.jpg', format: 'IMAGE_STREAM' };
  const out = parseOpenTraffic({ Mobile: [row, row, { ...row, url: 'http://a.test/2.jpg' }] }, 'al', 'Alabama');
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'I-10 (E)');
  assert.equal(out[0].place, 'Mobile, Alabama');
});

test('partner cameras in British Columbia are left out', () => {
  const cam = { id: 1, name: 'N', region_name: 'R', is_on: true, should_appear: true, credit: '', location: { coordinates: [-124, 49] } };
  assert.equal(parse.britishColumbia([cam, { ...cam, id: 2, credit: 'City of Surrey' }]).length, 1);
});

test('rejects cameras with no place or picture', () => {
  assert.ok(!usable({ lat: NaN, lon: 1, image: 'x' }));
  assert.ok(!usable({ lat: 0, lon: 0, image: 'x' }));
  assert.ok(!usable({ lat: 1, lon: 1 }));
});
