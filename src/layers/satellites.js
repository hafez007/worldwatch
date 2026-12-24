import { ArcType, Cartesian3, Color, Material, NearFarScalar, PointPrimitiveCollection, PolylineCollection } from 'cesium';
import { eciToEcf, eciToGeodetic, gstime, json2satrec, propagate } from 'satellite.js';

const TINTS = {
  'Space station': '#ff8f70', Navigation: '#7db8ff', Weather: '#b79cff', 'Bright satellite': '#dfe6ec',
};
const toCartesian = ({ x, y, z }) => new Cartesian3(x * 1000, y * 1000, z * 1000);

export function createSatelliteLayer(scene, entries) {
  const points = scene.primitives.add(new PointPrimitiveCollection());
  const lines = scene.primitives.add(new PolylineCollection());
  const sats = entries.map(({ kind, omm }) => {
    const color = Color.fromCssColorString(TINTS[kind] ?? '#ffffff');
    const sat = { name: omm.OBJECT_NAME, kind, color, rec: json2satrec(omm), period: 1440 / Number(omm.MEAN_MOTION) };
    sat.point = points.add({
      id: { type: 'satellite', sat }, color, show: false,
      pixelSize: kind === 'Space station' ? 8 : 5,
      scaleByDistance: new NearFarScalar(1_000_000, 1.4, 60_000_000, 0.6),
    });
    return sat;
  });

  let on = false;
  let last = 0;
  let selected;
  const step = () => {
    const now = new Date();
    const gmst = gstime(now);
    for (const sat of sats) {
      const position = propagate(sat.rec, now)?.position;
      sat.point.show = Boolean(position);
      if (position) sat.point.position = toCartesian(eciToEcf(position, gmst));
    }
    scene.requestRender();
  };
  // Move every frame or two so satellites glide instead of ticking once a second.
  const loop = (time) => {
    if (!on) return;
    if (time - last > 30) { last = time; step(); }
    requestAnimationFrame(loop);
  };

  const drawOrbit = () => {
    lines.removeAll();
    if (!selected || !points.show) return;
    const now = Date.now();
    const gmst = gstime(new Date(now)); // one sidereal angle, so the path reads as a closed ring
    const positions = [];
    for (let i = 0; i <= 180; i++) {
      const at = new Date(now + (i / 180) * selected.period * 60_000);
      const position = propagate(selected.rec, at)?.position;
      if (position) positions.push(toCartesian(eciToEcf(position, gmst)));
    }
    if (positions.length > 1) {
      lines.add({
        positions, width: 1.5, arcType: ArcType.NONE,
        material: Material.fromType('Color', { color: selected.color.withAlpha(0.7) }),
      });
    }
  };

  points.show = false;
  setInterval(() => { if (on && selected && !document.hidden) drawOrbit(); }, 1000);
  return {
    setVisible(value) {
      const start = value && !on;
      on = value;
      points.show = on;
      if (start) requestAnimationFrame(loop);
      drawOrbit();
      scene.requestRender();
    },
    select(sat) { selected = sat; drawOrbit(); scene.requestRender(); },
    describe(sat) {
      const now = new Date();
      const state = propagate(sat.rec, now);
      if (!state?.position || !state.velocity) return null;
      const { x, y, z } = state.velocity;
      return { altitude: eciToGeodetic(state.position, gstime(now)).height, speed: Math.hypot(x, y, z) };
    },
  };
}
