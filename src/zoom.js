import { Cartesian2, Cartesian3, Cartographic, Math as CMath } from 'cesium';

const MIN = 250;
const MAX = 45_000_000;
const EASE = 11; // higher settles faster
const MAX_LAT = CMath.toRadians(86);
const NEAR_POLE = CMath.toRadians(72);

// Replaces Cesium's wheel zoom, which moves in small steps and ignores trackpad pinches.
// Input only changes a target height; each frame glides toward it, holding the
// spot under the cursor still.
export function createZoom(scene) {
  const { camera, canvas } = scene;
  let target = null;
  let anchor = null;
  let last = 0;
  let running = false;

  const pick = (point) => {
    const hit = camera.pickEllipsoid(point, scene.globe.ellipsoid);
    return hit && Cartographic.fromCartesian(hit);
  };

  function applyHeight(height) {
    const { heading, pitch, roll } = camera;
    const from = camera.positionCartographic;
    const orientation = { heading, pitch, roll };
    // Move along the view when looking down, so a tilted view keeps its subject.
    const slope = Math.sin(-pitch);
    const step = (from.height - height) / Math.max(slope, 0.35);
    const moved = Cartesian3.multiplyByScalar(camera.direction, step, new Cartesian3());
    const at = Cartographic.fromCartesian(Cartesian3.add(camera.positionWC, moved, moved));
    let { longitude, latitude } = at;
    camera.setView({ destination: Cartesian3.fromRadians(longitude, latitude, height), orientation });
    if (!anchor) return;
    const now = pick(anchor.point);
    if (!now) return;
    // Near a pole a small shift is a huge change in longitude, so zoom straight in there.
    const turn = Math.abs(CMath.negativePiToPi(anchor.ground.longitude - now.longitude));
    if (Math.abs(latitude) > NEAR_POLE || Math.abs(anchor.ground.latitude) > NEAR_POLE || turn > 0.5) return;
    longitude += CMath.negativePiToPi(anchor.ground.longitude - now.longitude);
    latitude = CMath.clamp(latitude + anchor.ground.latitude - now.latitude, -MAX_LAT, MAX_LAT);
    camera.setView({ destination: Cartesian3.fromRadians(longitude, latitude, height), orientation });
  }

  function frame(now) {
    if (target === null) { running = false; return; }
    const dt = Math.min(now - last, 50) / 1000;
    last = now;
    const height = camera.positionCartographic.height;
    const gap = Math.log(target / height);
    if (Math.abs(gap) < 0.002) { target = null; running = false; return; }
    applyHeight(height * Math.exp(gap * (1 - Math.exp(-EASE * dt))));
    requestAnimationFrame(frame);
  }

  // factor < 1 zooms in. point is in canvas pixels; without it the zoom is centred.
  function by(factor, point) {
    camera.cancelFlight();
    const start = target ?? camera.positionCartographic.height;
    target = CMath.clamp(start * factor, MIN, MAX);
    const at = point ? new Cartesian2(point.x, point.y) : null;
    if (!at) anchor = null;
    else if (!anchor || !running || Cartesian2.distance(anchor.point, at) > 4) {
      const ground = pick(at);
      anchor = ground ? { point: at, ground } : null;
    }
    if (!running) {
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }
  }
  const stop = () => { target = null; anchor = null; };

  const local = (e) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    // Browsers report a trackpad pinch as ctrl + wheel, with much smaller numbers.
    const delta = CMath.clamp(e.deltaY * unit * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 6 : 1), -240, 240);
    by(Math.exp(delta * 0.0032), local(e));
  }, { passive: false });

  // A pinch that lands on a panel should not zoom the whole page. Browser zoom keys still work.
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => { if (!navigator.maxTouchPoints) e.preventDefault(); });

  // Safari on Mac sends its own pinch events instead.
  let scale = 1;
  canvas.addEventListener('gesturestart', (e) => { e.preventDefault(); scale = 1; });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (navigator.maxTouchPoints > 1) return; // touch screens already pinch through Cesium
    by(scale / e.scale, local(e));
    scale = e.scale;
  });
  canvas.addEventListener('pointerdown', stop);

  return { by, stop, local };
}
