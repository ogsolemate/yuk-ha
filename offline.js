// Playing without internet (task 21). The first visit downloads the whole game (about 100 MB) into the browser's own
// storage on this laptop. After that sw.js gives the page these copies. Only the game's files: no picture, no records.
//
// Two stores:
//   rehab-files  the files, each under the fingerprint of its contents, so a new version downloads only what changed
//   rehab-lists  two lists of files: "ready" = the newest complete download, "playing" = the version in use.
//                sw.js moves "ready" to "playing" the next time the game is opened
//
// It runs on the web link only. On this Mac it stays off, so that code changes show at once (?offline turns it on for a test).

const ON = 'serviceWorker' in navigator && 'caches' in window
  && (location.protocol === 'https:' || new URLSearchParams(location.search).has('offline'));

const listeners = [];
let latest = null, stopped = false;   // stopped: one file failed, so the others stop too
function report(state) {   // state: { percent }, { ready: true } or { failed: true }
  latest = state;
  listeners.forEach(listener => listener(state));
}
// Calls listener now, if there is news, and at every change.
export function onOffline(listener) {
  listeners.push(listener);
  if (latest) listener(latest);
}

const fingerprint = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');

async function download() {
  // The helper must be running before the game loads its files, or they would be downloaded twice.
  await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  const lists = await caches.open('rehab-lists'), store = await caches.open('rehab-files');
  const playing = await (await lists.match('playing'))?.json();
  if (playing) report({ ready: true });   // an older version is here already: play it, and look for a new one quietly

  const answer = await fetch('./offline-files.json', { cache: 'no-cache' });
  if (!answer.ok) throw new Error(`offline-files.json: ${answer.status}`);
  const files = await answer.json();
  const have = new Set((await store.keys()).map(request => request.url.split('/').pop()));
  const missing = Object.entries(files).filter(([, file]) => !have.has(file.hash));
  const total = Object.values(files).reduce((sum, file) => sum + file.size, 0);
  let done = total - missing.reduce((sum, [, file]) => sum + file.size, 0);
  const progress = () => { if (!playing && !stopped) report({ percent: Math.min(99, Math.floor(done / total * 100)) }); };
  progress();

  async function next() {
    for (let job; !stopped && (job = missing.shift());) {
      const [path, { size, hash }] = job;
      const got = await fetch(`./${path}?download=${hash.slice(0, 12)}`);   // a new address for each version, so no old copy can answer (see sw.js)
      if (!got.ok) throw new Error(`${path}: ${got.status}`);
      // Count the bytes as they arrive, so the two big files don't look stuck.
      const parts = [];
      const reader = got.body.getReader();
      let arrived = 0;
      for (let part; !(part = await reader.read()).done;) {
        parts.push(part.value);
        arrived += part.value.length;
        done += part.value.length;
        progress();
      }
      const data = await new Blob(parts).arrayBuffer();
      if (arrived !== size || await fingerprint(data) !== hash) throw new Error(`${path}: not the file on the list`);
      await store.put(hash, new Response(data, { headers: { 'Content-Type': got.headers.get('Content-Type') ?? 'application/octet-stream' } }));
    }
  }
  await Promise.all([next(), next(), next(), next()]);

  const list = JSON.stringify(files);
  await lists.put('ready', new Response(list));
  if (!playing) await lists.put('playing', new Response(list));
  // Throw away files that neither version needs.
  const needed = new Set([...Object.values(files), ...Object.values(playing ?? {})].map(file => file.hash));
  for (const request of await store.keys()) if (!needed.has(request.url.split('/').pop())) await store.delete(request);
  navigator.storage?.persist?.();   // ask the browser not to clear the copies when the disk is full
  report({ ready: true });
}

// Finished when the game can start: at once if it is stored already or this is switched off, otherwise after the download.
// If the download fails (no room, a private window), the game starts anyway and uses the internet as before.
export const canStart = new Promise(resolve => {
  if (!ON) {
    // After an ?offline test on this Mac: remove the helper, or the plain address would keep showing the old copies.
    navigator.serviceWorker?.getRegistrations().then(all => all.forEach(one => one.unregister())).catch(console.warn);
    return resolve();
  }
  onOffline(state => { if (state.ready || state.failed) resolve(); });
  download().catch(error => {
    stopped = true;
    console.warn('Offline copy:', error);
    if (!latest?.ready) report({ failed: true });   // no internet, but an older version is stored: that is fine
  });
});
