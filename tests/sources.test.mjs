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

test('buoys outside United States waters are left out', () => {
  const buoy = (id, lat, lng) => ({ id, name: id, lat, lng, img: 'x.jpg' });
  const out = parse.buoys([
    buoy('virginia', 36.6, -74.8), buoy('aleutians', 51.6, -172.1), buoy('hawaii', 17.1, -157.8), buoy('puerto-rico', 21.1, -64.9),
    buoy('mid-atlantic', 14.3, -46.1), buoy('campeche', 22.1, -94.1), buoy('bahamas', 27.6, -71.5), { ...buoy('dark', 36.6, -74.8), img: null },
  ]);
  assert.deepEqual(out.map((c) => c.name), ['virginia', 'aleutians', 'hawaii', 'puerto-rico']);
});

test('open dataset ids follow the link, not the position', () => {
  const row = (url) => ({ description: 'x', latitude: 30, longitude: -88, url, format: 'IMAGE_STREAM' });
  const ids = (list) => parseOpenTraffic({ Mobile: list }, 'al', 'Alabama').map((c) => c.id);
  const [, second] = ids([row('https://a.test/1.jpg'), row('https://a.test/2.jpg')]);
  assert.deepEqual(ids([row('https://a.test/2.jpg')]), [second]);
});

test('open dataset drops snow plow frames, and TRIMARC pictures from Ohio only', () => {
  const list = { X: ['https://a.test/avl/1.jpg', 'https://www.trimarc.org/1.jpg', 'https://a.test/2.jpg']
    .map((url) => ({ latitude: 39, longitude: -84, url, format: 'IMAGE_STREAM' })) };
  assert.deepEqual(parseOpenTraffic(list, 'oh', 'Ohio').map((c) => c.image), ['https://a.test/2.jpg']);
  assert.equal(parseOpenTraffic(list, 'ky', 'Kentucky').length, 2);
});

test('volcano cameras need a fresh picture and a place in the United States', () => {
  const now = Date.parse('2026-12-24T08:00:00Z');
  const cam = { webcamCode: 'a', webcamName: 'A', vName: 'Spurr', hasImages: 'Y', lastImageTimestamp: now / 1000 - 60, latitude: 61, longitude: -152, currentImageUrl: 'https://i.test/a.jpg' };
  const out = parse.volcanoes({ webcams: [cam, { ...cam, hasImages: 'N' }, { ...cam, lastImageTimestamp: 0 }, { ...cam, latitude: 19, longitude: -99 }] }, now);
  assert.equal(out.length, 1);
  assert.equal(out[0].place, 'Spurr volcano');
});

test('buoy pictures come from the station id', () => {
  const [cam] = parse.buoys([{ id: '44014', name: 'Virginia Beach', lat: 36.6, lng: -74.8, img: 'x.jpg' }]);
  assert.equal(cam.image, 'https://www.ndbc.noaa.gov/buoycam.php?station=44014');
  assert.equal(cam.lon, -74.8);
});

test('Washington keeps its own pictures and converts map metres', () => {
  const feature = (url) => ({ attributes: { CameraID: 1, CameraTitle: 'I-5', ImageURL: url }, geometry: { x: -13656007.1, y: 5719738.5 } });
  const out = parse.washington({ features: [feature('https://images.wsdot.wa.gov/a.jpg'), feature('https://www.tripcheck.com/a.jpg')] });
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].lat - 45.6) < 0.1 && Math.abs(out[0].lon + 122.67) < 0.1);
});

test('Delaware keeps active cameras and drops the port from the stream link', () => {
  const cam = { id: 'K1', title: 'DE 1', county: 'Kent', enabled: true, status: 'Active', lat: 39, lon: -75.4, urls: { m3u8s: 'https://v.test:443/live/K1/playlist.m3u8' } };
  const out = parse.delaware({ videoCameras: [cam, { ...cam, enabled: false }, { ...cam, status: 'Down' }] });
  assert.equal(out.length, 1);
  assert.equal(out[0].video, 'https://v.test/live/K1/playlist.m3u8');
});

test('rejects cameras with no place or picture', () => {
  assert.ok(!usable({ lat: NaN, lon: 1, image: 'x' }));
  assert.ok(!usable({ lat: 0, lon: 0, image: 'x' }));
  assert.ok(!usable({ lat: 1, lon: 1 }));
});
