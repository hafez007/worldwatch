import { h, icon } from './dom.js';
import { createFlashDetector } from './flash.js';

const SCAN_EVERY = 110; // ms; the detector is tuned for about nine frames a second
const RETRIES = [2000, 6000, 20_000];

// One camera view: live HLS video when it plays, a refreshing still otherwise.
// Returns the element plus destroy(), which must be called to stop the network use.
// live: false shows stills only, which keeps phones within their memory limit.
// onPolice(status, score) follows the check for blue flashing lights. status is
// 'waiting', 'learning', 'watching' or 'unavailable'; score is 0..1 while watching.
export function createFeed(camera, { onPolice = () => {}, scan = true, live = true, controls = false } = {}) {
  const state = h('span', { className: 'state', textContent: camera.image || (live && camera.video) ? 'Connecting' : 'Tap to play' });
  const el = h('div', { className: camera.fit === 'contain' ? 'feed whole' : 'feed' }, state);
  let dead = false;
  let playing = false;
  let hls;
  let stillTimer;
  let scanTimer;
  let retryTimer;
  let stallTimer;
  let failures = 0;

  const setState = (label, isLive = false) => {
    state.textContent = label;
    state.toggleAttribute('data-live', isLive);
  };

  // In the card, shape the box like the picture, so nothing (such as its clock) is cut off.
  const fitTo = (width, height) => {
    if (controls && camera.fit !== 'contain' && width && height) el.style.aspectRatio = Math.min(2.4, Math.max(1.2, width / height));
  };

  /* ---------- still image ---------- */
  const img = h('img', { alt: `Latest view from ${camera.name}` });
  const loadStill = () => {
    if (dead || playing || document.hidden || !camera.image) return;
    const url = new URL(camera.image);
    url.searchParams.set('t', Date.now());
    img.src = url.href;
  };
  if (camera.image) {
    img.onload = () => {
      img.dataset.ready = '';
      if (!playing) fitTo(img.naturalWidth, img.naturalHeight);
      if (!playing) setState('Still image');
    };
    img.onerror = () => {
      delete img.dataset.ready;
      if (!playing) setState('Camera unavailable');
    };
    el.prepend(camera.fit === 'contain' ? h('div', { className: 'strip', tabIndex: 0, ariaLabel: 'Wide picture, scroll sideways' }, img) : img);
    loadStill();
    stillTimer = setInterval(loadStill, camera.refresh * 1000);
  }

  /* ---------- live video ---------- */
  // Faded rather than hidden: browsers refuse to autoplay a video that is not displayed.
  const video = h('video', { muted: true, autoplay: true, playsInline: true, crossOrigin: 'anonymous' });
  const useVideo = live && Boolean(camera.video);

  function release() {
    clearInterval(scanTimer);
    clearTimeout(retryTimer);
    clearTimeout(stallTimer);
    video.onerror = null;
    hls?.destroy();
    hls = undefined;
    playing = false;
    delete video.dataset.ready;
    video.removeAttribute('src');
    video.load();
  }

  function fail() {
    if (dead) return;
    release();
    loadStill();
    if (!camera.image) setState('Camera unavailable');
    const wait = RETRIES[failures++];
    onPolice(wait ? 'waiting' : 'unavailable');
    if (wait) retryTimer = setTimeout(startVideo, wait);
  }

  async function startVideo() {
    const { default: Hls } = await import('hls.js/light');
    if (dead || hls || document.hidden) return;
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 12, backBufferLength: 0, capLevelToPlayerSize: true });
      hls.on(Hls.Events.ERROR, (_, data) => data.fatal && fail());
      hls.loadSource(camera.video);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.onerror = fail;
      video.src = camera.video;
    } else {
      failures = RETRIES.length;
      fail();
    }
  }

  function startScan() {
    clearInterval(scanTimer);
    const detect = createFlashDetector();
    const canvas = h('canvas', { width: 320, height: 180 });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let seen = -1;
    onPolice('learning');
    scanTimer = setInterval(() => {
      if (video.paused || video.currentTime === seen) return;
      seen = video.currentTime;
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const score = detect(context.getImageData(0, 0, canvas.width, canvas.height), performance.now());
        if (score === null) onPolice('learning');
        else onPolice('watching', score);
      } catch {
        clearInterval(scanTimer); // this browser will not let the frame be read
        onPolice('unavailable');
      }
    }, SCAN_EVERY);
  }

  // Nobody is watching a hidden tab, so stop downloading and pick up again later.
  const onVisibility = () => {
    if (document.hidden) {
      release();
      return;
    }
    failures = 0;
    loadStill();
    onPolice('waiting');
    startVideo();
  };

  if (useVideo) {
    el.insertBefore(video, state);
    video.oncanplay = () => video.play().catch(() => {});
    video.onplaying = () => {
      clearTimeout(stallTimer);
      setState('Live', true);
      fitTo(video.videoWidth, video.videoHeight);
      if (playing) return;
      playing = true;
      video.dataset.ready = '';
      if (scan) startScan();
    };
    video.onwaiting = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (!playing) return;
        setState('Reconnecting');
        stallTimer = setTimeout(fail, 15_000);
      }, 3000);
    };
    // A minute of good video earns a fresh set of retries.
    video.ontimeupdate = () => { if (failures && video.currentTime > 60) failures = 0; };
    document.addEventListener('visibilitychange', onVisibility);
    startVideo();
  }

  /* ---------- full screen ---------- */
  const fullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
    else if (playing) video.webkitEnterFullscreen?.(); // iPhone only allows this on the video itself
  };
  if (controls) {
    el.append(h('button', { type: 'button', className: 'expand', title: 'Full screen', ariaLabel: 'Full screen', onclick: fullScreen }, icon('full')));
    el.ondblclick = fullScreen;
  }

  return {
    el,
    destroy() {
      dead = true;
      clearInterval(stillTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      img.onload = img.onerror = null;
      release();
      el.remove();
    },
  };
}
