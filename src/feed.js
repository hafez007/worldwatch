import { h } from './dom.js';
import { createFlashDetector } from './flash.js';

const SCAN_EVERY = 110; // ms

// One camera view: live HLS video when it plays, a refreshing still otherwise.
// Returns the element plus destroy(), which must be called to stop the network use.
// onPolice(score) reports 0..1 while live video is being watched for blue flashing lights.
export function createFeed(camera, { onPolice } = {}) {
  const state = h('span', { className: 'state', textContent: 'Connecting' });
  const el = h('div', { className: 'feed' }, state);
  let dead = false;
  let playing = false;
  let hls;
  let timer;
  let scanTimer;

  const setState = (label, live = false) => {
    state.textContent = label;
    state.toggleAttribute('data-live', live);
  };

  const img = h('img', { alt: `Latest view from ${camera.name}` });
  let loadStill = () => {};
  if (camera.image) {
    img.onload = () => {
      img.dataset.ready = '';
      if (!playing) setState('Still image');
    };
    img.onerror = () => {
      delete img.dataset.ready;
      if (!playing) setState('Camera unavailable');
    };
    el.prepend(img);
    loadStill = () => {
      if (dead || playing || document.hidden) return;
      const url = new URL(camera.image);
      url.searchParams.set('t', Date.now());
      img.src = url.href;
    };
    loadStill();
    timer = setInterval(loadStill, camera.refresh * 1000);
  }

  // Faded rather than hidden: browsers refuse to autoplay a video that is not displayed.
  const video = h('video', { muted: true, autoplay: true, playsInline: true, crossOrigin: 'anonymous' });

  const stopVideo = () => {
    clearInterval(scanTimer);
    hls?.destroy();
    hls = undefined;
    playing = false;
    delete video.dataset.ready;
    video.removeAttribute('src');
    video.load();
    if (dead) return;
    onPolice?.(null);
    if (camera.image) loadStill();
    else setState('Camera unavailable');
  };

  if (camera.video) {
    el.insertBefore(video, state);
    video.oncanplay = () => video.play().catch(() => {});
    video.onplaying = () => {
      if (playing) return;
      playing = true;
      video.dataset.ready = '';
      setState('Live', true);
      if (onPolice) startScan();
    };
    startVideo();
  }

  async function startVideo() {
    const { default: Hls } = await import('hls.js/light');
    if (dead) return;
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 12, backBufferLength: 0, capLevelToPlayerSize: true });
      hls.on(Hls.Events.ERROR, (_, data) => data.fatal && stopVideo());
      hls.loadSource(camera.video);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.onerror = () => !dead && playing !== null && stopVideo();
      video.src = camera.video;
    } else {
      stopVideo();
    }
  }

  function startScan() {
    const detect = createFlashDetector();
    const canvas = h('canvas', { width: 320, height: 180 });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let seen = -1;
    scanTimer = setInterval(() => {
      if (document.hidden || video.paused || video.currentTime === seen) return;
      seen = video.currentTime;
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        onPolice(detect(context.getImageData(0, 0, canvas.width, canvas.height), performance.now()));
      } catch {
        clearInterval(scanTimer); // the frame is not readable in this browser
        onPolice(null);
      }
    }, SCAN_EVERY);
  }

  return {
    el,
    destroy() {
      dead = true;
      clearInterval(timer);
      img.onload = img.onerror = video.onerror = null;
      stopVideo();
      el.remove();
    },
  };
}
