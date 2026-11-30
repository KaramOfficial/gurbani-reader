/* Retire worker (2026-11-30 revert): the restored build (Nov 25, the
   first Pankti Search build) predates service workers and registers
   none. This worker exists only so browsers that installed a later
   build's worker update to it, wipe every reader cache, unregister,
   and reload onto the plain restored app. It serves nothing itself. */
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys()
      .then(function(ks){ return Promise.all(ks.map(function(k){ return caches.delete(k); })); })
      .then(function(){ return self.registration.unregister(); })
      .then(function(){ return self.clients.matchAll({ type: 'window' }); })
      .then(function(cs){ cs.forEach(function(c){ c.navigate(c.url); }); })
  );
});
