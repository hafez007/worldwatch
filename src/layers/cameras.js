import { Cartesian3, Color, NearFarScalar, PointPrimitiveCollection } from 'cesium';

const FLAGGED = Color.fromCssColorString('#4d7dff');

// live colours cameras with video, still the ones with pictures only.
// Cameras that share a spot share one dot; the card switches between their views.
export function createCameraLayer(scene, cameras, { live, still }) {
  const points = scene.primitives.add(new PointPrimitiveCollection());
  const colors = { live: Color.fromCssColorString(live), still: Color.fromCssColorString(still) };
  const spots = new Map();
  for (const camera of cameras) {
    const key = `${camera.lat},${camera.lon}`;
    if (spots.has(key)) spots.get(key).cameras.push(camera);
    else spots.set(key, { cameras: [camera] });
  }
  const byId = new Map();
  const style = (point, active) => {
    point.pixelSize = active ? 13 : 8;
    point.outlineWidth = active ? 2 : 1;
    point.outlineColor = active ? Color.WHITE : Color.BLACK.withAlpha(0.55);
  };
  for (const spot of spots.values()) {
    const [camera] = spot.cameras;
    spot.color = spot.cameras.some((c) => c.video) ? colors.live : colors.still;
    spot.flags = new Set();
    spot.point = points.add({
      id: { type: 'camera', camera, count: spot.cameras.length },
      position: Cartesian3.fromDegrees(camera.lon, camera.lat, 15),
      color: spot.color,
      scaleByDistance: new NearFarScalar(20_000, 1.1, 8_000_000, 0.3),
      // Stops the ground from slicing dots in half; still hidden behind the planet.
      disableDepthTestDistance: 1_000_000,
    });
    style(spot.point, false);
    for (const c of spot.cameras) byId.set(c.id, spot);
  }
  let selected;
  return {
    at: (id) => byId.get(id)?.cameras ?? [],
    flag(id, on) {
      const spot = byId.get(id);
      if (!spot) return;
      spot.flags[on ? 'add' : 'delete'](id);
      spot.point.color = spot.flags.size ? FLAGGED : spot.color;
      scene.requestRender();
    },
    setVisible(on) { points.show = on; scene.requestRender(); },
    select(id) {
      if (selected) style(selected.point, false);
      selected = byId.get(id);
      if (selected) style(selected.point, true);
      scene.requestRender();
    },
  };
}
