// Service worker mínimo: permite instalar IndunexIA como app (móvil y ordenador).
// No guarda nada en caché: los datos siempre vienen del servidor.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => { })
