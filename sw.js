// The offline helper (task 21), a "service worker": a small program the browser keeps beside the page. Every time the page
// asks for a file, it gives the copy stored on this laptop, or else gets the file from the internet.
// offline.js does the downloading and explains how the copies are stored.

let files = null;   // the version in use: { 'pose.js': { size, hash }, ... }

async function readList(name) {
  const saved = await (await caches.open('rehab-lists')).match(name);
  return saved ? saved.json() : null;
}

async function answer(request) {
  try {
    let path = decodeURIComponent(request.url.slice(registration.scope.length).split(/[?#]/)[0]) || 'index.html';
    // Opening the game is the only moment to move to a newer version, so one game never mixes two versions.
    if (request.mode === 'navigate' && path === 'index.html') {
      const ready = await readList('ready');
      if (ready) {
        await (await caches.open('rehab-lists')).put('playing', new Response(JSON.stringify(ready)));
        files = ready;
      }
    }
    files ??= await readList('playing');
    const copy = files?.[path] && await (await caches.open('rehab-files')).match(files[path].hash);
    if (copy) return copy;
  } catch (error) {
    console.error(error);   // a problem with the copies must never stop the game while there is internet
  }
  return fetch(request);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { method, url } = event.request;
  // Downloads by offline.js always go to the internet: a stored copy would be the old version.
  const downloading = url.includes('offline-files.json') || url.includes('?download=');
  if (method === 'GET' && url.startsWith(registration.scope) && !downloading) event.respondWith(answer(event.request));
});
