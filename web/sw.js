// 빠른 시작: 저장해 둔 앱 파일로 바로 열고, 뒤에서 최신 파일을 받아 둠 (다음에 열 때 반영)
// 앱 코드(app.js)가 바뀐 걸 알게 되면 페이지에 알려서, 막 연 참이면 바로 새로 고침
const CACHE = 'budget-v3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

const stamp = (res) => (res && (res.headers.get('etag') || res.headers.get('last-modified'))) || '';

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/sheet-logic.js')) return;
  // 앱 안의 어느 주소로 들어와도 같은 앱 화면(index)을 씀
  const key = e.request.mode === 'navigate' ? self.registration.scope : url.origin + url.pathname;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(key);
      const fresh = fetch(key, { cache: 'no-cache' }).then(async (res) => {
        if (res.ok) {
          const changed = hit && url.pathname.endsWith('/app.js') && stamp(hit) !== stamp(res);
          await cache.put(key, res.clone()); // 저장을 끝낸 뒤에 알려야 새로 고침 때 새 파일이 나옴
          if (changed) (await self.clients.matchAll()).forEach((c) => c.postMessage('budget-updated'));
        }
        return res;
      });
      if (hit) {
        e.waitUntil(fresh.catch(() => {}));
        return hit;
      }
      return fresh;
    }),
  );
});
