/* Boot. */
import "./install.js?v=t48.3";
import { $, rlog } from "./util.js?v=t48.3";
import { BUILD, ANG_MIN, ANG_MAX, baniById } from "./config.js?v=t48.3";
import { angKey, baniKey } from "./data.js?v=t48.3";
import { initStream } from "./stream.js?v=t48.3";
import { activeCtx, lastAngCtx, ready as placeReady, flushPlace } from "./store.js?v=t48.3";
import * as E from "./engine.js?v=t48.3";
import { initUI } from "./ui.js?v=t48.3";
import "./sheets.js?v=t48.3";
import "./followme.js?v=t48.3";
import "./history.js?v=t48.3";
import { initSync } from "./sync.js?v=t48.3";

try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch {}

window.addEventListener("error", e => rlog("error", "window.error", { msg: String(e.message), at: (e.filename || "").split("/").pop() + ":" + e.lineno }));
window.addEventListener("unhandledrejection", e => rlog("error", "unhandled", { msg: String(e.reason && (e.reason.message || e.reason)) }));

function readLink() {
  const q = new URLSearchParams(location.search);
  const ang = parseInt(q.get("ang"), 10), bani = q.get("bani"), line = q.get("line");
  const idx = line != null && line !== "" && !isNaN(+line) ? Math.max(0, parseInt(line, 10)) : null;
  if (q.has("ang") || q.has("bani") || q.has("line")) {
    // strip at once, so a refresh never re-applies the link
    try { history.replaceState(null, "", location.pathname + location.hash); } catch {}
  }
  if (bani && baniById(bani)) return { key: baniKey(bani), idx };
  if (ang >= ANG_MIN && ang <= ANG_MAX) return { key: angKey(ang), idx };
  return null;
}

async function boot() {
  await placeReady;                                    // §5.7
  rlog("info", "boot", { build: BUILD, ctx: activeCtx(), w: innerWidth, h: innerHeight });
  initStream($("stream"));
  initUI();
  const link = readLink();
  if (link && link.idx != null) await E.openTarget(link.key, link.idx);
  else if (link) {
    if (link.key.startsWith("b:")) await E.openBani(link.key.slice(2));
    else { if (activeCtx().startsWith("bani:")) await E.enterCtx(lastAngCtx(), { noView: true }); await E.gotoItem(link.key); }
  }
  else await E.enterCtx(activeCtx());
  initSync();
  if (new URLSearchParams(location.search).has("selftest")) setTimeout(() => import("./selftest.js?v=t48.3").then(m => m.runSelfTest()), 1500);
}

window.addEventListener("pagehide", () => { E.saveViewNow(); flushPlace(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { E.saveViewNow(); flushPlace(); } });

boot().catch(e => rlog("error", "boot.fail", String(e && e.stack || e)));
