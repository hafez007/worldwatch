// Official camera sources. Every one is published on purpose by the agency that runs the
// cameras. Each entry fetches one list and returns plain camera objects:
//   { id, name, place, lat, lon, image, video, refresh }
// kind is 'road' or 'nature'. fit 'contain' suits very wide pictures. parts are id prefixes
// that can fail on their own.
import { createHash } from 'node:crypto';
import { clean, inBox, mediaUrl, normalizeCaltrans } from './normalize.mjs';
import { STATES as STATE_NAMES } from '../src/states.js';
import { MORE_SOURCES } from './sources-more.mjs';

const DAY = 24 * 60 * 60_000;
const num = (v) => Number.parseFloat(v);

const STATES = {
  Alabama: ['al', 'Alabama DOT'], Hawaii: ['hi', 'Hawaii DOT'], Indiana: ['in', 'Indiana DOT'],
  Kentucky: ['ky', 'TRIMARC Kentucky'], Ohio: ['oh', 'Ohio DOT'], Tennessee: ['tn', 'Tennessee DOT'],
};

// The United States, its territories and the waters around them, as [south, west, north, east].
// Some NOAA buoys sit far out at sea or off other countries.
const US_AREAS = [
  [37, -132, 50, -65], [24, -132, 37, -74], // lower 48
  [50, -180, 72, -129], [50, 172, 55, 180], // Alaska, both sides of the date line
  [15, -180, 30, -150], // Hawaii
  [17, -68.5, 22, -64], // Puerto Rico and the Virgin Islands
  [12, 144, 21, 147], [-16, -172, -11, -168], // Guam and the Marianas, American Samoa
];
export const inUS = (cam) => US_AREAS.some((area) => inBox(cam, area));

export function parseOpenTraffic(counties, code, state) {
  const seen = new Set();
  const out = [];
  for (const [county, list] of Object.entries(counties)) {
    for (const cam of list) {
      const url = cam.url?.startsWith('https:') ? mediaUrl(cam.url) : null;
      // /avl/ pictures are frozen snow plow frames. Ohio's list repeats TRIMARC's Kentucky cameras.
      if (!url || cam.markedForReview || seen.has(url) || url.includes('/avl/')) continue;
      if (code === 'oh' && new URL(url).hostname.endsWith('trimarc.org')) continue;
      seen.add(url);
      const live = cam.format === 'M3U8';
      const facing = /^[NSEW]{1,2}$/.test(cam.direction ?? '') ? ` (${cam.direction})` : '';
      out.push({
        // from the link, so saved cameras survive edits to the list
        id: `${code}-${createHash('sha1').update(url).digest('hex').slice(0, 10)}`, name: `${clean(cam.description) || 'Traffic camera'}${facing}`,
        place: /^other$/i.test(county) ? state : `${county}, ${state}`,
        lat: num(cam.latitude), lon: num(cam.longitude),
        image: live ? null : url, video: live ? url : null,
      });
    }
  }
  return out;
}

export const parse = {
  rivers: (json, now = Date.now()) => json
    .filter((c) => c.hideCam === false && now - Date.parse(c.newestImageDT) < DAY && c.smallDir)
    .map((c) => ({
      id: `usgs-${c.camId}`, name: clean(c.camName), place: `River camera, ${STATE_NAMES[c.stateAbrv] ?? 'United States'}`,
      lat: num(c.lat), lon: num(c.lng), image: mediaUrl(`${c.smallDir}${c.camId}_newest.jpg`),
    })),

  volcanoes: ({ webcams }, now = Date.now()) => webcams
    .filter((c) => c.hasImages === 'Y' && inUS({ lat: c.latitude, lon: c.longitude }) && now - c.lastImageTimestamp * 1000 < DAY)
    .map((c) => ({
      id: `volcano-${c.webcamCode}`, name: clean(c.webcamName),
      place: c.vName ? `${clean(c.vName)} volcano` : 'Volcano camera',
      lat: c.latitude, lon: c.longitude, image: mediaUrl(c.currentImageUrl),
    })),

  buoys: (json) => json.filter((c) => c.img && inUS({ lat: c.lat, lon: c.lng })).map((c) => ({
    id: `buoy-${c.id}`, name: clean(c.name), place: `Ocean buoy ${c.id}`,
    lat: c.lat, lon: c.lng, image: `https://www.ndbc.noaa.gov/buoycam.php?station=${encodeURIComponent(c.id)}`,
  })),

  // Some listed cameras belong to others, so only pictures on WSDOT's own server are used.
  washington: ({ features }) => features
    .filter((f) => /^https:\/\/images\.wsdot\.wa\.gov\//i.test(f.attributes.ImageURL ?? ''))
    .map(({ attributes: a, geometry: g }) => ({
      id: `wa-${a.CameraID}`, name: clean(a.CameraTitle), place: 'Washington',
      lon: g.x / 111319.49079, lat: Math.atan(Math.sinh(g.y / 6378137)) * 180 / Math.PI, image: mediaUrl(a.ImageURL),
    })),

  delaware: ({ videoCameras }) => videoCameras.filter((c) => c.enabled && c.status === 'Active').map((c) => ({
    id: `de-${c.id}`, name: clean(c.title), place: `${clean(c.county)}, Delaware`,
    lat: c.lat, lon: c.lon, video: mediaUrl(c.urls.m3u8s?.replace(':443/', '/')),
  })),
};

const US = [17, -180, 72, -60];
const OPEN_TRAFFIC = 'https://raw.githubusercontent.com/AidanWelch/OpenTrafficCamMap/master/cameras/USA.json';

export const SOURCES = [
  ...MORE_SOURCES,
  {
    id: 'caltrans', name: 'Caltrans', kind: 'road', box: [32, -125, 42.5, -114],
    parts: Array.from({ length: 12 }, (_, i) => `ca-${i + 1}-`),
    async load(get) {
      const lists = await Promise.all(Array.from({ length: 12 }, (_, i) => i + 1).map((d) =>
        get.json(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${String(d).padStart(2, '0')}.json`)
          .then((json) => normalizeCaltrans(json, d))
          .catch((err) => { console.warn('WARN', err.message); return []; })));
      return lists.flat();
    },
  },
  { id: 'usgs', name: 'U.S. Geological Survey', kind: 'nature', refresh: 900, box: [-15, -180, 72, 180], load: async (get) => parse.rivers(await get.json('https://api.waterdata.usgs.gov/nims/v0/cameras')) },
  { id: 'volcano', name: 'USGS Volcano Hazards Program', kind: 'nature', refresh: 600, load: async (get) => parse.volcanoes(await get.json('https://volcview.wr.usgs.gov/ashcam-api/webcamApi/webcams')) },
  { id: 'buoy', name: 'NOAA National Data Buoy Center', kind: 'nature', refresh: 1800, fit: 'contain', load: async (get) => parse.buoys(await get.json('https://www.ndbc.noaa.gov/buoycams.php')) },
  { id: 'wa', checkAll: true, name: 'Washington State DOT', kind: 'road', refresh: 300, box: [45, -125, 49.5, -116.5], load: async (get) => parse.washington(await get.json('https://data.wsdot.wa.gov/travelcenter/Cameras.json', 'windows-1252')) },
  { id: 'de', name: 'Delaware DOT', kind: 'road', box: [38, -76, 40, -74.9], load: async (get) => parse.delaware(await get.json('https://tmc.deldot.gov/json/videocamera.json')) },
  ...Object.entries(STATES).map(([state, [id, name]]) => ({
    id, name: `${name}, list by OpenTrafficCamMap`, kind: 'road', refresh: 120, box: US, checkAll: ['hi', 'tn', 'ky', 'oh'].includes(id),
    load: async (get) => parseOpenTraffic((await get.json(OPEN_TRAFFIC))[state] ?? {}, id, state),
  })),
];

export const usable = (cam, box = [-90, -180, 90, 180]) => Boolean(cam.image || cam.video) && inBox(cam, box);
