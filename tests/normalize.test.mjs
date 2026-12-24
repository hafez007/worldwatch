import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeSatellites, normalizeCaltrans } from '../scripts/normalize.mjs';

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
    video: 'https://example.test/cam.m3u8', refresh: 120, source: 'Caltrans',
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
