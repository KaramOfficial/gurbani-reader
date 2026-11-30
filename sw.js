/* Gurbani Reader service worker (DESIGN-V3 §4.1, §10.1, §10.2).
   Version = the app's BUILD token: bump it with the app's BUILD and
   the old shell cache is retired on activate. The token's charset is
   [a-z0-9.-] — the same single grammar the page's extractBuildToken
   parses (design §10.1); the three physical copies (this file, the
   page's BUILD, the page's reader-build comment) are asserted
   byte-identical by the ship gate (R-buildidentity).
   Three caches:
     reader-shell-<BUILD>  the app shell — network-first online,
                           cache-first offline (the shell must open
                           with no network at all)
     reader-data-v1        timing/chunk JSON — stale-while-revalidate,
                           50 MB cap
     reader-audio-v1       audio — cache-first, 400 MB cap and at
                           most 80 entries, §4.1 pinning approximated
                           by recency (pinned = most recent: current
                           + next items are the freshest writes)
   NO durable app state lives in Cache Storage — heads, journal and
   settings are localStorage/ReaderStore only; these caches hold
   bytes, never truth. */
var BUILD = "2026-11-29-v2-rewrite";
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
var OPAQUE_ESTIMATE = 6 * 1024 * 1024;   /* §10.2: a response whose size cannot be read counts a conservative 6 MB — a cap must over-count, never under-count */

self.addEventListener("install", function(e){
  e.waitUntil(
    caches.open(SHELL).then(function(c){
      /* §10.2: install is ATOMIC — cache.addAll or nothing. A partial
         shell never activates: on failure the shell cache is deleted
         and every waiting client is told, so the page can log
         sw.install.fail instead of discovering a broken shell
         offline. Runtime caching still fills the shell
         opportunistically afterwards. */
      return c.addAll(SHELL_FILES).catch(function(err){
        return caches.delete(SHELL).then(function(){
          return self.clients.matchAll({ type: "window", includeUncontrolled: true });
        }).then(function(cls){
          cls.forEach(function(cl){ try{ cl.postMessage({ type: "sw-install-fail", url: String(err && err.message || err).slice(0, 120) }); }catch(_){} });
        });
      });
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

/* bounded trim (§10.2): sizes come from content-length where readable;
   an opaque response counts OPAQUE_ESTIMATE. Oldest entries
   (insertion order) go first; maxEntries caps the count as well. */
function trimCache(name, maxBytes, maxEntries){
  return caches.open(name).then(function(c){
    return c.keys().then(function(keys){
      var total = 0, sizes = [];
      return Promise.all(keys.map(function(req){
        return c.match(req).then(function(res){
          var n = OPAQUE_ESTIMATE;
          if(res){
            if(res.type !== "opaque"){
              var h = res.headers.get("content-length");
              n = h ? (parseInt(h, 10) || 0) : 0;
            }
          }
          sizes.push({ req: req, n: n }); total += n;
        });
      })).then(function(){
        var i = 0;
        while((total > maxBytes || (maxEntries && sizes.length - i > maxEntries)) && i < sizes.length){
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
              c.put(e.request, cl).then(function(){ trimCache(AUDIO, 400 * 1024 * 1024, 80); });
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
              c.put(e.request, cl).then(function(){ trimCache(DATA, 50 * 1024 * 1024, 0); });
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
       fight), cache-first offline (the app must open at all). The
       shell cache is trimmed to 20 MB like every other cache (§10.2). */
    e.respondWith(
      fetch(e.request).then(function(res){
        if(res && res.status === 200){
          var cl = res.clone();
          caches.open(SHELL).then(function(c){ c.put(e.request, cl).then(function(){ trimCache(SHELL, 20 * 1024 * 1024, 0); }); });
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
