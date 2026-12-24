import {
  Cartesian3, CesiumWidget, Color, CreditDisplay, DiscardMissingTileImagePolicy, EasingFunction, CameraEventType,
  Cartesian2, ImageryLayer, Math as CMath, UrlTemplateImageryProvider,
} from 'cesium';
import { createZoom } from './zoom.js';

const ESRI = 'https://services.arcgisonline.com/ArcGIS/rest/services';
const NIGHT_FROM = 900_000;
const NIGHT_FULL = 5_000_000;

// Portrait screens need more distance to fit the whole planet.
const home = () => Cartesian3.fromDegrees(-112, 30, 17_000_000 * Math.max(1, 0.65 * innerHeight / innerWidth));

export const esriLayer = (service, credit, maximumLevel, options, extra) =>
  new ImageryLayer(new UrlTemplateImageryProvider({
    url: `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`, maximumLevel, credit, ...extra,
  }), options);

export function createGlobe(container, creditContainer) {
  CreditDisplay.cesiumCredit = undefined;
  const phone = matchMedia('(pointer: coarse)').matches;
  const widget = new CesiumWidget(container, {
    baseLayer: esriLayer('World_Imagery', 'Imagery: Esri, Maxar, Earthstar Geographics', 20, {}, {
      // Past the sharpest real photo Esri sends a "no data" picture; stretch the last good one instead.
      tileDiscardPolicy: new DiscardMissingTileImagePolicy({
        missingImageUrl: `${ESRI}/World_Imagery/MapServer/tile/20/0/0`,
        pixelsToCheck: [[0, 0], [200, 20], [20, 200], [80, 110], [160, 130]].map(([x, y]) => new Cartesian2(x, y)),
      }),
    }),
    creditContainer,
    useBrowserRecommendedResolution: false,
    msaaSamples: phone ? 1 : 4,
    requestRenderMode: true,
    maximumRenderTimeChange: 30,
  });
  const { scene } = widget;
  const { camera, globe } = scene;

  /* ---------- quality ---------- */
  // Cesium multiplies resolutionScale by devicePixelRatio, so divide it back out.
  // Phones get a lower cap: iOS kills pages whose canvas uses too much memory.
  let cap = phone ? 1.5 : 2;
  const applyQuality = () => {
    const dpr = window.devicePixelRatio || 1;
    const ratio = Math.min(dpr, cap);
    widget.resolutionScale = ratio / dpr;
    // Ask for sharper map tiles on screens that can show them.
    globe.maximumScreenSpaceError = phone ? 2 : ratio >= 1.5 ? 1.15 : 1.5;
    scene.requestRender();
  };
  applyQuality();
  window.addEventListener('resize', applyQuality);
  globe.tileCacheSize = phone ? 40 : 300;
  globe.preloadSiblings = !phone;

  // If moving the globe stays choppy, trade resolution for speed. One rough patch is
  // normal while tiles load, so wait for several in a row and skip the first seconds.
  const opened = performance.now();
  let moving = false;
  let lastFrame = 0;
  let frames = 0;
  let elapsed = 0;
  let rough = 0;
  camera.moveStart.addEventListener(() => { moving = true; lastFrame = performance.now(); });
  camera.moveEnd.addEventListener(() => { moving = false; });
  scene.postRender.addEventListener(() => {
    if (!moving) return;
    const now = performance.now();
    elapsed += now - lastFrame;
    lastFrame = now;
    frames++;
    if (elapsed < 1500) return;
    rough = frames / elapsed < 0.025 && now - opened > 10_000 ? rough + 1 : 0; // under 25 a second
    frames = elapsed = 0;
    if (rough < 3 || cap <= 1) return;
    rough = 0;
    cap = cap > 1.5 ? 1.5 : 1;
    scene.msaaSamples = 1;
    applyQuality();
  });

  /* ---------- look ---------- */
  globe.baseColor = Color.fromCssColorString('#0b1620');
  scene.skyAtmosphere.brightnessShift = 0.08;
  const night = new ImageryLayer(new UrlTemplateImageryProvider({
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
    maximumLevel: 8, credit: 'Night lights: NASA GIBS',
  }), { dayAlpha: 0, nightAlpha: 1, brightness: 4.6 });
  const labels = esriLayer('Reference/World_Boundaries_and_Places', 'Labels: Esri', 16);
  // Keeps map layers in a fixed order however often they are swapped, with labels on top.
  const ranks = new Map();
  const place = (layer, rank) => {
    const { imageryLayers } = widget;
    let index = 1;
    while (index < imageryLayers.length && ranks.get(imageryLayers.get(index)) <= rank) index++;
    ranks.set(layer, rank);
    imageryLayers.add(layer, index);
  };
  const unplace = (layer) => { ranks.delete(layer); widget.imageryLayers.remove(layer); };
  place(night, 1);
  place(labels, 9);

  // City lights look right from space, but up close you want to see the streets. Fade between them.
  let nightOn = true;
  globe.enableLighting = true;
  const updateNight = () => {
    const height = camera.positionCartographic.height;
    const t = CMath.clamp((height - NIGHT_FROM) / (NIGHT_FULL - NIGHT_FROM), 0, 1);
    const alpha = nightOn ? t * t * (3 - 2 * t) : 0;
    night.show = alpha > 0;
    night.nightAlpha = alpha;
    labels.brightness = 1 + alpha * 1.2;
  };
  scene.preRender.addEventListener(updateNight);

  /* ---------- movement ---------- */
  const controls = scene.screenSpaceCameraController;
  controls.minimumZoomDistance = 250;
  controls.maximumZoomDistance = 45_000_000;
  controls.zoomEventTypes = [CameraEventType.RIGHT_DRAG, CameraEventType.PINCH];
  const zoom = createZoom(scene);

  let spinning = false;
  let last = 0;
  const spinFrame = (now) => {
    if (!spinning) return;
    camera.rotate(Cartesian3.UNIT_Z, -CMath.toRadians(3) * Math.min(now - last, 100) / 1000);
    last = now;
    requestAnimationFrame(spinFrame);
  };
  const setSpin = (on) => {
    if (on && !spinning) {
      last = performance.now();
      requestAnimationFrame(spinFrame);
    }
    spinning = on;
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const fly = (destination) => {
    setSpin(false);
    zoom.stop();
    const distance = Cartesian3.distance(camera.positionWC, destination);
    camera.flyTo({
      destination,
      duration: calm.matches ? 0 : CMath.clamp(0.6 + Math.log10(1 + distance / 1000) * 0.55, 0.8, 3),
      easingFunction: EasingFunction.CUBIC_IN_OUT,
    });
  };

  camera.setView({ destination: home() });
  return {
    widget, scene, zoom, setSpin, place, unplace,
    isSpinning: () => spinning,
    flyTo: (lon, lat, height) => fly(Cartesian3.fromDegrees(lon, lat, height)),
    home: () => fly(home()),
    pan(dx, dy) {
      zoom.stop();
      const { height } = camera.positionCartographic;
      const amount = Math.min(height, 12_000_000) * 0.18 / 6_378_137;
      camera.rotateRight(-dx * amount);
      camera.rotateUp(-dy * amount);
    },
    setNight(on) { nightOn = on; globe.enableLighting = on; scene.requestRender(); },
    setLabels(on) { labels.show = on; scene.requestRender(); },
  };
}
