// Keep the screen on while reading aloud, so the phone doesn't lock mid-manuscript.
// Uses the Screen Wake Lock API where available (iPhone iOS 16.4+, Android, desktop browsers);
// otherwise plays a tiny silent, invisible looping video, which also keeps phones awake.

let lock = null;
let requesting = false;
let wanted = false;
let video = null;
let refused = false; // the browser said no once: use the video from then on

function startVideo() {
  if (!video) {
    video = document.createElement('video');
    video.src = new URL('../../media/keep-awake.mp4', import.meta.url).href;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    video.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    document.body.appendChild(video);
  }
  video.play().catch(() => { /* best effort */ });
}

/** Ask for the screen to stay on. Safe to call often. */
export async function keepAwake() {
  wanted = true;
  if (lock || requesting) return;
  if ('wakeLock' in navigator && !refused) {
    requesting = true;
    try {
      const l = await navigator.wakeLock.request('screen');
      lock = l;
      l.addEventListener('release', () => { if (lock === l) lock = null; });
      if (!wanted) allowSleep();
      video?.pause();
      return;
    } catch { refused = true; /* not allowed here (e.g. embedded page): fall back */ } finally { requesting = false; }
  }
  if (wanted) startVideo();
}

/** Let the screen turn off normally again. */
export function allowSleep() {
  wanted = false;
  if (lock) { lock.release().catch(() => {}); lock = null; }
  video?.pause();
}

// The browser drops the lock when the app goes to the background; take it again on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wanted) { lock = null; keepAwake(); }
});

export const isAwake = () => !!lock || (video && !video.paused);
