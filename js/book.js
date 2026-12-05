/* Book mode: a two-page spread (odd Ang left, next Ang right), each page a
   whole Ang in print flow, type fitted so nothing clips. Pages turn. */

import { $, bus, esc, paNum } from "./util.js?v=t7";
import { getItem, angKey, parseKey } from "./data.js?v=t7";
import { ANG_MAX } from "./config.js?v=t7";
import { player } from "./audio.js?v=t7";
import * as E from "./engine.js?v=t7";

let left = 1, zoom = 1, seq = 0;

function pageHTML(item) {
  if (!item) return `<div class="book-text"><div class="pc"><p class="ang-hint">Couldn't load this Ang.</p></div></div><div class="book-pagenum"></div>`;
  return `<div class="book-text"><div class="pc">` + item.lines.map(l => {
    const t = l.text.split(/\s+/).filter(Boolean).map(tok => {
      const lc = tok.slice(-1);
      if (lc === ";") return `<span class="w large-pause">${esc(tok.slice(0, -1))}</span>`;
      if (lc === ",") return `<span class="w medium-pause">${esc(tok.slice(0, -1))}</span>`;
      if (lc === ".") return `<span class="w small-pause">${esc(tok.slice(0, -1))}</span>`;
      return esc(tok);
    }).join(" ");
    return `<p class="line${l.mool ? " mool" : ""}">${t}</p>`;
  }).join(" ") + `</div></div><div class="book-pagenum">ਅੰਗ ${paNum(item.id)}</div>`;
}
function fit(page) {
  // largest font size whose content fits the text box (content measured, not the clipped box)
  const box = page.querySelector(".book-text"), pc = page.querySelector(".pc"); if (!box || !pc) return 99;
  const room = box.clientHeight;
  let lo = 9, hi = 48;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    box.style.fontSize = mid + "px";
    if (pc.getBoundingClientRect().height <= room) lo = mid; else hi = mid;
  }
  return Math.floor(lo * 10) / 10;
}
async function paint() {
  const my = ++seq;
  $("bookTitle").textContent = "ਅੰਗ " + paNum(left) + (left + 1 <= ANG_MAX ? "–" + paNum(left + 1) : "") + " · Ang " + left + (left + 1 <= ANG_MAX ? "–" + (left + 1) : "");
  const [a, b] = await Promise.all([getItem(angKey(left)).catch(() => null), left + 1 <= ANG_MAX ? getItem(angKey(left + 1)).catch(() => null) : null]);
  if (my !== seq) return;
  const L = $("pageL"), R = $("pageR");
  L.innerHTML = pageHTML(a); R.innerHTML = b ? pageHTML(b) : "";
  R.style.visibility = b ? "" : "hidden";
  const f = Math.min(fit(L), b ? fit(R) : 99);
  [L, R].forEach(P => { const t = P.querySelector(".book-text"); if (t) t.style.fontSize = f + "px"; });
  applyZoom();
  $("bookPrev").disabled = left <= 1; $("bookNext").disabled = left + 2 > ANG_MAX;
}
function applyZoom() { $("bookSpread").style.transform = zoom === 1 ? "" : `scale(${zoom})`; $("bookSpread").style.transformOrigin = "center center"; $("bookZoomPct").textContent = Math.round(zoom * 100) + "%"; }
function turn(d) { const n = left + d * 2; if (n < 1 || n > ANG_MAX) return; left = n; paint(); }

export function openBook() {
  const k = E.viewedItemKey(); const p = k && parseKey(k);
  const ang = p && p.kind === "ang" ? p.id : 1;
  left = ang % 2 === 1 ? ang : ang - 1;
  if (!player.paused) player.pause();
  $("book").hidden = false;
  paint();
}
export function closeBook() {
  if ($("book").hidden) return;
  $("book").hidden = true;
  E.land(angKey(left), 0, { mark: false, park: false });
}
bus.on("book:open", openBook);
bus.on("book:close", closeBook);
$("bookClose").onclick = closeBook;
$("bookPrev").onclick = () => turn(-1);
$("bookNext").onclick = () => turn(1);
$("bookZoomIn").onclick = () => { zoom = Math.min(2, +(zoom + 0.1).toFixed(2)); applyZoom(); };
$("bookZoomOut").onclick = () => { zoom = Math.max(0.5, +(zoom - 0.1).toFixed(2)); applyZoom(); };
window.addEventListener("keydown", e => {
  if ($("book").hidden) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); turn(-1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); turn(1); }
  else if (e.key === "Escape") closeBook();
}, true);
$("book").addEventListener("wheel", e => { if (e.ctrlKey) { e.preventDefault(); zoom = Math.max(0.5, Math.min(2, zoom - Math.sign(e.deltaY) * 0.1)); applyZoom(); } }, { passive: false });
let sx = null;
$("book").addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
$("book").addEventListener("touchend", e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) turn(dx < 0 ? 1 : -1); }, { passive: true });
