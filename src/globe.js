import {
  Cartesian3, Color, CreditDisplay, EasingFunction, ImageryLayer, Math as CMath, UrlTemplateImageryProvider, Viewer,
} from 'cesium';

const ESRI = 'https://services.arcgisonline.com/ArcGIS/rest/services';
// Portrait screens need more distance to fit the whole planet.
const home = () => Cartesian3.fromDegrees(-112, 30, 17_000_000 * Math.max(1, 0.65 * innerHeight / innerWidth));
const NIGHT_MIN_HEIGHT = 600_000;

const esri = (service, credit, maximumLevel) =>
  new ImageryLayer(new UrlTemplateImageryProvider({
    url: `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`, maximumLevel, credit,
  }));

export function createGlobe(container, creditContainer) {
  CreditDisplay.cesiumCredit = undefined;
  const viewer = new Viewer(container, {
    baseLayer: esri('World_Imagery', 'Imagery: Esri, Maxar, Earthstar Geographics', 19),
    creditContainer,
    animation: false, baseLayerPicker: false, fullscreenButton: false, geocoder: false,
    homeButton: false, infoBox: false, navigationHelpButton: false, sceneModePicker: false,
    selectionIndicator: false, timeline: false,
    requestRenderMode: true, maximumRenderTimeChange: 30,
  });
  const { scene, camera } = viewer;
  // Cesium multiplies resolutionScale by devicePixelRatio, so divide it back out.
  // Phones get a lower cap: iOS kills pages whose canvas uses too much memory.
  const phone = matchMedia('(pointer: coarse)').matches;
  const dpr = window.devicePixelRatio || 1;
  viewer.useBrowserRecommendedResolution = false;
  viewer.resolutionScale = Math.min(dpr, phone ? 1.5 : 2) / dpr;
  if (phone) {
    scene.msaaSamples = 1;
    scene.globe.tileCacheSize = 40;
  }
  viewer.screenSpaceEventHandler.removeInputAction(3); // default double-click tracking
  scene.globe.baseColor = Color.fromCssColorString('#0b1620');
  scene.screenSpaceCameraController.minimumZoomDistance = 250;
  scene.screenSpaceCameraController.maximumZoomDistance = 45_000_000;

  const night = new ImageryLayer(new UrlTemplateImageryProvider({
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
    maximumLevel: 8, credit: 'Night lights: NASA GIBS',
  }), { dayAlpha: 0, nightAlpha: 1, brightness: 1.6 });
  const labels = esri('Reference/World_Boundaries_and_Places', 'Labels: Esri', 16);
  viewer.imageryLayers.add(night);
  viewer.imageryLayers.add(labels);

  // City lights look right from space, but up close you want to see the streets.
  let nightOn = true;
  const updateNight = () => {
    const show = nightOn && camera.positionCartographic.height > NIGHT_MIN_HEIGHT;
    if (night.show === show && scene.globe.enableLighting === show) return;
    night.show = show;
    scene.globe.enableLighting = show;
    scene.requestRender();
  };
  scene.preRender.addEventListener(updateNight);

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

  const flyTo = (lon, lat, height) => {
    setSpin(false);
    camera.flyTo({
      destination: Cartesian3.fromDegrees(lon, lat, height),
      duration: 2.2, easingFunction: EasingFunction.CUBIC_IN_OUT,
    });
  };

  camera.setView({ destination: home() });
  return {
    viewer, scene, flyTo, setSpin,
    isSpinning: () => spinning,
    home: () => { setSpin(false); camera.flyTo({ destination: home(), duration: 2 }); },
    setNight: (on) => { nightOn = on; updateNight(); },
    setLabels: (on) => { labels.show = on; scene.requestRender(); },
  };
}
