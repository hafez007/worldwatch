import { Cartesian3, Color, NearFarScalar, PointPrimitiveCollection } from 'cesium';

const GREEN = Color.fromCssColorString('#54e0a0');
const AMBER = Color.fromCssColorString('#f3c365');
const FLAGGED = Color.fromCssColorString('#4d7dff');

// Green dots publish live video, amber dots only a refreshing still.
export function createCameraLayer(scene, cameras) {
  const points = scene.primitives.add(new PointPrimitiveCollection());
  const byId = new Map();
  const style = (point, active) => {
    point.pixelSize = active ? 13 : 8;
    point.outlineWidth = active ? 2 : 1;
    point.outlineColor = active ? Color.WHITE : Color.BLACK.withAlpha(0.55);
  };
  for (const camera of cameras) {
    const point = points.add({
      id: { type: 'camera', camera },
      position: Cartesian3.fromDegrees(camera.lon, camera.lat, 15),
      color: camera.video ? GREEN : AMBER,
      scaleByDistance: new NearFarScalar(20_000, 1.1, 8_000_000, 0.3),
      // Stops the ground from slicing dots in half; still hidden behind the planet.
      disableDepthTestDistance: 1_000_000,
    });
    style(point, false);
    byId.set(camera.id, point);
  }
  let selected;
  return {
    flag(id, on) {
      const point = byId.get(id);
      if (!point) return;
      point.color = on ? FLAGGED : point.id.camera.video ? GREEN : AMBER;
      scene.requestRender();
    },
    setVisible(on) { points.show = on; scene.requestRender(); },
    select(id) {
      if (selected) style(selected, false);
      selected = byId.get(id);
      if (selected) style(selected, true);
      scene.requestRender();
    },
  };
}
