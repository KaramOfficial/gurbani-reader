/* §11.5 Network-only service worker. It caches nothing (the offline worker
   was removed on purpose, §10); it exists so every browser recognises the
   app as installable. Pages always come from the network. On activation it
   also clears any cache an old build's worker left behind. */
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys()
      .then(function(ks){ return Promise.all(ks.map(function(k){ return caches.delete(k); })); })
      .then(function(){ return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function(e){
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request));
});
