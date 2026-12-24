import { Cartesian3, Color, NearFarScalar, PointPrimitiveCollection } from 'cesium';

const FEED = 'https://raw.githubusercontent.com/hafez007/worldwatch/live-data/chp.json';
const BLUE = Color.fromCssColorString('#5b8cff');

// Active California Highway Patrol incidents, republished by the incidents workflow.
export function createPoliceLayer(scene, onError) {
  const points = scene.primitives.add(new PointPrimitiveCollection());
  let on = false;
  let generated = null;

  async function refresh() {
    if (!on || document.hidden) return;
    try {
      const res = await fetch(FEED, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.generated === generated) return;
      generated = data.generated;
      points.removeAll();
      for (const incident of data.incidents) {
        points.add({
          id: { type: 'incident', incident },
          position: Cartesian3.fromDegrees(incident.lon, incident.lat, 18),
          color: BLUE, outlineColor: Color.WHITE, outlineWidth: 2, pixelSize: 10,
          scaleByDistance: new NearFarScalar(20_000, 1.1, 8_000_000, 0.35),
          disableDepthTestDistance: 1_000_000,
        });
      }
      scene.requestRender();
    } catch (err) {
      console.error('CHP incidents', err);
      if (!generated) onError('CHP incidents are unavailable right now.');
    }
  }
  setInterval(refresh, 3 * 60_000);

  return {
    updated: () => generated && new Date(generated),
    setVisible(value) { on = value; points.show = on; scene.requestRender(); refresh(); },
  };
}
