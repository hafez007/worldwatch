import { ScreenSpaceEventHandler, ScreenSpaceEventType } from 'cesium';
import { h, icon } from './dom.js';
import { createFeed } from './feed.js';
import { createGlobe } from './globe.js';
import { createCameraLayer } from './layers/cameras.js';
import { createSatelliteLayer } from './layers/satellites.js';
import { createWeatherLayer } from './layers/weather.js';

const WALL_MAX = 6;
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

const globe = createGlobe($('globe'), $('credits'));
const [cameras, satellites] = await Promise.all([loadData('cameras'), loadData('satellites')]);
const cameraById = new Map(cameras.map((c) => [c.id, c]));
const cameraLayer = createCameraLayer(globe.scene, cameras);
const satelliteLayer = createSatelliteLayer(globe.scene, satellites);
const weatherLayer = createWeatherLayer(globe.viewer, toast);

/* ---------- layer dock ---------- */
const LAYERS = [
  ['camera', 'Cameras', '#54e0a0', true, cameraLayer.setVisible],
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
  button.onclick = () => { on = !on; sync(); };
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
  const feed = createFeed(camera);
  const button = (label, onclick) => h('button', { type: 'button', textContent: label, onclick });
  const wallBtn = button('', () => { toggleWall(camera.id); sync(); });
  const saveBtn = button('', () => { toggleSaved(camera.id); sync(); });
  const sync = () => {
    wallBtn.textContent = wall.has(camera.id) ? 'On wall' : 'Add to wall';
    saveBtn.textContent = saved.includes(camera.id) ? 'Saved' : 'Save';
  };
  sync();
  showCard(camera.name, camera.place, feed.el, row('Source', camera.source),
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

/* ---------- video wall ---------- */
const wall = new Map();

function addToWall(camera) {
  const feed = createFeed(camera);
  const tile = h('figure', {}, feed.el, h('figcaption', {}, camera.name),
    h('button', { type: 'button', className: 'open', ariaLabel: `Open ${camera.name}`, onclick: () => openCamera(camera, { fly: true }) }),
    h('button', { type: 'button', className: 'x', ariaLabel: `Remove ${camera.name} from wall`, textContent: '×', onclick: () => toggleWall(camera.id) }));
  wall.set(camera.id, { feed, tile });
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
  if (name === 'saved') {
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
addEventListener('keydown', (e) => {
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
    tooltip.textContent = hit.type === 'camera' ? hit.camera.name : hit.sat.name;
    const left = Math.min(x + 14, innerWidth - tooltip.offsetWidth - 8);
    tooltip.style.transform = `translate(${left}px, ${Math.min(y + 14, innerHeight - 40)}px)`;
  });
}, ScreenSpaceEventType.MOUSE_MOVE);
canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
pointer.setInputAction(({ position }) => {
  const hit = pick(position, matchMedia('(pointer: coarse)').matches ? 24 : 9);
  if (hit?.type === 'camera') openCamera(hit.camera);
  else if (hit?.type === 'satellite') openSatellite(hit.sat);
}, ScreenSpaceEventType.LEFT_CLICK);
canvas.addEventListener('pointerdown', () => spin(false));
canvas.addEventListener('wheel', () => spin(false), { passive: true });

/* ---------- restore ---------- */
for (const id of store.get('wall').slice(0, WALL_MAX)) {
  if (cameraById.has(id)) addToWall(cameraById.get(id));
}
const linked = cameraById.get(new URLSearchParams(location.hash.slice(1)).get('cam'));
if (linked) openCamera(linked, { fly: true });
