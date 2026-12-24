// Snapshots the camera list and satellite orbits into public/data.
// Run by the deploy workflow on a schedule. If a feed is badly broken this exits
// non-zero, the deploy stops, and the previously published site stays up.
import { mkdir, writeFile } from 'node:fs/promises';
import { mergeSatellites, normalizeCaltrans } from './normalize.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const MIN_CAMERAS = 500;
const MIN_SATELLITES = 50;

async function getJson(url, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i >= attempts) throw new Error(`${url}: ${err.message}`, { cause: err });
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

const orWarn = (fallback) => (err) => {
  console.warn('WARN', err.message);
  return fallback;
};

const cameras = (
  await Promise.all(
    Array.from({ length: 12 }, (_, i) => i + 1).map((d) => {
      const dd = String(d).padStart(2, '0');
      return getJson(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${dd}.json`)
        .then((json) => normalizeCaltrans(json, d))
        .catch(orWarn([]));
    }),
  )
).flat();

// CelesTrak asks clients to be gentle, so these go one at a time.
const groups = [];
for (const [kind, group] of [
  ['Space station', 'stations'],
  ['Navigation', 'gps-ops'],
  ['Weather', 'weather'],
  ['Bright satellite', 'visual'],
]) {
  const url = `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`;
  groups.push({ kind, records: await getJson(url, 2).catch(orWarn([])) });
}
const satellites = mergeSatellites(groups);

console.log(`${cameras.length} cameras, ${satellites.length} satellites`);
if (cameras.length < MIN_CAMERAS) throw new Error('Too few cameras; keeping the last deploy');
if (satellites.length < MIN_SATELLITES) throw new Error('Too few satellites; keeping the last deploy');

const generated = new Date().toISOString();
await mkdir(OUT, { recursive: true });
await writeFile(new URL('cameras.json', OUT), JSON.stringify({ generated, cameras }));
await writeFile(new URL('satellites.json', OUT), JSON.stringify({ generated, satellites }));
