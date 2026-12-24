import assert from 'node:assert/strict';
import test from 'node:test';
import { SOURCES, usable } from '../scripts/sources.mjs';
import { inUSA, MORE_SOURCES, parseMore } from '../scripts/sources-more.mjs';

const source = (id) => MORE_SOURCES.find((s) => s.id === id);

test('ids are unique and every added source is listed', () => {
  assert.equal(new Set(SOURCES.map((s) => s.id)).size, SOURCES.length);
  for (const s of MORE_SOURCES) assert.ok(SOURCES.includes(s));
});

test('the built-in park and lake cameras are complete and in the United States', () => {
  for (const cameras of [parseMore.parks(), parseMore.greatLakes()]) {
    assert.equal(new Set(cameras.map((c) => c.id)).size, cameras.length);
    for (const c of cameras) assert.ok(usable(c) && inUSA(c.lat, c.lon) && c.name, c.id);
  }
});

test('the outline tells the United States from its neighbours', () => {
  for (const [lat, lon] of [[44.35, -68.21], [25.1, -80.6], [47.6, -122.3], [64.8, -147.7], [19.5, -155.5], [18.3, -65.8]]) {
    assert.ok(inUSA(lat, lon), `${lat},${lon}`);
  }
  for (const [lat, lon] of [[45.29, -75.77], [43.65, -79.38], [49.25, -123.1], [25.68, -100.3], [61, -135], [51.5, -0.1]]) {
    assert.ok(!inUSA(lat, lon), `${lat},${lon}`);
  }
});

test('PhenoCam keeps recent United States sites only', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const site = { Sitename: 'acadia', Lat: 44.3769, Lon: -68.2608, active: true, date_last: '2026-12-23', sitemetadata: { site_description: 'Acadia National Park' } };
  const out = parseMore.phenocam({ results: [
    site,
    { ...site, Sitename: 'old', date_last: '2025-08-26' },
    { ...site, Sitename: 'off', active: false },
    { ...site, Sitename: 'aafcottawacfiaf14e', Lat: 45.2921, Lon: -75.7664 },
    { ...site, Sitename: '../x' },
  ] }, now);
  assert.equal(out.length, 1);
  assert.equal(out[0].image, 'https://phenocam.nau.edu/data/latest/acadia.jpg');
  assert.equal(out[0].name, 'Acadia National Park');
});

test('PhenoCam reads every page', async () => {
  const asked = [];
  await source('phenocam').load({ json: async (url) => { asked.push(url); return { results: [], next: asked.length < 3 ? 'more' : null }; } });
  assert.equal(asked.length, 3);
  assert.match(asked[2], /offset=1000$/);
});

test('Austin keeps cameras that are turned on', () => {
  const cam = { camera_id: '229', location_name: ' BEN WHITE / LAMAR', camera_status: 'TURNED_ON', screenshot_address: 'https://cctv.austinmobility.io/image/229.jpg', location: { type: 'Point', coordinates: [-97.796661, 30.233683] } };
  const out = parseMore.austin([cam, { ...cam, camera_id: '230', camera_status: 'VOID' }, { ...cam, screenshot_address: 'https://other.test/1.jpg' }]);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].name, out[0].lat, out[0].lon], ['BEN WHITE / LAMAR', 30.233683, -97.796661]);
});

test('Iowa keys cameras by picture and keeps only Iowa DOT pictures', () => {
  const feature = (ImageURL) => ({ attributes: { ImageURL, Desc_: 'AM - US 30 @ MM 147' }, geometry: { x: -93.6, y: 42 } });
  const out = parseMore.iowa({ features: [
    feature('https://atmsqf.iowadot.gov/snapshots/public/metro/amtv01.jpg'),
    feature('https://other.test/1.jpg'),
    feature(null),
  ] });
  assert.deepEqual(out.map((c) => c.id), ['ia-metro-amtv01']);
});
