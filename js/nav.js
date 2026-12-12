/* §7.13 Back: the way back to where the reader was, by the phone's own Back
   (Android, a browser's back) or the island's Back pill (an iPhone has no
   Back). One stack of layers, newest last:
     { kind: "ctx", ctx }       a reading context left for another (a Paath
                                left for Review, a search hit, a Bani…)
     { kind: "surface", back }  an open sheet or popup
   The browser's history holds at most ONE entry of ours on top of the page:
   present while the stack has layers, gone when it is empty, so Back on a
   page with nothing to go back to leaves the app as it always did. Back
   pops the top layer: a surface closes, a context is re-entered at the
   screen it was left on (its view memory, 5.4).
   Contexts never loop: entering one that is already on the stack takes the
   stack back to below it (Paath → Review → Paath leaves nothing to go back to).
   The context layers last for the session (sessionStorage), so a reload or an
   iPhone bringing the app back keeps the way back. */
import { bus, rlog } from "./util.js?v=t42.36";

const SS = "gurbani-reader:back-v1";
const MAX = 12;
let layers = [];
try { const a = JSON.parse(sessionStorage.getItem(SS) || "[]"); if (Array.isArray(a)) layers = a.filter(l => l && typeof l.ctx === "string").slice(-MAX).map(l => ({ kind: "ctx", ctx: l.ctx })); } catch {}

let armed = false;      // our history entry is the current one
let trimming = false;   // a history.back() of our own is under way
let backing = false;    // a context switch made by Back itself (records nothing)
let ctxBack = null;     // the engine's way into a context (set by engine.js)
let ctxValid = () => true;

function persist() {
  try { sessionStorage.setItem(SS, JSON.stringify(layers.filter(l => l.kind === "ctx").map(l => ({ ctx: l.ctx })))); } catch {}
  bus.emit("back");
}
function arm() {
  if (armed || trimming) return;           // a trim under way re-arms when it lands
  try { history.pushState({ grBack: 1 }, ""); armed = true; } catch {}
}
/* the stack emptied by the app itself (a sheet closed by ✕): take our history
   entry away too, so the next Back leaves the app. Deferred a tick, so a close
   that is followed at once by a new layer (a sheet's row opening Review)
   keeps the entry instead of going back and forth */
let settleT = 0;
function settleSoon() {
  clearTimeout(settleT);
  settleT = setTimeout(() => {
    if (layers.length || !armed || trimming) return;
    trimming = true; armed = false;
    try { history.back(); } catch { trimming = false; }
  }, 0);
}
function drop(pred) {
  const n = layers.length;
  layers = layers.filter((l, j) => !pred(l, j));
  if (layers.length !== n) { persist(); if (!layers.length) settleSoon(); }
}

window.addEventListener("popstate", () => {
  armed = false;
  if (trimming) { trimming = false; if (layers.length) arm(); return; }
  goBack();
});
/* pop layers until one acts (a context that no longer exists is skipped) */
function goBack() {
  let l;
  while ((l = layers.pop())) {
    if (l.kind === "surface") { persist(); l.back(); break; }
    if (ctxValid(l.ctx) && ctxBack) {
      persist();
      backing = true;
      rlog("info", "back", { to: l.ctx });
      Promise.resolve(ctxBack(l.ctx)).finally(() => { backing = false; });
      break;
    }
  }
  if (!l) persist();
  if (layers.length) arm();
}

/* ---------- for engine.js ---------- */
export function setCtxBack(enter, valid) { ctxBack = enter; ctxValid = valid || ctxValid; }
/* the stack after a switch from `from` to `to`: back to below `to` when it is
   already there (no loops), else `from` on top (the oldest falls off past
   MAX). Pure: the self-check walks it. */
export function switchLayers(ls, from, to) {
  const i = ls.map(l => l.kind === "ctx" ? l.ctx : null).lastIndexOf(to);
  if (i >= 0) return ls.filter((l, j) => !(l.kind === "ctx" && j >= i));
  const out = ls.concat({ kind: "ctx", ctx: from });
  const ctxs = out.filter(l => l.kind === "ctx");
  return ctxs.length > MAX ? out.filter(l => l !== ctxs[0]) : out;
}
/* the active context changes from `from` to `to` (a deliberate switch) */
export function noteCtxSwitch(from, to) {
  if (backing || !from || from === to) return;
  const n = layers.length;
  layers = switchLayers(layers, from, to);
  persist();
  if (layers.length > n) arm(); else if (!layers.length) settleSoon();
}

/* ---------- for sheets.js: a sheet or popup is a layer while open ---------- */
export function openSurface(id, back) { drop(l => l.id === id); layers.push({ kind: "surface", id, back }); arm(); }
export function closeSurface(id) { drop(l => l.kind === "surface" && l.id === id); }

/* ---------- for the island's Back pill (ui.js) ---------- */
/* the context Back would return to, while nothing is open over the page */
export function backTarget() {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (l.kind === "surface") return null;
    if (ctxValid(l.ctx)) return l.ctx;
  }
  return null;
}
/* the pill goes back the way the phone does: through history, so the two
   never disagree about what is left */
export function back() {
  if (armed) { try { history.back(); return; } catch {} }
  goBack();
}

/* boot: a reload keeps the context layers; our history entry is re-made if
   the reload lost it, or taken away if nothing is left to go back to */
const onOurs = !!(history.state && history.state.grBack);
if (layers.length) { if (onOurs) armed = true; else arm(); }
else if (onOurs) { armed = true; settleSoon(); }
