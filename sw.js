/* SSC Question Bank — Service Worker (BUILD v65)
   - পেজ (HTML): আগে নেটওয়ার্ক (সর্বোচ্চ ৩.৫ সেকেন্ড); ধীর নেটে সাথে সাথে cache-এর কপি দেখায়,
     কিন্তু নতুন পেজটি পেছনে নেমে cache-এ বসে এবং অ্যাপকে জানায় (SHELL_UPDATED) — তাই নতুন সংস্করণ কখনো আটকে থাকে না
   - CDN ফাইল (KaTeX, Firebase SDK, ফন্ট, Tesseract ইত্যাদি): cache থেকে দেখিয়ে পেছনে নতুন করে আনে
   - Firestore/Auth/Drive/Gemini ইত্যাদি API: SW একদম ছোঁয় না */
const BUILD = 'v65';
const CACHE = 'ssc-' + BUILD;
const SCOPE = self.registration.scope;
const SHELL = SCOPE + 'index.html';
const CDN = ['cdn.jsdelivr.net','cdnjs.cloudflare.com','unpkg.com','fonts.googleapis.com','fonts.gstatic.com','www.gstatic.com','tessdata.projectnaptha.com'];
const buildOf = t => ((t || '').match(/name="ssc-build"\s+content="([^"]+)"/) || [])[1];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(
    [SHELL, SCOPE + 'manifest.json', SCOPE + 'icon-192.png'].map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {}))
  )));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

const withTimeout = (p, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('timeout')), ms);
  p.then(v => { clearTimeout(t); res(v); }, err => { clearTimeout(t); rej(err); });
});
async function tellClients(build) {
  const cs = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
  cs.forEach(c => c.postMessage({type: 'SHELL_UPDATED', build}));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.searchParams.has('_')) return;                 // অ্যাপের version-check: সরাসরি নেটে

  if (req.mode === 'navigate' && url.origin === location.origin) {
    // নেট থেকে আনা সবসময় শেষ করতে দেওয়া হয় (সময় পেরোলেও ফেলে দেওয়া হয় না) এবং cache-এ বসানো হয়
    const netP = fetch(url.origin + url.pathname, {cache: 'reload', credentials: 'same-origin'}).then(res => {
      if (res && res.ok) { const c = res.clone(); caches.open(CACHE).then(cc => cc.put(SHELL, c)).catch(() => {}); }
      return res;
    });
    e.waitUntil(netP.catch(() => {}));
    e.respondWith((async () => {
      try { return await withTimeout(netP, 3500); }
      catch (err) {
        const hit = await caches.match(SHELL);
        if (!hit) return netP.catch(() => new Response('Offline — প্রথমবার নেট দিয়ে অ্যাপটি একবার খুলুন।', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
        const oldBuild = buildOf(await hit.clone().text());   // কপিটি ব্রাউজারকে দেওয়ার আগেই build নম্বর নিয়ে রাখা (দেওয়ার পর body পড়া যায় না)
        e.waitUntil(netP.then(async res => {                  // ধীর নেটে পুরোনো কপি দেখানো হয়েছে → নতুন এলে অ্যাপকে জানাও
          const nb = buildOf(await res.clone().text());
          if (nb && nb !== oldBuild) await tellClients(nb);
        }).catch(() => {}));
        return hit;
      }
    })());
    return;
  }

  if (url.origin === location.origin || CDN.includes(url.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      const refresh = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {}); return res; });
      if (hit) { refresh.catch(() => {}); return hit; }
      return refresh;
    })());
  }
});
