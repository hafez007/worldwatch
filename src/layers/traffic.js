import { ImageryLayer, UrlTemplateImageryProvider } from 'cesium';
import { esriLayer } from '../globe.js';

const MAX_HEIGHT = 1_200_000; // no tile requests from space, to protect the free quota
const REFRESH = 3 * 60_000;
const tiles = (key, path) =>
  `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${path}.png?tileSize=512&key=${encodeURIComponent(key)}`;

// Road lines are free for everyone. Live speeds need a TomTom key.
export function createTrafficLayer({ scene, place, unplace }, { getKey, onRejected, onError }) {
  const roads = esriLayer('Reference/World_Transportation', 'Roads: Esri', 19, { show: false, alpha: 0.75 });
  place(roads, 3);
  let flow;
  let goodKey;
  let on = false;
  let near = false;

  // Map tiles fail silently, so ask for one directly to find out if the key works.
  async function check(key) {
    let status = 0;
    try { ({ status } = await fetch(tiles(key, '0/0/0'))); } catch { /* reported below */ }
    if (status === 200) return true;
    if (status === 401 || status === 403) onRejected();
    else if (status === 429) onError('TomTom limit reached. Live traffic is paused for now.');
    else onError('Could not get live traffic from TomTom.');
    return false;
  }

  async function rebuild() {
    const key = getKey();
    if (on && key && key !== goodKey && await check(key)) goodKey = key;
    const old = flow;
    flow = undefined;
    if (on && key && key === goodKey) {
      flow = new ImageryLayer(new UrlTemplateImageryProvider({
        url: tiles(key, '{z}/{x}/{y}'), tileWidth: 512, tileHeight: 512, maximumLevel: 18, credit: 'Traffic: © TomTom',
      }), { show: near });
      place(flow, 4);
    }
    if (old) {
      if (flow) setTimeout(() => unplace(old), 4000); // let the new picture load first
      else unplace(old);
    }
    scene.requestRender();
  }

  scene.preRender.addEventListener(() => {
    near = scene.camera.positionCartographic.height < MAX_HEIGHT;
    roads.show = on && near;
    if (flow) flow.show = on && near;
  });
  setInterval(() => { if (flow && near && !document.hidden) rebuild(); }, REFRESH);

  return {
    rebuild,
    isNear: () => near,
    setVisible(value) { on = value; rebuild(); },
  };
}
