import { ImageryLayer, UrlTemplateImageryProvider } from 'cesium';

const INDEX = 'https://api.rainviewer.com/public/weather-maps.json';

export function createWeatherLayer({ scene, place, unplace }, onError) {
  let layer;
  let path;
  let on = false;

  async function refresh() {
    if (!on || document.hidden) return;
    try {
      const res = await fetch(INDEX);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { host, radar } = await res.json();
      const frame = radar.past.at(-1);
      if (!on || frame.path === path) return;
      const next = new ImageryLayer(new UrlTemplateImageryProvider({
        // Free tier: zoom 7 at most, Universal Blue palette. 512px tiles cut the request count.
        url: `${host}${frame.path}/512/{z}/{x}/{y}/2/1_1.png`,
        tileWidth: 512, tileHeight: 512, maximumLevel: 7,
        credit: 'Weather data by <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>',
      }), { alpha: 0.7 });
      place(next, 2);
      const old = layer;
      if (old) setTimeout(() => unplace(old), 4000); // let the new picture load first
      layer = next;
      path = frame.path;
      scene.requestRender();
    } catch (err) {
      console.error('Weather radar', err);
      if (!layer) onError('Weather radar is unavailable right now.');
    }
  }

  setInterval(refresh, 10 * 60_000);
  return {
    setVisible(value) {
      on = value;
      if (layer) layer.show = on;
      scene.requestRender();
      refresh();
    },
  };
}
