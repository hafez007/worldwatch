// Runs the data job against a made-up internet.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { dropDead, main } from '../scripts/fetch-data.mjs';

const realTimeout = globalThis.setTimeout;
const realFetch = globalThis.fetch;
const DAY = 86_400_000;

const district = (d, n) => JSON.stringify({ data: Array.from({ length: n }, (_, i) => ({ cctv: {
  index: String(i), inService: 'true', location: { locationName: `D${d} ${i}`, latitude: '34', longitude: '-118' },
  imageData: { static: { currentImageURL: `https://cwwp2.dot.ca.gov/d${d}/${i}.jpg` } },
} })) });

// Every district has `n` cameras unless `counts` says otherwise; null means it is down.
// The other camera feeds are always down.
async function run({ previous, counts = {}, n = 100 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ww-'));
  const log = [];
  const { log: realLog, warn: realWarn } = console;
  console.log = console.warn = (...args) => log.push(args.join(' '));
  globalThis.setTimeout = (f) => realTimeout(f, 0);
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/data/sources.json')) {
      if (previous === undefined) return new Response('', { status: 404 });
      if (typeof previous === 'number') return new Response('', { status: previous });
      return new Response(JSON.stringify(previous));
    }
    if (u.includes('celestrak')) return new Response(JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ NORAD_CAT_ID: u.length * 100 + i, MEAN_MOTION: 1 }))));
    const d = u.match(/cctvStatusD(\d+)/)?.[1];
    if (d) {
      const count = Number(d) in counts ? counts[Number(d)] : n;
      return count === null ? new Response('', { status: 503 }) : new Response(district(Number(d), count));
    }
    if (u.startsWith('https://cwwp2.dot.ca.gov/')) return new Response('x', { headers: { 'content-type': 'image/jpeg' } });
    return new Response('', { status: 503 });
  };
  try {
    const out = pathToFileURL(`${dir}/`);
    await main(out);
    return { log, ...JSON.parse(await readFile(new URL('sources.json', out), 'utf8')) };
  } finally {
    Object.assign(console, { log: realLog, warn: realWarn });
    globalThis.setTimeout = realTimeout;
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
}

const inDistrict = (result, d) => result.sources[0].rows.filter((r) => r[0].startsWith(`ca-${d}-`));
const aged = (result, days) => ({ sources: result.sources.map((s) => ({ ...s, fetched: new Date(Date.now() - days * DAY).toISOString() })) });

test('a first run needs no earlier file', async () => {
  const result = await run();
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].rows.length, 1200);
  assert.ok(result.sources[0].fetched);
  assert.ok(result.log.some((l) => l.startsWith('::warning::wa: no cameras')));
});

test('the job fails when the earlier file cannot be read', async () => {
  await assert.rejects(run({ previous: 500 }), /HTTP 500/);
  await assert.rejects(run({ previous: {} }), /no sources/);
});

test('a district that is down or shrunk keeps its own old cameras', async () => {
  const first = await run();
  const next = await run({ previous: first, counts: { 7: null, 3: 3, 4: 90 } });
  assert.equal(inDistrict(next, 7).length, 100);
  assert.equal(inDistrict(next, 3).length, 100);
  assert.equal(inDistrict(next, 4).length, 90);
  assert.deepEqual(Object.keys(next.sources[0].kept), ['ca-3-', 'ca-7-']);
  assert.ok(next.log.some((l) => l.startsWith('::warning::caltrans (ca-7-)')));
});

test('a kept district keeps its first date and is dropped after a week', async () => {
  const first = aged(await run(), 6);
  const second = await run({ previous: first, counts: { 7: null } });
  assert.equal(second.sources[0].kept['ca-7-'], first.sources[0].fetched);
  const third = await run({ previous: second, counts: { 7: null } });
  assert.equal(third.sources[0].kept['ca-7-'], first.sources[0].fetched);
  third.sources[0].kept['ca-7-'] = new Date(Date.now() - 8 * DAY).toISOString();
  const fourth = await run({ previous: third, counts: { 7: null } });
  assert.equal(inDistrict(fourth, 7).length, 0);
  assert.equal(inDistrict(fourth, 1).length, 100);
});

test('an old list cannot satisfy the Caltrans minimum', async () => {
  const down = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, null]));
  const first = await run();
  assert.equal((await run({ previous: aged(first, 6), counts: down })).sources[0].rows.length, 1200);
  await assert.rejects(run({ previous: aged(first, 8), counts: down }), /Too few Caltrans/);
});

test('dead cameras are dropped, and doubtful ones stay', async () => {
  const now = Date.now();
  const modified = (days) => ({ 'last-modified': new Date(now - days * DAY).toUTCString() });
  const answers = {
    good: { headers: { 'content-length': '900', ...modified(0) } }, plain: {}, gone: { status: 404 }, busy: { status: 503 }, refused: { status: 403 },
    old: { headers: modified(9) }, stream: { headers: modified(9) },
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`card${i}`, { headers: { 'content-length': '500', ...modified(0) } }])),
  };
  globalThis.fetch = async (url) => new Response(null, answers[String(url).split('/').pop()]);
  try {
    const cams = Object.keys(answers).map((id) => ({ id, image: id === 'stream' ? null : `https://x.test/${id}`, video: id === 'stream' ? 'https://x.test/stream' : null }));
    assert.deepEqual((await dropDead(cams, now)).map((c) => c.id), ['good', 'plain', 'busy', 'refused', 'stream']);
  } finally {
    globalThis.fetch = realFetch;
  }
});
