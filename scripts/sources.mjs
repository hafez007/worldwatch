// Official camera sources. Every one is published on purpose by the agency that runs the
// cameras. Each entry fetches one list and returns plain camera objects:
//   { id, name, place, lat, lon, image, video, refresh }
// kind is 'road' or 'nature'. fit 'contain' suits very wide pictures.
import { clean, inBox, mediaUrl, normalizeCaltrans } from './normalize.mjs';
import { MORE_SOURCES } from './sources-more.mjs';

const DAY = 24 * 60 * 60_000;
const num = (v) => Number.parseFloat(v);
const tag = (xml, name) => clean(xml.match(new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`))?.[1]);

const STATES = {
  Alabama: ['al', 'Alabama DOT'], Hawaii: ['hi', 'Hawaii DOT'], Indiana: ['in', 'Indiana DOT'],
  Kentucky: ['ky', 'TRIMARC Kentucky'], Ohio: ['oh', 'Ohio DOT'], Tennessee: ['tn', 'Tennessee DOT'],
};

export function parseOpenTraffic(counties, code, state) {
  const seen = new Set();
  const out = [];
  for (const [county, list] of Object.entries(counties)) {
    for (const cam of list) {
      const url = cam.url?.startsWith('https:') ? mediaUrl(cam.url) : null;
      if (!url || cam.markedForReview || seen.has(url)) continue;
      seen.add(url);
      const live = cam.format === 'M3U8';
      const facing = /^[NSEW]{1,2}$/.test(cam.direction ?? '') ? ` (${cam.direction})` : '';
      out.push({
        id: `${code}-${out.length}`, name: `${clean(cam.description) || 'Traffic camera'}${facing}`,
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
      id: `usgs-${c.camId}`, name: clean(c.camName), place: `River camera, ${c.stateAbrv ?? 'United States'}`,
      lat: num(c.lat), lon: num(c.lng), image: mediaUrl(`${c.smallDir}${c.camId}_newest.jpg`),
    })),

  volcanoes: ({ webcams }, now = Date.now()) => webcams
    .filter((c) => c.hasImages === 'Y' && now - c.lastImageTimestamp * 1000 < DAY)
    .map((c) => ({
      id: `volcano-${c.webcamCode}`, name: clean(c.webcamName),
      place: c.vName ? `${clean(c.vName)} volcano` : 'Volcano camera',
      lat: c.latitude, lon: c.longitude, image: mediaUrl(c.currentImageUrl),
    })),

  buoys: (json) => json.filter((c) => c.img).map((c) => ({
    id: `buoy-${c.id}`, name: clean(c.name), place: `Ocean buoy ${c.id}`,
    lat: c.lat, lon: c.lng, image: `https://www.ndbc.noaa.gov/buoycam.php?station=${encodeURIComponent(c.id)}`,
  })),

  london: (json) => json.flatMap((c) => {
    const prop = Object.fromEntries(c.additionalProperties.map((p) => [p.key, p.value]));
    if (prop.available !== 'true') return [];
    return [{
      id: `tfl-${c.id.replace('JamCams_', '')}`, name: clean(c.commonName), place: 'London, England',
      lat: c.lat, lon: c.lon, image: mediaUrl(prop.imageUrl), video: mediaUrl(prop.videoUrl),
    }];
  }),

  finland: ({ features }) => features.filter((f) => f.properties.collectionStatus === 'GATHERING').flatMap((f) => {
    const [road, ...town] = clean(f.properties.name).split('_');
    const name = `${road.replace(/^(\D+)0*(\d+)$/, '$1 $2')} ${town.join(' ')}`.trim();
    const [lon, lat] = f.geometry.coordinates;
    return f.properties.presets.filter((p) => p.inCollection).map((p, i, all) => ({
      id: `fi-${p.id}`, name: all.length > 1 ? `${name}, view ${i + 1}` : name, place: 'Finland',
      lat, lon, image: `https://weathercam.digitraffic.fi/${p.id}.jpg`,
    }));
  }),

  sydney: ({ features }) => features.filter((f) => f.properties.href).map(({ id, geometry, properties: p }) => ({
    id: `nsw-${id}`, name: clean(p.title), place: 'New South Wales, Australia',
    lat: geometry.coordinates[1], lon: geometry.coordinates[0], image: mediaUrl(p.href),
  })),

  // Cameras lent by partners carry a credit and their own terms, so only DriveBC's own are used.
  britishColumbia: (json) => json.filter((c) => c.is_on && c.should_appear && !c.credit).map((c) => ({
    id: `bc-${c.id}`, name: clean(c.name), place: `${clean(c.region_name)}, British Columbia`,
    lat: c.location.coordinates[1], lon: c.location.coordinates[0], image: `https://www.drivebc.ca/images/${c.id}.jpg`,
  })),

  // Same here: only pictures on WSDOT's own server.
  washington: ({ features }) => features
    .filter((f) => /^https:\/\/images\.wsdot\.wa\.gov\//i.test(f.attributes.ImageURL ?? ''))
    .map(({ attributes: a, geometry: g }) => ({
      id: `wa-${a.CameraID}`, name: clean(a.CameraTitle), place: 'Washington',
      lon: g.x / 111319.49079, lat: Math.atan(Math.sinh(g.y / 6378137)) * 180 / Math.PI, image: mediaUrl(a.ImageURL),
    })),

  hongKong: (xml) => [...xml.matchAll(/<image>([\s\S]*?)<\/image>/g)].map(([, x]) => ({
    id: `hk-${tag(x, 'key')}`, name: tag(x, 'description').replace(/\s*\[\w+\]$/, ''), place: `${tag(x, 'district')}, Hong Kong`,
    lat: num(tag(x, 'latitude')), lon: num(tag(x, 'longitude')), image: mediaUrl(tag(x, 'url')),
  })),

  spain: (xml) => [...xml.matchAll(/<ns2:device [^>]*id="(\d+)"[^>]*>([\s\S]*?)<\/ns2:device>/g)].map(([, id, x]) => {
    const km = tag(x, 'kilometerPoint');
    const province = tag(x, 'province').toLowerCase().replace(/(^|[\s/-])\p{L}/gu, (m) => m.toUpperCase());
    return {
      id: `es-${id}`, name: `${tag(x, 'roadName') || 'Road camera'}${km ? ` km ${km}` : ''}`,
      place: province ? `${province}, Spain` : 'Spain',
      lat: num(tag(x, 'latitude')), lon: num(tag(x, 'longitude')), image: mediaUrl(tag(x, 'deviceUrl')),
    };
  }),

  norway: ({ features }) => features.filter((f) => f.properties.STATUS_STILL_IMAGE_AVAILABILITY === 'videoOrImagesAvailable').map((f) => {
    const p = f.properties;
    const toward = clean(p.ORIENTATION_DESCRIPTION);
    return {
      id: `no-${p.CAMERA_ID}`, name: `${clean(p.ROAD_NUMBER)} ${clean(p.DESCRIPTION)}${toward ? `, toward ${toward}` : ''}`.trim(),
      place: 'Norway', lat: f.geometry?.coordinates[1], lon: f.geometry?.coordinates[0], image: mediaUrl(p.STILL_IMAGE_URL),
    };
  }),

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
  { id: 'tfl', name: 'Powered by TfL Open Data', kind: 'road', refresh: 300, box: [51, -1, 52, 0.7], load: async (get) => parse.london(await get.json('https://api.tfl.gov.uk/Place/Type/JamCam')) },
  { id: 'fi', name: 'Fintraffic / digitraffic.fi, CC BY 4.0', kind: 'road', refresh: 600, box: [59, 19, 71, 32], load: async (get) => parse.finland(await get.json('https://tie.digitraffic.fi/api/weathercam/v1/stations', { 'Digitraffic-User': 'worldwatch' })) },
  { id: 'nsw', browserOnly: true, name: 'Transport for NSW, CC BY 4.0', kind: 'road', refresh: 60, box: [-38, 140, -27, 154.5], load: async (get) => parse.sydney(await get.json('https://data.livetraffic.com/cameras/traffic-cam.json')) },
  { id: 'bc', name: 'DriveBC, Open Government Licence - British Columbia', kind: 'road', refresh: 300, box: [48, -140, 61, -113], load: async (get) => parse.britishColumbia(await get.json('https://www.drivebc.ca/api/webcams/')) },
  { id: 'wa', name: 'Washington State DOT', kind: 'road', refresh: 300, box: [45, -125, 49.5, -116.5], load: async (get) => parse.washington(await get.json('https://data.wsdot.wa.gov/travelcenter/Cameras.json', {}, 'windows-1252')) },
  { id: 'hk', name: 'Hong Kong Transport Department / DATA.GOV.HK', kind: 'road', refresh: 120, box: [22, 113.7, 22.7, 114.6], load: async (get) => parse.hongKong(await get.text('https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml')) },
  { id: 'es', name: 'Dirección General de Tráfico, CC BY', kind: 'road', refresh: 300, box: [27, -19, 44, 5], load: async (get) => parse.spain(await get.text('https://nap.dgt.es/datex2/v3/dgt/DevicePublication/camaras_datex2_v37.xml')) },
  { id: 'no', name: 'Statens vegvesen, NLOD', kind: 'road', refresh: 120, box: [57.5, 4, 71.5, 31.5], load: async (get) => parse.norway(await get.json('https://ogckart-sn1.atlas.vegvesen.no/wfs?service=wfs&version=2.0.0&request=GetFeature&typeNames=datex_3_1:CctvSimple_v2&outputFormat=application/json&srsName=EPSG:4326')) },
  { id: 'de', name: 'Delaware DOT', kind: 'road', box: [38, -76, 40, -74.9], load: async (get) => parse.delaware(await get.json('https://tmc.deldot.gov/json/videocamera.json')) },
  ...Object.entries(STATES).map(([state, [id, name]]) => ({
    id, name: `${name}, list by OpenTrafficCamMap`, kind: 'road', refresh: 120, box: US,
    load: async (get) => parseOpenTraffic((await get.json(OPEN_TRAFFIC))[state] ?? {}, id, state),
  })),
];

export const usable = (cam, box = [-90, -180, 90, 180]) => Boolean(cam.image || cam.video) && inBox(cam, box);
