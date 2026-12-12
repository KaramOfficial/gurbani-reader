/* §11.5 Installing the app.
   The browser decides when the app can be installed and says so with
   `beforeinstallprompt` (Chrome, Edge, Samsung Internet). A head script
   keeps that event (it can fire before any module has loaded); this module
   turns it into the Menu's "Install the app" row. Safari has no such event:
   on an iPhone or iPad the row explains Share → Add to Home Screen instead.
   Once installed, or when already running as the installed app, the row is
   gone. */
import { bus } from "./util.js?v=t42.34";

const standalone = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

let installed = standalone();
window.addEventListener("gr:bip", () => bus.emit("install"));
window.addEventListener("appinstalled", () => { installed = true; window.__bip = null; bus.emit("install"); });

/* what the Menu shows: "prompt" (the browser's own install sheet), "ios"
   (instructions), or null (nothing to offer) */
export function installKind() {
  if (installed || standalone()) return null;
  if (window.__bip) return "prompt";
  if (ios()) return "ios";
  return null;
}

/* resolves "accepted", "dismissed" or "unavailable" */
export async function promptInstall() {
  const e = window.__bip; if (!e) return "unavailable";
  window.__bip = null;                                  // an event prompts once
  try { await e.prompt(); const c = await e.userChoice; if (c && c.outcome === "accepted") installed = true; bus.emit("install"); return c ? c.outcome : "dismissed"; }
  catch { bus.emit("install"); return "unavailable"; }
}

/* the network-only worker (sw.js): it caches nothing, it only lets the
   browser recognise the app as installable everywhere */
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  const reg = () => navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  if (document.readyState === "complete") reg(); else addEventListener("load", reg);
}
