import { h } from './dom.js';

// One camera view: live HLS video when it plays, a refreshing still otherwise.
// Returns the element plus destroy(), which must be called to stop the network use.
export function createFeed(camera) {
  const state = h('span', { className: 'state', textContent: 'Connecting' });
  const el = h('div', { className: 'feed' }, state);
  let dead = false;
  let playing = false;
  let hls;
  let timer;

  const setState = (label, live = false) => {
    state.textContent = label;
    state.toggleAttribute('data-live', live);
  };

  const img = h('img', { alt: `Latest view from ${camera.name}` });
  if (camera.image) {
    img.hidden = true;
    img.onload = () => {
      img.hidden = false;
      if (!playing) setState('Still image');
    };
    img.onerror = () => {
      img.hidden = true;
      if (!playing) setState('Camera unavailable');
    };
    el.prepend(img);
    const load = () => {
      if (playing || document.hidden) return;
      const url = new URL(camera.image);
      url.searchParams.set('t', Date.now());
      img.src = url.href;
    };
    load();
    timer = setInterval(load, camera.refresh * 1000);
  }

  const video = h('video', { muted: true, autoplay: true, playsInline: true });
  // Faded rather than hidden: browsers refuse to autoplay a video that is not displayed.
  const showVideo = (on) => { video.style.opacity = on ? 1 : 0; };
  showVideo(false);
  const stopVideo = () => {
    hls?.destroy();
    hls = undefined;
    playing = false;
    showVideo(false);
    video.removeAttribute('src');
    if (!dead) setState(img.src && !img.hidden ? 'Still image' : 'Camera unavailable');
  };

  if (camera.video) {
    el.insertBefore(video, state);
    video.oncanplay = () => video.play().catch(() => {});
    video.onplaying = () => {
      playing = true;
      showVideo(true);
      setState('Live', true);
    };
    startVideo();
  }

  async function startVideo() {
    const { default: Hls } = await import('hls.js/light');
    if (dead) return;
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 12, backBufferLength: 0 });
      hls.on(Hls.Events.ERROR, (_, data) => data.fatal && stopVideo());
      hls.loadSource(camera.video);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.onerror = () => !dead && stopVideo();
      video.src = camera.video;
    } else {
      stopVideo();
    }
  }

  return {
    el,
    destroy() {
      dead = true;
      clearInterval(timer);
      img.onload = img.onerror = null;
      stopVideo();
      el.remove();
    },
  };
}
