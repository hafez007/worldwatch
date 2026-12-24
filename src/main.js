import { ScreenSpaceEventHandler, ScreenSpaceEventType } from 'cesium';
import { h, icon } from './dom.js';
import { createFeed } from './feed.js';
import { createGlobe } from './globe.js';
import { createCameraLayer } from './layers/cameras.js';
import { createPoliceLayer } from './layers/police.js';
import { createSatelliteLayer } from './layers/satellites.js';
import { createTrafficLayer } from './layers/traffic.js';
import { createWeatherLayer } from './layers/weather.js';

const WALL_MAX = 6;
const FLAG_MS = 10 * 60_000;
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

async function loadData(name) {
  try {
    const res = await fetch(`./data/${name}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json())[name];
  } catch (err) {
    console.error(name, err);
    toast(`Could not load ${name}.`);
    return [];
  }
}

const data = Promise.all([loadData('cameras'), loadData('satellites')]);
let globe;
try {
  globe = createGlobe($('globe'), $('credits'));
} catch (err) {
  $('loading').replaceChildren(h('p', {}, 'This browser could not start 3D graphics. Try turning on hardware acceleration.'));
  throw err;
}
globe.scene.canvas.addEventListener('webglcontextlost', () => {
  toast('The 3D view ran out of memory. Reload the page to bring it back.');
});
const [cameras, satellites] = await data;
const cameraById = new Map(cameras.map((c) => [c.id, c]));
const cameraLayer = createCameraLayer(globe.scene, cameras);
const satelliteLayer = createSatelliteLayer(globe.scene, satellites);
const weatherLayer = createWeatherLayer(globe.widget, toast);
const policeLayer = createPoliceLayer(globe.scene, toast);

// A key typed in here stays in this browser. A key built into the site is public.
const tomtomKey = () => {
  try { return localStorage.getItem('worldwatch.tomtom') || import.meta.env.VITE_TOMTOM_KEY || ''; } catch { return import.meta.env.VITE_TOMTOM_KEY || ''; }
};
const trafficLayer = createTrafficLayer(globe.widget, { getKey: tomtomKey, onError: toast });

/* ---------- layer dock ---------- */
const LAYERS = [
  ['camera', 'Cameras', '#54e0a0', true, cameraLayer.setVisible],
  ['traffic', 'Traffic', '#ff6b5e', false, trafficLayer.setVisible],
  ['police', 'Police', '#7da2ff', true, policeLayer.setVisible],
  ['weather', 'Weather', '#6fb7ff', false, weatherLayer.setVisible],
  ['satellite', 'Satellites', '#b79cff', false, satelliteLayer.setVisible],
  ['night', 'City lights', '#f3c365', true, globe.setNight],
  ['labels', 'Labels', '#ff8f70', true, globe.setLabels],
];
for (const [name, label, tint, initial, apply] of LAYERS) {
  let on = initial;
  const button = h('button', { type: 'button' }, icon(name), label);
  button.style.setProperty('--tint', tint);
  const sync = () => { button.setAttribute('aria-pressed', on); apply(on); };
  button.onclick = () => {
    on = !on;
    sync();
    if (name === 'traffic') onTrafficToggled(on);
  };
  dock.append(button);
  sync();
}

/* ---------- info card ---------- */
let closeCard = () => {};
const row = (term, value) => h('dl', { className: 'meta' }, h('dt', {}, term), h('dd', {}, value));

function showCard(title, subtitle, ...body) {
  const close = h('button', { type: 'button', className: 'x', ariaLabel: 'Close', textContent: '×', onclick: () => closeCard() });
  card.replaceChildren(h('header', {}, h('div', {}, h('h2', {}, title), h('small', {}, subtitle)), close), ...body);
  card.hidden = false;
}

function openCamera(camera, { fly = false } = {}) {
  closeCard();
  setPanel(null);
  const meter = createMeter(camera);
  const feed = createFeed(camera, { onPolice: (score) => { meter.set(score); onPolice(camera, score); } });
  const button = (label, onclick) => h('button', { type: 'button', textContent: label, onclick });
  const wallBtn = button('', () => { toggleWall(camera.id); sync(); });
  const saveBtn = button('', () => { toggleSaved(camera.id); sync(); });
  const sync = () => {
    wallBtn.textContent = wall.has(camera.id) ? 'On wall' : 'Add to wall';
    saveBtn.textContent = saved.includes(camera.id) ? 'Saved' : 'Save';
  };
  sync();
  showCard(camera.name, camera.place, feed.el, meter.el, row('Source', camera.source),
    h('div', { className: 'actions' }, button('Zoom to it', () => globe.flyTo(camera.lon, camera.lat, 1800)), wallBtn, saveBtn));
  feed.el.ondblclick = () => feed.el.requestFullscreen?.();
  cameraLayer.select(camera.id);
  history.replaceState(null, '', `#cam=${encodeURIComponent(camera.id)}`);
  if (fly) globe.flyTo(camera.lon, camera.lat, 9000);
  closeCard = () => {
    feed.destroy();
    cameraLayer.select(null);
    history.replaceState(null, '', location.pathname + location.search);
    card.hidden = true;
    closeCard = () => {};
  };
}

function openIncident(incident) {
  closeCard();
  setPanel(null);
  const updated = policeLayer.updated();
  showCard(incident.type, [incident.place, incident.area].filter(Boolean).join(', '),
    row('Reported', incident.time),
    row('List updated', updated ? updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Unknown'),
    row('Source', 'California Highway Patrol'),
    h('div', { className: 'actions' }, h('button', { type: 'button', textContent: 'Zoom to it', onclick: () => globe.flyTo(incident.lon, incident.lat, 1800) })));
  closeCard = () => { card.hidden = true; closeCard = () => {}; };
}

function openSatellite(sat) {
  closeCard();
  setPanel(null);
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
  satelliteLayer.select(sat);
  closeCard = () => {
    clearInterval(timer);
    satelliteLayer.select(null);
    card.hidden = true;
    closeCard = () => {};
  };
}

/* ---------- police lights ---------- */
const flagged = new Map();

// Reads the live picture for blue flashing lights. It is a hint, not proof.
function createMeter(camera) {
  const label = h('span');
  const fill = h('i');
  const bar = h('div', { className: 'bar', role: 'meter', ariaLabel: 'Police lights', ariaValueMin: '0', ariaValueMax: '100' }, fill);
  const el = h('div', { className: 'meter' }, h('div', {}, h('span', {}, 'Cop meter'), label), bar);
  let shown = 0;
  const set = (score) => {
    if (score === null) {
      shown = 0;
      label.textContent = camera.video ? 'Waiting for live video' : 'Needs live video';
    } else {
      shown = score > shown ? score : shown * 0.94; // rise at once, fall gently
      label.textContent = shown >= 0.95 ? 'Possible police lights' : shown > 0.4 ? 'Something is flashing' : 'Clear';
    }
    fill.style.transform = `scaleX(${shown})`;
    bar.setAttribute('aria-valuenow', Math.round(shown * 100));
    el.toggleAttribute('data-hot', shown >= 0.95);
  };
  set(null);
  return { el, set };
}

function onPolice(camera, score) {
  if (score !== 1) return;
  const before = flagged.get(camera.id);
  clearTimeout(before);
  flagged.set(camera.id, setTimeout(() => {
    flagged.delete(camera.id);
    cameraLayer.flag(camera.id, false);
    wall.get(camera.id)?.tile.removeAttribute('data-police');
  }, FLAG_MS));
  wall.get(camera.id)?.tile.setAttribute('data-police', '');
  if (before) return;
  cameraLayer.flag(camera.id, true);
  toast(`Possible police lights: ${camera.name}`);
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

function addToWall(camera) {
  const feed = createFeed(camera, { onPolice: (score) => onPolice(camera, score) });
  const tile = h('figure', {}, feed.el, h('figcaption', {}, camera.name),
    h('button', { type: 'button', className: 'open', ariaLabel: `Open ${camera.name}`, onclick: () => openCamera(camera, { fly: true }) }),
    h('button', { type: 'button', className: 'x', ariaLabel: `Remove ${camera.name} from wall`, textContent: '×', onclick: () => toggleWall(camera.id) }));
  wall.set(camera.id, { feed, tile });
  if (flagged.has(camera.id)) tile.setAttribute('data-police', '');
  wallEl.append(tile);
  wallEl.hidden = false;
}

function toggleWall(id) {
  const entry = wall.get(id);
  if (entry) {
    entry.feed.destroy();
    entry.tile.remove();
    wall.delete(id);
    wallEl.hidden = wall.size === 0;
  } else if (wall.size >= WALL_MAX) {
    toast(`The wall holds ${WALL_MAX} cameras. Remove one first.`);
  } else {
    addToWall(cameraById.get(id));
  }
  store.set('wall', [...wall.keys()]);
}

/* ---------- saved ---------- */
let saved = store.get('saved');
function toggleSaved(id) {
  saved = saved.includes(id) ? saved.filter((s) => s !== id) : [...saved, id];
  store.set('saved', saved);
}

/* ---------- search and saved panels ---------- */
let panelName = null;
const toolButtons = new Map();

function cameraList(items, empty) {
  if (!items.length) return h('p', { className: 'note' }, empty);
  return h('ul', {}, ...items.map((c) =>
    h('li', {}, h('button', { type: 'button', onclick: () => openCamera(c, { fly: true }) }, c.name, h('small', {}, c.place)))));
}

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
    const input = h('input', { type: 'search', placeholder: 'Freeway, street or city', ariaLabel: 'Search cameras' });
    input.oninput = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return results.replaceChildren();
      const hits = cameras.filter((c) => {
        const haystack = `${c.name} ${c.place}`.toLowerCase();
        return words.every((w) => haystack.includes(w));
      });
      results.replaceChildren(cameraList(hits.slice(0, 40), 'No cameras match that.'));
    };
    panel.replaceChildren(input, results);
    input.focus();
  }
}

/* ---------- toolbar ---------- */
const spin = (on) => { globe.setSpin(on); toolButtons.get('spin').setAttribute('aria-pressed', on); };
const togglePanel = (name) => () => setPanel(panelName === name ? null : name);
for (const [name, label, onclick] of [
  ['search', 'Search cameras', togglePanel('search')],
  ['saved', 'Saved cameras', togglePanel('saved')],
  ['random', 'Random camera', () => cameras.length && openCamera(cameras[Math.floor(Math.random() * cameras.length)], { fly: true })],
  ['home', 'Whole globe', () => { spin(false); globe.home(); }],
  ['spin', 'Spin the globe', () => spin(!globe.isSpinning())],
  ['full', 'Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())],
]) {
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
  if (ARROWS[e.key]) { e.preventDefault(); spin(false); globe.pan(...ARROWS[e.key]); }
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
    tooltip.textContent = hit.camera?.name ?? hit.sat?.name ?? hit.incident.type;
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
  if (hit?.type === 'camera') openCamera(hit.camera);
  else if (hit?.type === 'satellite') openSatellite(hit.sat);
  else if (hit?.type === 'incident') openIncident(hit.incident);
}, ScreenSpaceEventType.LEFT_CLICK);
canvas.addEventListener('pointerdown', () => spin(false));
canvas.addEventListener('wheel', () => spin(false), { passive: true });

/* ---------- restore ---------- */
for (const id of store.get('wall').slice(0, WALL_MAX)) {
  if (cameraById.has(id)) addToWall(cameraById.get(id));
}
const linked = cameraById.get(new URLSearchParams(location.hash.slice(1)).get('cam'));
if (linked) openCamera(linked, { fly: true });
$('loading').dataset.done = '';
setTimeout(() => $('loading').remove(), 700);
