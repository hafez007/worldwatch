// Turns upstream feeds into the small JSON files the site reads.

const text = (v) => {
  const s = String(v ?? '').trim();
  return s === '' || /^not reported$/i.test(s) ? null : s;
};

// The site is served over HTTPS, so plain http media would be blocked.
const mediaUrl = (v) => {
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
      source: 'Caltrans',
    });
  }
  return cameras;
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
