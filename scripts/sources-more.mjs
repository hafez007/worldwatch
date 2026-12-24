// More official sources in the United States, mostly away from the roads.
// Same shape as SOURCES in sources.mjs.
import { clean, mediaUrl } from './normalize.mjs';

const DAY = 24 * 60 * 60_000;

// A rough outline of the lower 48, as [lon, lat]. Good enough to tell a US camera
// from a Canadian or Mexican one in a list that covers the whole continent.
const LOWER_48 = [
  [-124.8, 48.4], [-123.3, 48.2], [-123.2, 49], [-95.2, 49], [-95.15, 49.4], [-94.6, 48.7], [-92, 48.3],
  [-89.5, 48], [-88.4, 48.3], [-84.9, 46.9], [-83.9, 46], [-82.5, 45.3], [-82.1, 43.6], [-82.5, 42.6],
  [-83.1, 42], [-82.7, 41.7], [-79, 42.8], [-79, 43.3], [-76.8, 43.6], [-76.4, 44.1], [-74.7, 45],
  [-71.5, 45], [-70.3, 45.9], [-69.2, 47.45], [-67.8, 47.1], [-67.8, 45.7], [-66.9, 44.8], [-69, 43],
  [-70, 41], [-75, 35], [-81, 31], [-79.8, 25], [-81, 24.4], [-83, 29], [-89, 28.9], [-94, 29],
  [-97.1, 25.9], [-99.5, 27.5], [-101, 29.5], [-103, 29], [-104.5, 29.6], [-106.5, 31.8], [-108.2, 31.33],
  [-111, 31.33], [-114.8, 32.5], [-117.1, 32.5], [-120.7, 34.4], [-124.6, 40.4],
];
const inside = (lat, lon, ring) => ring.reduce((odd, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length];
  return (y1 > lat) !== (y2 > lat) && lon < x1 + (lat - y1) / (y2 - y1) * (x2 - x1) ? !odd : odd;
}, false);

export const inUSA = (lat, lon) => inside(lat, lon, LOWER_48)
  || (lat > 51 && lat < 72 && lon > -170 && lon < -141) // Alaska
  || (lat > 54.6 && lat < 60 && lon >= -141 && lon < -130) // Alaska panhandle, roughly
  || (lat > 18.8 && lat < 22.4 && lon > -160.4 && lon < -154.7) // Hawaii
  || (lat > 17.6 && lat < 18.6 && lon > -67.4 && lon < -64.5); // Puerto Rico and Virgin Islands

// National Park Service stills: [file under nps.gov, name, park, lat, lon].
// Positions are approximate.
const PARKS = [
  ['featurecontent/ard/webcams/images/acad.jpg', 'Air quality view', 'Acadia', 44.35, -68.21],
  ['featurecontent/ard/webcams/images/shen.jpg', 'Air quality view', 'Shenandoah', 38.53, -78.44],
  ['featurecontent/ard/webcams/images/grsm.jpg', 'Air quality view', 'Great Smoky Mountains', 35.56, -83.5],
  ['featurecontent/ard/webcams/images/maca.jpg', 'Air quality view', 'Mammoth Cave', 37.19, -86.1],
  ['featurecontent/ard/webcams/images/thro.jpg', 'Air quality view', 'Theodore Roosevelt', 46.98, -103.54],
  ['featurecontent/ard/webcams/images/bibe.jpg', 'Air quality view', 'Big Bend', 29.3, -103.25],
  ['featurecontent/ard/webcams/images/grca.jpg', 'Yavapai Point', 'Grand Canyon', 36.066, -112.118],
  ['featurecontent/ard/webcams/images/brca.jpg', 'Air quality view', 'Bryce Canyon', 37.593, -112.187],
  ['featurecontent/ard/webcams/images/jotr.jpg', 'Air quality view', 'Joshua Tree', 33.873, -115.901],
  ['featurecontent/ard/webcams/images/seki.jpg', 'Air quality view', 'Sequoia', 36.486, -118.566],
  ['featurecontent/ard/webcams/images/yose.jpg', 'Air quality view', 'Yosemite', 37.75, -119.6],
  ['featurecontent/ard/webcams/images/mora.jpg', 'Air quality view', 'Mount Rainier', 46.79, -121.74],
  ['featurecontent/ard/webcams/images/noca.jpg', 'Air quality view', 'North Cascades', 48.68, -121.3],
  ['featurecontent/ard/webcams/images/olym.jpg', 'Air quality view', 'Olympic', 47.8, -123.4],
  ['featurecontent/ard/webcams/images/dena.jpg', 'Air quality view', 'Denali', 63.33, -150.5],
  ['webcams-grca/camera.jpg', 'South Entrance Station', 'Grand Canyon', 36.0001, -112.1216],
  ['webcams-glac/ApgarLookout-01.jpg', 'Apgar Lookout', 'Glacier', 48.507, -114.034],
  ['webcams-glac/ApgarVillage.jpg', 'Apgar Village', 'Glacier', 48.528, -113.993],
  ['webcams-glac/LakeMcDonald1.jpg', 'Lake McDonald', 'Glacier', 48.528, -113.993],
  ['webcams-glac/lakemcdonaldptz.jpg', 'Lake McDonald pan camera', 'Glacier', 48.528, -113.993],
  ['webcams-glac/ApgarVisitorCenter.jpg', 'Apgar Visitor Center', 'Glacier', 48.523, -113.989],
  ['webcams-glac/WestEntrance.jpg', 'West Entrance', 'Glacier', 48.506, -113.988],
  ['webcams-glac/MiddleForkBridge.jpg', 'Middle Fork of the Flathead', 'Glacier', 48.496, -113.982],
  ['webcams-glac/Headquarters.jpg', 'Park Headquarters', 'Glacier', 48.496, -113.982],
  ['webcams-glac/StMaryPTZ.jpg', 'St. Mary Visitor Center', 'Glacier', 48.747, -113.439],
  ['webcams-glac/TwoMedicine.jpg', 'Two Medicine, Sinopah', 'Glacier', 48.486, -113.367],
  ['webcams-glac/TwoMedicine1.jpg', 'Two Medicine, Rising Wolf', 'Glacier', 48.486, -113.367],
  ['webcams-yell/mammoth_arch.jpg', 'Roosevelt Arch', 'Yellowstone', 45.029, -110.709],
  ['webcams-yell/mammoth_electric.jpg', 'Electric Peak', 'Yellowstone', 45.029, -110.709],
  ['webcams-yell/mammoth_parade.jpg', 'Mammoth Hot Springs', 'Yellowstone', 44.977, -110.701],
  ['webcams-yell/washburn_ne.jpg', 'Mount Washburn, northeast', 'Yellowstone', 44.798, -110.434],
  ['webcams-yell/washburn_sw.jpg', 'Mount Washburn, south', 'Yellowstone', 44.798, -110.434],
  ['webcams-yell/west_gate.jpg', 'West Entrance, leaving', 'Yellowstone', 44.659, -111.097],
  ['webcams-yell/west_into.jpg', 'West Entrance, arriving', 'Yellowstone', 44.659, -111.097],
  ['webcams-yell/east_out.jpg', 'East Entrance, leaving', 'Yellowstone', 44.5, -109.96],
  ['webcams-yell/east_in.jpg', 'East Entrance, arriving', 'Yellowstone', 44.5, -109.96],
  ['webcams-romo/bme.jpeg', 'Beaver Meadows Entrance', 'Rocky Mountain', 40.367, -105.562],
  ['webcams-romo/fre.jpg', 'Fall River Entrance', 'Rocky Mountain', 40.402, -105.587],
  ['webcams-romo/Grand_Lake_Entrance.jpg', 'Grand Lake Entrance', 'Rocky Mountain', 40.266, -105.833],
  ['webcams-romo/alpine_visitor_center.jpg', 'Alpine Visitor Center', 'Rocky Mountain', 40.441, -105.755],
  ['webcams-romo/kawuneeche_valley.jpeg', 'Kawuneeche Valley', 'Rocky Mountain', 40.27, -105.83],
  ['webcams-romo/longs_peak.jpg', 'Longs Peak', 'Rocky Mountain', 40.272, -105.557],
  ['webcams-romo/glacier_basin.jpeg', 'Continental Divide', 'Rocky Mountain', 40.329, -105.595],
];

// NOAA's Great Lakes stations: [camera, name, lake, lat, lon].
const LAKES = [
  ['apn01', 'Alpena Light', 'Lake Huron', 45.060359, -83.422986],
  ['tbi01', 'Thunder Bay Island', 'Lake Huron', 45.034817, -83.19415],
  ['srl01', 'Spectacle Reef Light', 'Lake Huron', 45.773104, -84.138083],
  ['wsl01', 'White Shoal Light', 'Lake Michigan', 45.84181, -85.1357],
  ['chi01', 'Harrison-Dever Crib, off Chicago', 'Lake Michigan', 41.916516, -87.572113],
  ['mcy01', 'Michigan City pier', 'Lake Michigan', 41.728913, -86.911559],
  ['shv01', 'South Haven pier', 'Lake Michigan', 42.401334, -86.287934],
  ['mkg08', 'Muskegon channel', 'Lake Michigan', 43.226847, -86.338736],
  ['mkglight01', 'Muskegon pier light', 'Lake Michigan', 43.22667, -86.34133],
  ['tol2-01', 'Toledo Light No. 2', 'Lake Erie', 41.825501, -83.193558],
];

export const parseMore = {
  parks: (rows = PARKS) => rows.map(([file, name, park, lat, lon]) => ({
    id: `nps-${file.split('/').pop().replace(/\.\w+$/, '')}`, name, place: `${park} National Park`,
    lat, lon, image: `https://www.nps.gov/${file}`,
  })),

  greatLakes: (rows = LAKES) => rows.map(([cam, name, lake, lat, lon]) => ({
    id: `glerl-${cam}`, name, place: lake, lat, lon, image: `https://www.glerl.noaa.gov/metdata/cams/${cam}.jpg`,
  })),

  // "active" stays true on sites that stopped long ago, so the date of the last picture decides.
  phenocam: ({ results }, now = Date.now()) => results
    .filter((c) => c.active && /^[\w.-]+$/.test(c.Sitename) && now - Date.parse(c.date_last) < 7 * DAY && inUSA(c.Lat, c.Lon))
    .map((c) => ({
      id: `phenocam-${c.Sitename}`, name: clean(c.sitemetadata?.site_description) || c.Sitename,
      place: 'Vegetation camera, United States', lat: c.Lat, lon: c.Lon,
      image: `https://phenocam.nau.edu/data/latest/${c.Sitename}.jpg`,
    })),

  austin: (rows) => rows
    .filter((c) => c.camera_status === 'TURNED_ON' && c.screenshot_address?.startsWith('https://cctv.austinmobility.io/'))
    .map((c) => ({
      id: `austin-${c.camera_id}`, name: clean(c.location_name), place: 'Austin, Texas',
      lat: c.location?.coordinates[1], lon: c.location?.coordinates[0], image: mediaUrl(c.screenshot_address),
    })),

  // The picture's file name is the camera's lasting key; the feed renumbers device_id.
  iowa: ({ features }) => features.flatMap(({ attributes: a, geometry: g }) => {
    const image = mediaUrl(a.ImageURL);
    if (!image || !/^https:\/\/[\w.-]+\.iowadot\.gov\//.test(image)) return [];
    const key = new URL(image).pathname.replace(/^\/snapshots\/public\/|\.jpe?g$/gi, '').replace(/[^\w-]+/g, '-');
    return [{
      id: `ia-${key}`, name: clean(a.Desc_) || clean(a.Route) || 'Traffic camera', place: 'Iowa',
      lat: g?.y, lon: g?.x, image,
    }];
  }),
};

const IOWA = 'https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras_View/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=json&resultRecordCount=1000';

export const MORE_SOURCES = [
  { id: 'nps', checkAll: true, name: 'National Park Service', kind: 'nature', refresh: 600, load: async () => parseMore.parks() },
  { id: 'glerl', checkAll: true, name: 'NOAA Great Lakes Environmental Research Laboratory', kind: 'nature', refresh: 1800, load: async () => parseMore.greatLakes() },
  {
    id: 'phenocam', name: 'PhenoCam Network, CC BY 4.0', kind: 'nature', refresh: 1800,
    async load(get) {
      const results = [];
      for (let offset = 0; offset < 5000; offset += 500) {
        const page = await get.json(`https://phenocam.nau.edu/api/cameras/?format=json&limit=500&offset=${offset}`);
        results.push(...page.results);
        if (!page.next) break;
      }
      return parseMore.phenocam({ results });
    },
  },
  { id: 'austin', checkAll: true, name: 'City of Austin, Texas, public domain', kind: 'road', refresh: 300, box: [30, -98.2, 30.7, -97.4], load: async (get) => parseMore.austin(await get.json('https://data.austintexas.gov/resource/b4k4-adkb.json?$limit=5000')) },
  {
    id: 'iowa', checkAll: true, name: 'Iowa Department of Transportation, CC BY 4.0', kind: 'road', refresh: 300, box: [40.3, -96.7, 43.6, -90.1],
    async load(get) {
      const features = [];
      for (let offset = 0; offset < 10_000;) {
        const page = await get.json(`${IOWA}&resultOffset=${offset}`);
        features.push(...page.features);
        if (!page.exceededTransferLimit || !page.features.length) break;
        offset += page.features.length;
      }
      return parseMore.iowa({ features });
    },
  },
];
