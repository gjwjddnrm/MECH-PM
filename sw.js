/* MECH-PM 서비스워커 — 앱 껍데기(공개 파일)만 캐시해 설치형 앱 + 현장 오프라인 대응.
   사용자 자료(IndexedDB·폴더 암호화 저장)는 네트워크로 오가지 않으므로 절대 캐시하지 않음.
   - HTML(화면 이동): 네트워크 우선 → 실패 시 캐시 (새 배포가 바로 반영됨)
   - 그 외 같은 출처 정적파일(app.js?v=…, 아이콘 등): 캐시 우선 (주소에 버전해시가 있어 배포 때 자동 교체) */
const CACHE = 'mechpm-shell-v2';

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;            // 외부(날씨·지도)는 그대로 네트워크로
  const isHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isHTML) {
    e.respondWith((async () => {
      try {
        const net = await fetch(req);
        try { (await caches.open(CACHE)).put(req, net.clone()); } catch (_) {}
        return net;
      } catch (_) {
        return (await caches.match(req)) || (await caches.match('./')) ||
          new Response('오프라인입니다. 인터넷에 한 번 연결하면 이후에는 오프라인에서도 열립니다.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const net = await fetch(req);
      if (net && net.ok && net.type === 'basic') { try { (await caches.open(CACHE)).put(req, net.clone()); } catch (_) {} }
      return net;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});
