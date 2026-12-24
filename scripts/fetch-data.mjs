// Snapshots the camera lists and satellite orbits into public/data.
// Run by the deploy workflow on a schedule. If the main feeds are badly broken, or the
// published lists cannot be read, this exits non-zero, the deploy stops, and the previously
// published site stays up.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { mergeSatellites, mergeSource } from './normalize.mjs';
import { SOURCES, usable } from './sources.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const [OWNER, REPO] = (process.env.GITHUB_REPOSITORY ?? 'hafez007/worldwatch').split('/');
const SITE = `https://${OWNER}.github.io`;
const MIN_CALTRANS = 500;
const MIN_SATELLITES = 50;
const SAMPLES = 8;
const HEADERS = { Referer: `${SITE}/`, Origin: SITE, 'User-Agent': 'Mozilla/5.0 (compatible; worldwatch)' };
const STALE = 3 * 24 * 60 * 60_000;

async function request(url, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      if (i >= attempts || err.status === 404) throw new Error(`${url}: ${err.message}`, { cause: err });
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}
function cached() { // several sources share one list
  const cache = new Map();
  const get = {
    text(url, encoding = 'utf-8') {
      if (!cache.has(url)) cache.set(url, request(url).then((bytes) => new TextDecoder(encoding).decode(bytes)));
      return cache.get(url);
    },
    json: async (url, encoding) => JSON.parse(await get.text(url, encoding)),
  };
  return get;
}

// Asks for a few pictures the way a visitor's browser would, to skip sources that
// have moved, shut down, or do not allow their pictures on other sites.
async function works({ image, video }) {
  const url = image ?? video;
  try {
    const res = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(15_000),
    });
    await res.body?.cancel();
    if (!res.ok) return `HTTP ${res.status}`;
    if (!image) return res.headers.get('access-control-allow-origin') ? 'ok' : 'video not allowed on other sites';
    if (/^same-/.test(res.headers.get('cross-origin-resource-policy') ?? '')) return 'picture not allowed on other sites';
    return /^image\//.test(res.headers.get('content-type') ?? '') ? 'ok' : `not a picture (${res.headers.get('content-type')})`;
  } catch (err) {
    return String(err.cause?.code || err.cause?.message || err.name);
  }
}

// For sources whose lists keep cameras that stopped: asks about every one and drops missing
// files, pictures older than three days, and the same "unavailable" card served for many cameras
// (real photos almost never match to the byte in size).
// Timeouts, server errors and refusals (often "too many requests") prove nothing about one
// camera, so those stay.
export async function dropDead(cameras, now) {
  const facts = new Map();
  const queue = [...cameras];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        const res = await fetch(c.image ?? c.video, { method: c.image ? 'HEAD' : 'GET', headers: HEADERS, signal: AbortSignal.timeout(10_000) });
        await res.body?.cancel();
        facts.set(c, { status: res.status, size: c.image ? res.headers.get('content-length') : null, date: c.image ? Date.parse(res.headers.get('last-modified')) : NaN });
      } catch { /* unknown */ }
    }
  }));
  const copies = new Map();
  for (const { size } of facts.values()) if (size) copies.set(size, (copies.get(size) ?? 0) + 1);
  return cameras.filter((c) => {
    const f = facts.get(c);
    return !f || !([404, 410].includes(f.status) || now - f.date > STALE || copies.get(f.size) > 5);
  });
}

const warn = (message) => console.log(`::warning::${message}`);

// Only a missing file means there is no earlier deploy. Guessing that after any other
// failure would publish without the lists we may need to fall back on.
async function loadPrevious() {
  try {
    const { sources } = JSON.parse(new TextDecoder().decode(await request(`${SITE}/${REPO}/data/sources.json`)));
    if (!Array.isArray(sources)) throw new Error('published sources.json has no sources');
    return sources;
  } catch (err) {
    if (err.cause?.status === 404) return [];
    throw err;
  }
}

async function build(source, get, previous, now) {
  let cameras = [];
  try {
    const seen = new Set();
    cameras = (await source.load(get))
      .filter((c) => usable(c, source.box) && !seen.has(c.id) && seen.add(c.id))
      .map((c) => ({ refresh: source.refresh, ...c }));
    if (cameras.length) {
      const step = Math.max(1, Math.floor(cameras.length / SAMPLES));
      const results = await Promise.all(cameras.filter((_, i) => i % step === 0).slice(0, SAMPLES).map(works));
      const good = results.filter((r) => r === 'ok').length;
      const note = `${source.id}: ${cameras.length} cameras, ${good}/${results.length} samples ok`;
      console.log(note, good === results.length ? '' : [...new Set(results.filter((r) => r !== 'ok'))].join('; '));
      if (good * 4 < results.length) throw new Error('too few pictures load');
    }
    if (source.checkAll) {
      const listed = cameras.length;
      cameras = await dropDead(cameras, now);
      console.log(`${source.id}: dropped ${listed - cameras.length} dead of ${listed}`);
    }
  } catch (err) {
    cameras = [];
    console.warn(`${source.id}: ${err.message}`);
  }
  return mergeSource(source, cameras, previous.find((p) => p.id === source.id), now, warn);
}

// CelesTrak asks clients to be gentle, so these go one at a time.
async function loadSatellites(get) {
  const groups = [];
  for (const [kind, group] of [
    ['Space station', 'stations'],
    ['Navigation', 'gps-ops'],
    ['Weather', 'weather'],
    ['Bright satellite', 'visual'],
  ]) {
    const url = `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`;
    groups.push({ kind, records: await get.json(url).catch((err) => { console.warn('WARN', err.message); return []; }) });
  }
  return mergeSatellites(groups);
}

export async function main(out = OUT) {
  const get = cached();
  const now = new Date();
  const previous = await loadPrevious();
  const [built, satellites] = await Promise.all([Promise.all(SOURCES.map((s) => build(s, get, previous, now))), loadSatellites(get)]);
  const sources = built.filter(Boolean);
  console.log(`${sources.reduce((n, s) => n + s.rows.length, 0)} cameras from ${sources.length} sources, ${satellites.length} satellites`);
  if ((sources.find((s) => s.id === 'caltrans')?.rows.length ?? 0) < MIN_CALTRANS) throw new Error('Too few Caltrans cameras; keeping the last deploy');
  if (satellites.length < MIN_SATELLITES) throw new Error('Too few satellites; keeping the last deploy');

  const generated = now.toISOString();
  await mkdir(out, { recursive: true });
  await writeFile(new URL('sources.json', out), JSON.stringify({ generated, sources }));
  await writeFile(new URL('satellites.json', out), JSON.stringify({ generated, satellites }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
