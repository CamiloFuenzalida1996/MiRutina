/* Mi Rutina: modo sin conexión.
   Guarda la app en el celular. Al publicar una versión nueva, cambia VERSION
   para que los usuarios reciban la actualización. Los datos del usuario NO
   pasan por aquí: viven en el almacenamiento del navegador. */
const VERSION = "mirutina-1.32.0";
const ARCHIVOS = [
  "./", "./index.html", "./manifest.webmanifest", "./css/bootstrap-mirutina.min.css",
  "./iconos/icono-192.png", "./iconos/icono-512.png", "./iconos/icono-maskable-512.png", "./iconos/apple-touch-icon.png", "./iconos/favicon.svg", "./iconos/favicon-32.png",
  ...["oswald-latin-500-normal", "oswald-latin-600-normal", "oswald-latin-700-normal",
      "montserrat-latin-400-normal", "montserrat-latin-500-normal", "montserrat-latin-600-normal",
      "montserrat-latin-700-normal"].map((f) => "./fuentes/" + f + ".woff2"),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // El servidor (Mi Rutina Plus) siempre se consulta en línea: nunca se guarda en el teléfono.
  if (new URL(req.url).pathname.startsWith("/api/")) return;
  // Páginas: primero internet (para recibir actualizaciones), si no hay, la copia guardada.
  if (req.mode === "navigate") {
    // Solo la app (la raíz) renueva la copia guardada: ni las páginas legales ni los enlaces compartidos (/ver/)
    // deben reemplazarla, y una respuesta con error tampoco.
    const ruta = new URL(req.url).pathname, raiz = new URL(self.registration.scope).pathname, esApp = ruta === raiz || ruta === raiz + "index.html";
    e.respondWith(fetch(req).then((r) => {
      if (esApp && r.ok && r.type === "basic" && !r.redirected) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put("./index.html", copia)); }
      return r;
    }).catch(() => (esApp ? caches.match("./index.html") : caches.match(req).then((g) => g || caches.match("./index.html")))));
    return;
  }
  // Íconos y fuentes: primero la copia guardada.
  e.respondWith(caches.match(req).then((g) => g || fetch(req)));
});
