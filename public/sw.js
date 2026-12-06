/*
 * CommandTalk 서비스 워커 — 앱 껍데기만 캐시해요.
 * - /api/* (AI·검색·GitHub)는 절대 캐시하지 않아요. API 키가 담긴 요청이에요.
 * - 다른 도메인(Supabase 등) 요청도 건드리지 않아요.
 * - 화면(HTML)은 네트워크 우선, 오프라인일 때만 마지막 화면을 보여줘요.
 */
const CACHE = "commandtalk-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // 화면 이동: 네트워크 우선 → 실패하면 캐시된 화면
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // 잠금 화면으로 돌려보낸 응답은 저장하지 않아요
          if (res.ok && !res.redirected && url.pathname === "/") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/").then((hit) => hit || Response.error())),
    );
    return;
  }

  // 빌드 결과물(파일명에 해시가 있어 바뀌지 않음)과 아이콘: 캐시 우선
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
