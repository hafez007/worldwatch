import { ScreenSpaceEventHandler, ScreenSpaceEventType } from 'cesium';
import { h, icon } from './dom.js';
import { createFeed } from './feed.js';
import { createGlobe } from './globe.js';
import { createCameraLayer } from './layers/cameras.js';
import { createPoliceLayer } from './layers/police.js';
import { createSatelliteLayer } from './layers/satellites.js';
import { createTrafficLayer } from './layers/traffic.js';
import { createWeatherLayer } from './layers/weather.js';
import { createSearch } from './search.js';
import { unpackCameras } from './unpack.js';

const WALL_MAX = 6;
const FLAG_MS = 10 * 60_000;
const phone = matchMedia('(pointer: coarse)').matches;
// Several live videos at once can use up a phone's memory; the rest show stills.
const WALL_LIVE = phone ? 1 : WALL_MAX;
const $ = (id) => document.getElementById(id);
const [tools, panel, card, wallEl, dock, tooltip, toastEl] =
  ['tools', 'panel', 'card', 'wall', 'dock', 'tooltip', 'toast'].map($);

const store = {
  get(key) {
    try {
      const value = JSON.parse(localStorage.getItem(`worldwatch.${key}`));
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  },
  has(key) {
    try { return localStorage.getItem(`worldwatch.${key}`) !== null; } catch { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(`worldwatch.${key}`); } catch { /* private mode */ }
  },
  set(key, value) {
    try { localStorage.setItem(`worldwatch.${key}`, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 5000);
}

// parse throws on a file it cannot use, so a bad one never stops the page.
async function loadData(name, label, parse) {
  try {
    const res = await fetch(`./data/${name}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parse((await res.json())[name]);
  } catch (err) {
    console.error(name, err);
    toast(`Could not load ${label}.`);
    return [];
  }
}

const orbits = (list) => {
  if (!list.every((entry) => entry?.omm)) throw new Error('unknown format');
  return list;
};
const data = Promise.all([loadData('sources', 'cameras', unpackCameras), loadData('satellites', 'satellites', orbits)]);
let globe;
try {
  globe = createGlobe($('globe'), $('credits'));
} catch (err) {
  $('loading').replaceChildren(h('p', {}, 'This browser could not start 3D graphics. Try turning on hardware acceleration.'));
  throw err;
}
globe.scene.canvas.addEventListener('webglcontextlost', () => {
  document.body.append(h('div', { id: 'lost', role: 'alert' },
    h('p', {}, 'The 3D view stopped. Your device may be low on memory.'),
    h('button', { type: 'button', textContent: 'Reload', onclick: () => location.reload() })));
});
const [cameras, satellites] = await data;
const cameraById = new Map(cameras.map((c) => [c.id, c]));
const roadLayer = createCameraLayer(globe.scene, cameras.filter((c) => c.kind === 'road'), { live: '#54e0a0', still: '#f3c365' });
const natureLayer = createCameraLayer(globe.scene, cameras.filter((c) => c.kind === 'nature'), { live: '#ff8fc7', still: '#ff8fc7' });
const layerOf = (camera) => (camera.kind === 'nature' ? natureLayer : roadLayer);
const satelliteLayer = createSatelliteLayer(globe.scene, satellites);
const weatherLayer = createWeatherLayer(globe, toast);
const policeLayer = createPoliceLayer(globe.scene, toast);

// A key typed in here stays in this browser. A key built into the site is public.
const tomtomKey = () => {
  try { return localStorage.getItem('worldwatch.tomtom') || import.meta.env.VITE_TOMTOM_KEY || ''; } catch { return import.meta.env.VITE_TOMTOM_KEY || ''; }
};
const trafficLayer = createTrafficLayer(globe, {
  getKey: tomtomKey,
  onError: toast,
  onRejected() {
    store.remove('tomtom');
    toast('TomTom did not accept that key.');
    setPanel('traffic');
  },
});

/* ---------- layer dock ---------- */
const LAYERS = [
  ['camera', 'Roads', '#54e0a0', true, roadLayer.setVisible],
  ['nature', 'Nature', '#ff8fc7', true, natureLayer.setVisible],
  ['traffic', 'Traffic', '#ff6b5e', false, trafficLayer.setVisible],
  ['police', 'Police', '#7da2ff', true, policeLayer.setVisible],
  ['weather', 'Weather', '#6fb7ff', false, weatherLayer.setVisible],
  ['satellite', 'Satellites', '#b79cff', false, satelliteLayer.setVisible],
  ['night', 'Night', '#f3c365', true, globe.setNight],
  ['labels', 'Labels', '#ff8f70', true, globe.setLabels],
];
const layersOn = new Set(store.has('layers.v2') ? store.get('layers.v2') : LAYERS.filter((l) => l[3]).map((l) => l[0]));
for (const [name, label, tint, , apply] of LAYERS) {
  let on = layersOn.has(name);
  const button = h('button', { type: 'button' }, icon(name), label);
  button.style.setProperty('--tint', tint);
  const sync = () => { button.setAttribute('aria-pressed', on); apply(on); };
  button.onclick = () => {
    on = !on;
    sync();
    layersOn[on ? 'add' : 'delete'](name);
    store.set('layers.v2', [...layersOn]);
    if (!on && cardLayer === name) closeCard();
    if (name === 'traffic') onTrafficToggled(on);
  };
  dock.append(button);
  sync();
}

/* ---------- title and colour guide ---------- */
$('intro').append(h('h1', {}, 'Worldwatch'),
  h('p', {}, cameras.length ? `${cameras.length.toLocaleString()} public cameras across the USA` : 'Public cameras across the USA'),
  h('ul', {}, ...[['#54e0a0', 'Live video'], ['#f3c365', 'Road picture'], ['#ff8fc7', 'Nature'], ['#7da2ff', 'Police, California']].map(([color, label]) => {
    const dot = h('i');
    dot.style.background = color;
    return h('li', {}, dot, label);
  })));

/* ---------- info card ---------- */
let closeCard = () => {};
let cardLayer = null; // the layer whose card is open, so it can close along with it
let returnFocus = null;
const row = (term, value) => h('dl', { className: 'meta' }, h('dt', {}, term), h('dd', {}, value));

function showCard(title, subtitle, ...body) {
  const close = h('button', { type: 'button', className: 'x', ariaLabel: 'Close', textContent: '×', onclick: () => closeCard() });
  card.replaceChildren(h('header', {}, h('div', {}, h('h2', {}, title), h('small', {}, subtitle)), close), ...body.filter(Boolean));
  card.hidden = false;
  card.scrollTop = 0;
  card.focus({ preventScroll: true });
}

function hideCard() {
  const hadFocus = card.contains(document.activeElement);
  card.hidden = true;
  cardLayer = null;
  closeCard = () => {};
  if (hadFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
}

// Remembers the control that opened a card, to go back to it afterwards.
function startCard() {
  const from = document.activeElement;
  closeCard();
  if (from && from !== document.body && !card.contains(from) && !panel.contains(from)) returnFocus = from;
  else if (panel.contains(from)) returnFocus = toolButtons.get(panelName) ?? null;
  setPanel(null);
}

function openCamera(camera, { fly = false } = {}) {
  const replacing = location.hash.startsWith('#cam=');
  startCard();
  const meter = createMeter(camera);
  const feed = createFeed(camera, {
    controls: true,
    onPolice: (status, score) => { meter.set(status, score); onPolice(camera, score); },
  });
  const button = (label, onclick) => h('button', { type: 'button', textContent: label, onclick });
  const wallBtn = button('', () => { toggleWall(camera.id); sync(); });
  const saveBtn = button('', () => { toggleSaved(camera.id); sync(); });
  const sync = () => {
    wallBtn.textContent = wall.has(camera.id) ? 'On wall' : 'Add to wall';
    saveBtn.textContent = saved.includes(camera.id) ? 'Saved' : 'Save';
  };
  sync();
  const views = layerOf(camera).at(camera.id);
  const switcher = views.length > 1 ? h('div', { className: 'views' }, 'Views', ...views.map((view, i) => {
    const b = button(String(i + 1), () => openCamera(view));
    b.title = b.ariaLabel = view.name;
    b.setAttribute('aria-pressed', view === camera);
    return b;
  })) : null;
  showCard(camera.name, camera.place, feed.el, switcher, camera.video ? meter.el : null, row('Source', camera.source),
    h('div', { className: 'actions' }, button('Zoom to it', () => globe.flyTo(camera.lon, camera.lat, 1800)), wallBtn, saveBtn));
  layerOf(camera).select(camera.id);
  // Opening adds a step, so the Back button closes the card instead of leaving the site.
  history[replacing ? 'replaceState' : 'pushState'](null, '', `#cam=${encodeURIComponent(camera.id)}`);
  // A buoy up close is a dot on empty water, so stay high enough to see a coast.
  if (fly) globe.flyTo(camera.lon, camera.lat, camera.sourceId === 'buoy' ? 700_000 : 9000);
  closeCard = () => {
    feed.destroy();
    layerOf(camera).select(null);
    history.replaceState(null, '', location.pathname + location.search);
    hideCard();
  };
}

function openIncident(incident) {
  startCard();
  const updated = policeLayer.updated();
  const minutes = updated && Math.round((Date.now() - updated) / 60_000);
  showCard(incident.type, [incident.place, incident.area].filter(Boolean).join(', '),
    row('Reported', incident.time),
    row('List updated', !updated ? 'Unknown' : minutes < 1 ? 'Just now' : `${minutes} min ago`),
    row('Source', 'California Highway Patrol'),
    h('div', { className: 'actions' }, h('button', { type: 'button', textContent: 'Zoom to it', onclick: () => globe.flyTo(incident.lon, incident.lat, 1800) })));
  cardLayer = 'police';
  closeCard = hideCard;
}

function openSatellite(sat) {
  startCard();
  const stats = h('div');
  const update = () => {
    const now = satelliteLayer.describe(sat);
    stats.replaceChildren(
      row('Altitude', now ? `${Math.round(now.altitude).toLocaleString()} km` : 'Unknown'),
      row('Speed', now ? `${now.speed.toFixed(2)} km/s` : 'Unknown'),
      row('Orbit time', `${Math.round(sat.period)} min`));
  };
  update();
  const timer = setInterval(update, 1000);
  showCard(sat.name, sat.kind, stats);
  cardLayer = 'satellite';
  satelliteLayer.select(sat);
  closeCard = () => {
    clearInterval(timer);
    satelliteLayer.select(null);
    hideCard();
  };
}

/* ---------- police lights ---------- */
const flagged = new Map();

// Blue lights mean police in California. Elsewhere fire crews and ambulances use them too.
const lightsLabel = (camera) => (camera.sourceId === 'caltrans' ? 'Possible police lights' : 'Possible emergency lights');

// Reads the live picture for blue flashing lights. It is a hint, not proof.
function createMeter(camera) {
  const label = h('span', { role: 'status' });
  const say = (words) => { if (label.textContent !== words) label.textContent = words; };
  const fill = h('i');
  const bar = h('div', { className: 'bar', role: 'meter', ariaLabel: 'Flashing blue lights', ariaValueMin: '0', ariaValueMax: '100' }, fill);
  const el = h('div', { className: 'meter' }, h('div', {}, h('span', {}, 'Cop meter'), label), bar);
  let shown = 0;
  const set = (status, score = 0) => {
    if (status === 'watching') {
      shown = score > shown ? score : shown * 0.94; // rise at once, fall gently
      say(shown >= 0.95 ? lightsLabel(camera) : shown > 0.5 ? 'Something is flashing' : 'No flashing seen');
    } else {
      shown = 0;
      say({ learning: 'Learning the picture', waiting: 'Waiting for live video', unavailable: 'Live video unavailable' }[status]);
    }
    fill.style.transform = `scaleX(${shown})`;
    bar.setAttribute('aria-valuenow', Math.round(shown * 100));
    el.toggleAttribute('data-hot', shown >= 0.95);
  };
  set('waiting');
  return { el, set };
}

function onPolice(camera, score) {
  if (score !== 1) return;
  const before = flagged.get(camera.id);
  clearTimeout(before);
  flagged.set(camera.id, setTimeout(() => {
    flagged.delete(camera.id);
    layerOf(camera).flag(camera.id, false);
    wall.get(camera.id)?.tile.removeAttribute('data-police');
  }, FLAG_MS));
  wall.get(camera.id)?.tile.setAttribute('data-police', '');
  if (before) return;
  layerOf(camera).flag(camera.id, true);
  toast(`${lightsLabel(camera)}: ${camera.name}`);
}

/* ---------- live traffic key ---------- */
function onTrafficToggled(on) {
  if (!on) { if (panelName === 'traffic') setPanel(null); return; }
  if (!tomtomKey()) setPanel('traffic');
  else if (!trafficLayer.isNear()) toast('Zoom in to see traffic.');
}

function trafficPanel() {
  const input = h('input', { type: 'password', placeholder: 'TomTom API key', ariaLabel: 'TomTom API key', autocomplete: 'off' });
  const form = h('form', {}, input, h('div', { className: 'actions' }, h('button', { type: 'submit', textContent: 'Turn on live traffic' })));
  form.onsubmit = (e) => {
    e.preventDefault();
    const key = input.value.trim();
    if (!key) return;
    try { localStorage.setItem('worldwatch.tomtom', key); } catch { toast('This browser is blocking storage, so the key cannot be kept.'); }
    trafficLayer.rebuild();
    setPanel(null);
    if (!trafficLayer.isNear()) toast('Zoom in to see traffic.');
  };
  return [h('h2', {}, 'Live traffic'),
    h('p', { className: 'note' }, 'Road lines are on; zoom in to see them. For green, yellow and red live speeds, paste a free key from ',
      h('a', { href: 'https://developer.tomtom.com/', target: '_blank', rel: 'noopener' }, 'developer.tomtom.com'), '. It stays in this browser.'),
    form];
}

/* ---------- video wall ---------- */
const wall = new Map();
// Saved ids that are not in today's list are kept for when their camera comes back.
const absent = store.get('wall').filter((id) => !cameraById.has(id));

const wallFeed = (camera, live) => createFeed(camera, { live, scan: !phone, onPolice: (_, score) => onPolice(camera, score) });
// A camera with no still picture shows nothing until it is the one playing.
const isWaiting = (entry) => !entry.live && Boolean(entry.camera.video) && !entry.camera.image;
const labelTile = (entry) => { entry.open.ariaLabel = `${isWaiting(entry) ? 'Play' : 'Open'} ${entry.camera.name}`; };

function setLive(entry, live) {
  entry.feed.destroy();
  entry.feed = wallFeed(entry.camera, live);
  entry.live = live;
  entry.tile.prepend(entry.feed.el);
  labelTile(entry);
}

function playTile(entry) {
  for (const other of wall.values()) if (other.live) setLive(other, false);
  setLive(entry, true);
}

function addToWall(camera) {
  const live = Boolean(camera.video) && [...wall.values()].filter((entry) => entry.live).length < WALL_LIVE;
  const entry = { camera, live, feed: wallFeed(camera, live) };
  entry.open = h('button', { type: 'button', className: 'open', onclick: () => (isWaiting(entry) ? playTile(entry) : openCamera(camera, { fly: true })) });
  entry.tile = h('figure', {}, entry.feed.el, h('figcaption', {}, camera.name), entry.open,
    h('button', { type: 'button', className: 'x', ariaLabel: `Remove ${camera.name} from wall`, textContent: '×', onclick: () => toggleWall(camera.id) }));
  labelTile(entry);
  wall.set(camera.id, entry);
  if (flagged.has(camera.id)) entry.tile.setAttribute('data-police', '');
  wallEl.append(entry.tile);
  wallEl.hidden = false;
}

function toggleWall(id) {
  const entry = wall.get(id);
  if (entry) {
    entry.feed.destroy();
    entry.tile.remove();
    wall.delete(id);
    wallEl.hidden = wall.size === 0;
    const next = entry.live && [...wall.values()].find(isWaiting);
    if (next) setLive(next, true);
  } else if (wall.size >= WALL_MAX) {
    toast(`The wall holds ${WALL_MAX} cameras. Remove one first.`);
  } else {
    addToWall(cameraById.get(id));
  }
  store.set('wall', [...wall.keys(), ...absent]);
}

/* ---------- saved ---------- */
let saved = store.get('saved');
function toggleSaved(id) {
  saved = saved.includes(id) ? saved.filter((s) => s !== id) : [...saved, id];
  store.set('saved', saved);
}

/* ---------- search and saved panels ---------- */
let panelName = null;
let lastSearch = '';
const SEARCH_MAX = 60;
const search = createSearch(cameras);
const toolButtons = new Map();

function cameraList(items, empty) {
  if (!items.length) return h('p', { className: 'note' }, empty);
  return h('ul', {}, ...items.map((c) =>
    h('li', {}, h('button', { type: 'button', onclick: () => openCamera(c, { fly: true }) }, c.name, h('small', {}, c.place)))));
}

// Good camera sites whose terms or technology keep them off this map.
const ELSEWHERE = [
  ['ALERTCalifornia', 'https://cameras.alertcalifornia.org/', 'Wildfire cameras on California peaks'],
  ['Windy Webcams', 'https://www.windy.com/webcams', 'Weather, airport and skyline cameras'],
  ['SkylineWebcams', 'https://www.skylinewebcams.com/', 'Beaches, landmarks and city squares'],
  ['EarthCam', 'https://www.earthcam.com/', 'Famous places, live'],
];
const roadStates = () => [...new Set(cameras.filter((c) => c.kind === 'road').map((c) => c.place.split(', ').pop()))].sort().join(', ');
const elsewhere = () => h('div', {},
  h('p', { className: 'note' }, `${cameras.length.toLocaleString()} cameras from ${new Set(cameras.map((c) => c.sourceId)).size} public sources. More on other sites:`),
  h('ul', {}, ...ELSEWHERE.map(([name, href, about]) =>
    h('li', {}, h('a', { href, target: '_blank', rel: 'noopener' }, name, h('small', {}, about))))));

function setPanel(name) {
  panelName = name;
  for (const key of ['search', 'saved']) toolButtons.get(key)?.setAttribute('aria-pressed', key === name);
  panel.hidden = !name;
  if (name) closeCard();
  if (name === 'traffic') panel.replaceChildren(...trafficPanel());
  else if (name === 'saved') {
    panel.replaceChildren(h('h2', {}, 'Saved cameras'),
      cameraList(saved.map((id) => cameraById.get(id)).filter(Boolean), 'Open a camera and press Save to keep it here.'));
  } else if (name === 'search') {
    const results = h('div');
    const input = h('input', { type: 'search', value: lastSearch, placeholder: 'Road, river, volcano or place', ariaLabel: 'Search cameras' });
    input.oninput = () => {
      lastSearch = input.value;
      if (!lastSearch.trim()) return results.replaceChildren(elsewhere());
      const hits = search(lastSearch);
      if (!hits.length) return results.replaceChildren(h('p', { className: 'note' }, `No cameras match that. Road cameras cover ${roadStates()}.`), elsewhere());
      results.replaceChildren(cameraList(hits.slice(0, SEARCH_MAX)));
      if (hits.length > SEARCH_MAX) results.append(h('p', { className: 'note' }, `Showing ${SEARCH_MAX} of ${hits.length}. Add a word to narrow it down.`));
    };
    panel.replaceChildren(input, results);
    input.oninput();
    input.focus();
    input.select();
  }
}

/* ---------- toolbar ---------- */
const spin = (on) => { globe.setSpin(on); toolButtons.get('spin').setAttribute('aria-pressed', on); };
const togglePanel = (name) => () => setPanel(panelName === name ? null : name);
for (const [name, label, onclick] of [
  ['search', 'Search cameras', togglePanel('search')],
  ['saved', 'Saved cameras', togglePanel('saved')],
  ['random', 'Random camera', () => cameras.length && openCamera(cameras[Math.floor(Math.random() * cameras.length)], { fly: true })],
  ['home', 'Whole country', () => { spin(false); globe.home(); }],
  ['spin', 'Spin the globe', () => spin(!globe.isSpinning())],
  ['full', 'Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())],
]) {
  if (name === 'full' && !document.fullscreenEnabled) continue; // iPhones cannot do this for a page
  const button = h('button', { type: 'button', title: label, ariaLabel: label, onclick }, icon(name));
  toolButtons.set(name, button);
  tools.append(button);
}
const zoomBy = (factor) => { spin(false); globe.zoom.by(factor); };
for (const [name, label, factor] of [['plus', 'Zoom in', 0.5], ['minus', 'Zoom out', 2]]) {
  $('zoom').append(h('button', { type: 'button', title: label, ariaLabel: label, onclick: () => zoomBy(factor) }, icon(name)));
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
addEventListener('keydown', (e) => {
  if (e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey) {
    if (e.key !== 'Escape') return;
  }
  if (e.key === '+' || e.key === '=') zoomBy(0.6);
  if (e.key === '-' || e.key === '_') zoomBy(1 / 0.6);
  if (ARROWS[e.key] && !panel.contains(e.target)) { e.preventDefault(); spin(false); globe.pan(...ARROWS[e.key]); }
  if (e.key === 'Escape') { setPanel(null); closeCard(); }
});

/* ---------- pointer ---------- */
const canvas = globe.scene.canvas;
const pointer = new ScreenSpaceEventHandler(canvas);
const pick = (position, size) => {
  const id = globe.scene.pick(position, size, size)?.id;
  return id?.type ? id : null;
};
let hoverQueued = false;
pointer.setInputAction(({ endPosition }) => {
  if (hoverQueued) return;
  hoverQueued = true;
  const { x, y } = endPosition;
  requestAnimationFrame(() => {
    hoverQueued = false;
    const hit = pick({ x, y }, 7);
    canvas.style.cursor = hit ? 'pointer' : '';
    tooltip.hidden = !hit;
    if (!hit) return;
    tooltip.textContent = (hit.camera && (hit.count > 1 ? `${hit.camera.name} (${hit.count} views)` : hit.camera.name)) ?? hit.sat?.name ?? hit.incident.type;
    const left = Math.min(x + 14, innerWidth - tooltip.offsetWidth - 8);
    tooltip.style.transform = `translate(${left}px, ${Math.min(y + 14, innerHeight - 40)}px)`;
  });
}, ScreenSpaceEventType.MOUSE_MOVE);
canvas.addEventListener('dblclick', (e) => {
  const at = globe.zoom.local(e);
  if (!pick(at, 9)) globe.zoom.by(0.35, at);
});
canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
pointer.setInputAction(({ position }) => {
  const hit = pick(position, matchMedia('(pointer: coarse)').matches ? 24 : 9);
  // From far out a fingertip covers dozens of cameras, so go closer first.
  if (hit?.type === 'camera' && phone && globe.scene.camera.positionCartographic.height > 2_000_000) globe.flyTo(hit.camera.lon, hit.camera.lat, 400_000);
  else if (hit?.type === 'camera') openCamera(hit.camera);
  else if (hit?.type === 'satellite') openSatellite(hit.sat);
  else if (hit?.type === 'incident') openIncident(hit.incident);
}, ScreenSpaceEventType.LEFT_CLICK);
canvas.addEventListener('pointerdown', () => spin(false));
canvas.addEventListener('wheel', () => { spin(false); tooltip.hidden = true; }, { passive: true });

/* ---------- layout ---------- */
// Lets the side column stop above whatever the wall and dock currently take up.
const bottom = $('bottom');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--bottom', `${bottom.offsetHeight}px`);
}).observe(bottom);

/* ---------- restore ---------- */
// If the last visit died while reopening videos, do not walk into the same crash again.
const died = phone && store.has('opening');
if (phone) {
  const settled = () => store.remove('opening');
  store.set('opening', []);
  setTimeout(settled, 20_000);
  addEventListener('pagehide', settled);
}
const openLinked = () => {
  const id = new URLSearchParams(location.hash.slice(1)).get('cam');
  const linked = cameraById.get(id);
  if (linked) openCamera(linked, { fly: true });
  else if (id && cameras.length) toast('That camera is no longer listed.');
};
if (died) {
  toast('The last visit stopped unexpectedly, so your wall was left closed.');
} else {
  for (const id of store.get('wall').filter((id) => cameraById.has(id)).slice(0, WALL_MAX)) {
    addToWall(cameraById.get(id));
  }
  openLinked();
}
addEventListener('hashchange', openLinked);
addEventListener('popstate', () => { if (!location.hash) closeCard(); });
$('loading').dataset.done = '';
setTimeout(() => $('loading').remove(), 700);
