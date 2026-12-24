import assert from 'node:assert/strict';
import test from 'node:test';
import { clean, mergeSatellites, mergeSource, normalizeCaltrans } from '../scripts/normalize.mjs';

const camera = (over = {}) => ({
  cctv: {
    index: '5',
    inService: 'true',
    location: { locationName: 'I-110 : (341) South of I-405', nearbyPlace: 'Gardena', latitude: '33.85', longitude: '-118.28' },
    imageData: {
      streamingVideoURL: 'https://example.test/cam.m3u8',
      static: { currentImageURL: 'http://example.test/cam.jpg', currentImageUpdateFrequency: '2' },
    },
    ...over,
  },
});

test('maps a camera and upgrades http media to https', () => {
  assert.deepEqual(normalizeCaltrans({ data: [camera()] }, 7), [{
    id: 'ca-7-5', name: 'I-110 : (341) South of I-405', place: 'Gardena, California',
    lat: 33.85, lon: -118.28, image: 'https://example.test/cam.jpg',
    video: 'https://example.test/cam.m3u8', refresh: 120,
  }]);
});

test('drops cameras that are off, misplaced or have no media', () => {
  const none = { streamingVideoURL: 'Not Reported', static: { currentImageURL: 'Not Reported' } };
  const data = [
    camera({ inService: 'false' }),
    camera({ location: { latitude: '0', longitude: '0' } }),
    camera({ location: { latitude: 'Not Reported', longitude: '' } }),
    camera({ imageData: none }),
  ];
  assert.deepEqual(normalizeCaltrans({ data }, 7), []);
});

test('tolerates an empty payload', () => assert.deepEqual(normalizeCaltrans({}, 1), []));

test('merges satellite groups without duplicates, first group wins', () => {
  const iss = { NORAD_CAT_ID: 25544, MEAN_MOTION: 15.5 };
  const merged = mergeSatellites([
    { kind: 'Space station', records: [iss] },
    { kind: 'Bright satellite', records: [iss, { NORAD_CAT_ID: 1 }] },
  ]);
  assert.deepEqual(merged, [{ kind: 'Space station', omm: iss }]);
});

test('a list that shrinks sharply is replaced by the previous one, links intact', () => {
  const source = { id: 's', name: 'S', kind: 'road' };
  const cameras = Array.from({ length: 10 }, (_, i) => ({ id: `s-${i}`, name: 'N', place: 'P', lat: 1, lon: 2, image: `https://x.test/${i}.jpg`, video: null, refresh: 60 }));
  const now = new Date('2026-12-24T00:00:00Z');
  const old = mergeSource(source, cameras, undefined, now);
  const kept = mergeSource(source, cameras.slice(0, 6), old, new Date('2026-12-25T00:00:00Z'));
  assert.deepEqual(kept.rows, old.rows);
  assert.equal(kept.image, old.image);
  assert.equal(kept.fetched, old.fetched);
  assert.equal(mergeSource(source, cameras.slice(0, 7), old, now).rows.length, 7);
  assert.equal(mergeSource(source, [], old, new Date('2027-01-01T00:00:00Z')), undefined);
});

test('entities encoded twice are decoded', () => {
  assert.equal(clean('I-70 &amp;amp; SR 4 &amp; US 40 &amp;amp;#39;x'), "I-70 & SR 4 & US 40 'x");
});
