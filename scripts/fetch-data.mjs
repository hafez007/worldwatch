// Snapshots the camera lists and satellite orbits into public/data.
// Run by the deploy workflow on a schedule. If the main feeds are badly broken this exits
// non-zero, the deploy stops, and the previously published site stays up.
import { mkdir, writeFile } from 'node:fs/promises';
import { mergeSatellites, packSource } from './normalize.mjs';
import { SOURCES, usable } from './sources.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const [OWNER, REPO] = (process.env.GITHUB_REPOSITORY ?? 'hafez007/worldwatch').split('/');
const SITE = `https://${OWNER}.github.io`;
const MIN_CALTRANS = 500;
const MIN_SATELLITES = 50;
const SAMPLES = 8;

async function request(url, headers = {}, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      if (i >= attempts) throw new Error(`${url}: ${err.message}`, { cause: err });
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}
const cache = new Map(); // several sources share one list
const get = {
  text(url, headers, encoding = 'utf-8') {
    if (!cache.has(url)) cache.set(url, request(url, headers).then((bytes) => new TextDecoder(encoding).decode(bytes)));
    return cache.get(url);
  },
  json: async (url, headers, encoding) => JSON.parse(await get.text(url, headers, encoding)),
};

// Asks for a few pictures the way a visitor's browser would, to skip sources that
// have moved, shut down, or do not allow their pictures on other sites.
async function works({ image, video }) {
  const url = image ?? video;
  try {
    const res = await fetch(url, {
      headers: { Referer: `${SITE}/`, Origin: SITE, 'User-Agent': 'Mozilla/5.0 (compatible; worldwatch)' },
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

let previous = [];
try {
  previous = JSON.parse(new TextDecoder().decode(await request(`${SITE}/${REPO}/data/cameras.json`, {}, 1))).sources ?? [];
} catch { /* first run, or an older format */ }

async function build(source) {
  try {
    const seen = new Set();
    const cameras = (await source.load(get))
      .filter((c) => usable(c, source.box) && !seen.has(c.id) && seen.add(c.id))
      .map((c) => ({ refresh: source.refresh, ...c }));
    if (!cameras.length) throw new Error('no usable cameras');
    if (source.browserOnly) { // its server turns scripts away, so there is nothing to sample
      console.log(`${source.id}: ${cameras.length} cameras, not sampled`);
      return packSource(source, cameras);
    }
    const step = Math.max(1, Math.floor(cameras.length / SAMPLES));
    const results = await Promise.all(cameras.filter((_, i) => i % step === 0).slice(0, SAMPLES).map(works));
    const good = results.filter((r) => r === 'ok').length;
    const note = `${source.id}: ${cameras.length} cameras, ${good}/${results.length} samples ok`;
    console.log(note, good === results.length ? '' : [...new Set(results.filter((r) => r !== 'ok'))].join('; '));
    if (good * 4 < results.length) throw new Error('too few pictures load');
    return packSource(source, cameras);
  } catch (err) {
    const old = previous.find((p) => p.id === source.id);
    console.warn(`WARN ${source.id}: ${err.message}. ${old ? 'Keeping the last good list.' : 'Left out.'}`);
    return old;
  }
}

// CelesTrak asks clients to be gentle, so these go one at a time.
async function loadSatellites() {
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

const [built, satellites] = await Promise.all([Promise.all(SOURCES.map(build)), loadSatellites()]);
const sources = built.filter(Boolean);
console.log(`${sources.reduce((n, s) => n + s.rows.length, 0)} cameras from ${sources.length} sources, ${satellites.length} satellites`);
if ((sources.find((s) => s.id === 'caltrans')?.rows.length ?? 0) < MIN_CALTRANS) throw new Error('Too few Caltrans cameras; keeping the last deploy');
if (satellites.length < MIN_SATELLITES) throw new Error('Too few satellites; keeping the last deploy');

const generated = new Date().toISOString();
await mkdir(OUT, { recursive: true });
await writeFile(new URL('cameras.json', OUT), JSON.stringify({ generated, sources }));
await writeFile(new URL('satellites.json', OUT), JSON.stringify({ generated, satellites }));
