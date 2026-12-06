// Offline support: cache the app shell; network first so updates arrive when online.
const CACHE = 'pcp-v3';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg',
  'js/app.js', 'js/store.js', 'js/ui/dom.js', 'js/ui/forms.js', 'js/ui/views.js', 'js/ui/views-registry.js',
  'js/core/ids.js', 'js/core/sha256.js', 'js/core/text.js', 'js/core/vocab.js', 'js/core/model.js',
  'js/core/integrity.js', 'js/core/snapshots.js', 'js/core/seed.js', 'js/core/export.js',
  'js/core/speech.js', 'js/ui/reader.js',
  'js/core/audio.js', 'js/core/zip.js', 'js/core/voice.js', 'js/ui/voice-studio.js', 'js/voice/engine.js', 'js/voice/piper-worker.js',
];
// The voice engine files (vendor/, about 30 MB) are not fetched up front: they are cached the first time
// your voice is used, and work offline after that.
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
