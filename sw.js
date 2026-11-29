/* Gurbani Reader service worker (DESIGN-V3 §4).
   Version = the app's BUILD token: bump it with the app's BUILD and
   the old shell cache is retired on activate. Three caches:
     reader-shell-<BUILD>  the app shell — network-first online,
                           cache-first offline (the shell must open
                           with no network at all)
     reader-data-v1        timing/chunk JSON — stale-while-revalidate,
                           ~50 MB LRU
     reader-audio-v1       audio — cache-first, ~400 MB LRU with the
                           §4.1 pinning order approximated by recency
                           (pinned = most recent: current + next Ang
                           are always the freshest writes)
   NO durable app state lives in Cache Storage — heads, journal and
   settings are localStorage/ReaderStore only; these caches hold
   bytes, never truth. */
var BUILD = "2026-11-29-v3.1.2";
var SHELL = "reader-shell-" + BUILD;
var DATA = "reader-data-v1";
var AUDIO = "reader-audio-v1";
var SHELL_FILES = [
  "./",
  "./index.html",
  "./search-matcher.js",
  "./search-transliterate.js",
  "./manifest.webmanifest",
  "./firebasejs/10.12.5/firebase-app-compat.js?v=10.12.5",
  "./firebasejs/10.12.5/firebase-auth-compat.js?v=10.12.5",
  "./firebasejs/10.12.5/firebase-firestore-compat.js?v=10.12.5"
];

self.addEventListener("install", function(e){
  e.waitUntil(
    caches.open(SHELL).then(function(c){
      /* addAll is atomic — a partial shell is worse than none;
         individual failures fall back to runtime caching below */
      return Promise.all(SHELL_FILES.map(function(u){
        return c.add(u).catch(function(){});
      }));
    })
  );
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){
        if(k.indexOf("reader-shell-") === 0 && k !== SHELL) return caches.delete(k);
      }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("message", function(e){
  if(e && e.data && e.data.type === "skipWaiting") self.skipWaiting();
});

function isAudio(url){
  return /\.mp3($|\?)/.test(url);
}
function isData(url){
  return /\.json($|\?)/.test(url) || url.indexOf("gurbani-checker") >= 0 && !isAudio(url);
}
function isShell(url){
  var u = new URL(url);
  return u.origin === self.location.origin;
}

/* bounded LRU trim: oldest entries (insertion order) go first */
function trimCache(name, maxBytes){
  return caches.open(name).then(function(c){
    return c.keys().then(function(keys){
      var total = 0, sizes = [];
      return Promise.all(keys.map(function(req){
        return c.match(req).then(function(res){
          var n = 0;
          if(res){ var h = res.headers.get("content-length"); n = h ? parseInt(h, 10) || 0 : 0; }
          sizes.push({ req: req, n: n }); total += n;
        });
      })).then(function(){
        var i = 0;
        while(total > maxBytes && i < sizes.length){
          total -= sizes[i].n;
          c.delete(sizes[i].req);
          i++;
        }
      });
    });
  }).catch(function(){});
}

self.addEventListener("fetch", function(e){
  var url = e.request.url;
  if(e.request.method !== "GET") return;

  if(isAudio(url)){
    /* audio: cache-first (a heard Ang is never re-fetched), fill
       in the background; range requests are served whole-file from
       the cache by the browser's media stack */
    e.respondWith(
      caches.open(AUDIO).then(function(c){
        return c.match(e.request, { ignoreSearch: true }).then(function(hit){
          if(hit) return hit;
          return fetch(e.request).then(function(res){
            if(res && (res.status === 200 || res.type === "opaque")){
              var cl = res.clone();
              c.put(e.request, cl).then(function(){ trimCache(AUDIO, 400 * 1024 * 1024); });
            }
            return res;
          });
        });
      })
    );
    return;
  }

  if(isData(url)){
    /* timing data: stale-while-revalidate — the cached copy answers
       instantly (offline included), the network refreshes behind it */
    e.respondWith(
      caches.open(DATA).then(function(c){
        return c.match(e.request, { ignoreSearch: true }).then(function(hit){
          var net = fetch(e.request).then(function(res){
            if(res && res.status === 200){
              var cl = res.clone();
              c.put(e.request, cl).then(function(){ trimCache(DATA, 50 * 1024 * 1024); });
            }
            return res;
          }).catch(function(){ return hit; });
          return hit || net;
        });
      })
    );
    return;
  }

  if(isShell(url)){
    /* the shell: network-first online (a new build lands without a
       fight), cache-first offline (the app must open at all) */
    e.respondWith(
      fetch(e.request).then(function(res){
        if(res && res.status === 200){
          var cl = res.clone();
          caches.open(SHELL).then(function(c){ c.put(e.request, cl); });
        }
        return res;
      }).catch(function(){
        return caches.open(SHELL).then(function(c){
          return c.match(e.request, { ignoreSearch: true }).then(function(hit){
            if(hit) return hit;
            if(e.request.mode === "navigate") return c.match("./index.html");
            throw new Error("offline and uncached");
          });
        });
      })
    );
  }
});
