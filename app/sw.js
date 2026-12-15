/* Service worker da Amizo: deixa o app instalável e abre mesmo com internet fraca.
   Páginas: rede primeiro (sempre a versão nova), cópia guardada se cair a conexão.
   Fotos: guardadas depois da primeira visita. Vídeos não são guardados (pesados). */
const V = "amizo-v11";
const SHELL = ["./", "index.html", "orcamento.html", "reserva.html", "ensaio.html", "portal.html", "entrar.html", "js/config.js", "telas.css", "manifest.webmanifest", "img/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/video/")) return;
  if (req.mode === "navigate" || /\.(html|css|js|webmanifest)$/.test(url.pathname)) {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(req, c)); return r; }).catch(() => caches.match(req).then(r => r || caches.match("index.html"))));
  } else if (url.pathname.includes("/img/")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(req, c)); return r; })));
  }
});
