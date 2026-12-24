// Turns upstream feeds into the small JSON files the site reads.

const text = (v) => {
  const s = String(v ?? '').trim();
  return s === '' || /^not reported$/i.test(s) ? null : s;
};

// The site is served over HTTPS, so plain http media would be blocked.
export const mediaUrl = (v) => {
  const s = text(v);
  if (!s) return null;
  try {
    const url = new URL(s);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

export const clean = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&(amp;)+/g, '&').replace(/&#39;|&apos;/g, "'")
  .replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// Rejects missing coordinates and typos that land far from where the source operates.
export const inBox = ({ lat, lon }, [south, west, north, east]) =>
  lat >= south && lat <= north && lon >= west && lon <= east && !(lat === 0 && lon === 0);

export function normalizeCaltrans(payload, district) {
  const cameras = [];
  for (const { cctv } of payload?.data ?? []) {
    if (!cctv || String(cctv.inService) !== 'true') continue;
    const loc = cctv.location ?? {};
    const lat = Number.parseFloat(loc.latitude);
    const lon = Number.parseFloat(loc.longitude);
    // Reject missing coordinates and typos that land outside California.
    if (!(lat > 32 && lat < 42.5 && lon > -125 && lon < -114)) continue;
    const image = mediaUrl(cctv.imageData?.static?.currentImageURL);
    const video = mediaUrl(cctv.imageData?.streamingVideoURL);
    if (!image && !video) continue;
    const place = text(loc.nearbyPlace);
    const minutes = Number.parseFloat(cctv.imageData?.static?.currentImageUpdateFrequency);
    cameras.push({
      id: `ca-${district}-${cctv.index}`,
      name: text(loc.locationName) ?? 'Traffic camera',
      place: place ? `${place}, California` : 'California',
      lat,
      lon,
      image,
      video,
      refresh: minutes > 0 ? Math.max(30, minutes * 60) : 120,
    });
  }
  return cameras;
}

// Packs cameras into short rows. Most of the size is repeated text, so each source
// stores the start its links share once.
const sharedStart = (urls) => {
  let start = urls[0] ?? '';
  for (const url of urls) while (!url.startsWith(start)) start = start.slice(0, -1);
  return start;
};
export function packSource({ id, name, kind, fit }, cameras) {
  const image = sharedStart(cameras.flatMap((c) => c.image ?? []));
  const video = sharedStart(cameras.flatMap((c) => c.video ?? []));
  const cut = (url, start) => (url ? url.slice(start.length) : 0);
  const place = (n) => Math.round(n * 1e5) / 1e5;
  return {
    id, name, kind, fit, image, video,
    rows: cameras.map((c) => [c.id, c.name, c.place, place(c.lat), place(c.lon), cut(c.image, image), cut(c.video, video), c.refresh ?? 120]),
  };
}

// The reverse of packSource's row format, for reusing an earlier list.
const unpackRows = ({ image, video, rows }) => rows.map(([id, name, place, lat, lon, i, v, refresh]) =>
  ({ id, name, place, lat, lon, image: i === 0 ? null : image + i, video: v === 0 ? null : video + v, refresh }));

const KEEP_DAYS = 7;
const MIN_SHARE = 0.7;

// Packs a source's new cameras, falling back to the previous list for any part (an id
// prefix) that came back much smaller. `fetched` dates the list and `kept` dates the parts
// carried over, so an old list is dropped after a week instead of living for ever.
export function mergeSource(source, fresh, old, now = new Date(), warn = () => {}) {
  const before = old ? unpackRows(old) : [];
  const cameras = [];
  const kept = {};
  for (const prefix of source.parts ?? ['']) {
    const mine = fresh.filter((c) => c.id.startsWith(prefix));
    const theirs = before.filter((c) => c.id.startsWith(prefix));
    const label = prefix ? `${source.id} (${prefix})` : source.id;
    if (mine.length && mine.length >= theirs.length * MIN_SHARE) {
      cameras.push(...mine);
      continue;
    }
    const date = old?.kept?.[prefix] ?? old?.fetched;
    if (theirs.length && now - Date.parse(date) < KEEP_DAYS * 86_400_000) {
      cameras.push(...theirs);
      kept[prefix] = date;
      warn(`${label}: ${mine.length} cameras now, ${theirs.length} before. Keeping the list from ${date}.`);
    } else {
      cameras.push(...mine);
      if (!mine.length) warn(`${label}: no cameras. Left out.`);
      else warn(`${label}: shrunk from ${theirs.length} to ${mine.length} cameras, and the old list is too old to keep.`);
    }
  }
  if (!cameras.length) return undefined;
  // A source with a single part is only as new as that part.
  const fetched = kept[''] ?? now.toISOString();
  return { ...packSource(source, cameras), fetched, ...(Object.keys(kept).length && { kept }) };
}

export function mergeSatellites(groups) {
  const byId = new Map();
  for (const { kind, records } of groups) {
    for (const omm of records) {
      if (omm?.NORAD_CAT_ID && omm.MEAN_MOTION && !byId.has(omm.NORAD_CAT_ID)) {
        byId.set(omm.NORAD_CAT_ID, { kind, omm });
      }
    }
  }
  return [...byId.values()];
}
