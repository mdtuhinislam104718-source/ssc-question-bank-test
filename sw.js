/* SSC Question Bank — Service Worker (BUILD v63)
   লক্ষ্য: নেট থাকলে পেজ খুললেই সবসময় সর্বশেষ সংস্করণ (এক রিফ্রেশেই); নেট না থাকলে cache থেকে চলবে।
   - পেজ (HTML): আগে নেটওয়ার্ক (HTTP cache এড়িয়ে), ধীর/অফলাইনে cache
   - CDN ফাইল (KaTeX, Firebase SDK, ফন্ট, Tesseract ইত্যাদি): cache থেকে দেখিয়ে পেছনে নতুন করে আনে
   - Firestore/Auth/Drive/Gemini ইত্যাদি API: SW একদম ছোঁয় না */
const BUILD = 'v63';
const CACHE = 'ssc-' + BUILD;
const SCOPE = self.registration.scope;
const SHELL = SCOPE + 'index.html';
const CDN = ['cdn.jsdelivr.net','cdnjs.cloudflare.com','unpkg.com','fonts.googleapis.com','fonts.gstatic.com','www.gstatic.com','tessdata.projectnaptha.com'];

self.addEventListener('install', e => {
  self.skipWaiting();                                   // নতুন SW অপেক্ষা না করে সাথে সাথে চালু
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(
    [SHELL, SCOPE + 'manifest.json', SCOPE + 'icon-192.png'].map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {}))
  )));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));   // পুরোনো cache মুছে ফেলা
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

const withTimeout = (p, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('timeout')), ms);
  p.then(v => { clearTimeout(t); res(v); }, err => { clearTimeout(t); rej(err); });
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.searchParams.has('_')) return;                // অ্যাপের version-check অনুরোধ: সরাসরি নেটে যাক

  if (req.mode === 'navigate' && url.origin === location.origin) {
    e.respondWith((async () => {
      try {
        const net = await withTimeout(fetch(url.origin + url.pathname, {cache: 'reload', credentials: 'same-origin'}), 4000);
        if (net && net.ok) { const copy = net.clone(); caches.open(CACHE).then(c => c.put(SHELL, copy)).catch(() => {}); }
        return net;
      } catch (err) {
        const hit = await caches.match(SHELL);
        return hit || new Response('Offline — প্রথমবার নেট দিয়ে অ্যাপটি একবার খুলুন।', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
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
