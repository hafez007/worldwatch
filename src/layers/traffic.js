import { ImageryLayer, UrlTemplateImageryProvider } from 'cesium';
import { esriLayer } from '../globe.js';

const MAX_HEIGHT = 1_200_000; // no tile requests from space, to protect the free quota
const REFRESH = 3 * 60_000;

// Road lines are free for everyone. Live speeds need a TomTom key.
export function createTrafficLayer(widget, { getKey, onError }) {
  const { scene, imageryLayers } = widget;
  const roads = esriLayer('Reference/World_Transportation', 'Roads: Esri', 19, { show: false, alpha: 0.75 });
  imageryLayers.add(roads);
  let flow;
  let on = false;
  let near = false;

  function rebuild() {
    if (flow) imageryLayers.remove(flow);
    flow = undefined;
    const key = getKey();
    if (!on || !key) return;
    const provider = new UrlTemplateImageryProvider({
      url: `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?tileSize=512&key=${encodeURIComponent(key)}`,
      tileWidth: 512, tileHeight: 512, maximumLevel: 18, credit: 'Traffic: © TomTom',
    });
    let failed = false;
    provider.errorEvent.addEventListener((error) => {
      const status = error.error?.statusCode;
      if (failed || ![401, 403, 429].includes(status)) return;
      failed = true;
      onError(status === 429 ? 'TomTom daily limit reached. Live traffic is paused.' : 'TomTom did not accept that key.');
      rebuildWithout();
    });
    flow = new ImageryLayer(provider, { show: near });
    imageryLayers.add(flow);
    scene.requestRender();
  }
  function rebuildWithout() {
    if (flow) imageryLayers.remove(flow);
    flow = undefined;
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
    setVisible(value) { on = value; rebuild(); scene.requestRender(); },
  };
}
