// Motion touches taken from "10 high-craft transitions", chosen for what BP Master needs:
//  odometer (KPI figures roll digit by digit), text morph (Sign in -> Signing in...), ring to checkmark (saved / synced / imported),
//  quick-actions button that fans out in a stagger, and the menu icon that swaps with a blur. The edge glow while loading is in the stylesheet.
// All of it is skipped when the person asked for reduced motion.
const reduce = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.7,.2,1)', spring = 'cubic-bezier(.34,1.56,.64,1)';
const an = (el, kf, o) => { try { return el.animate(kf, { duration: 400, easing: ease, fill: 'backwards', ...o }); } catch { return null; } };
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

// ---- 1. odometer: every digit is a reel that rolls to its value; the text goes back to plain after it lands
export function odometer(el, delay = 0) {
  const text = el.textContent.trim(); if (!/\d/.test(text) || reduce() || el.dataset.od) return false;
  el.dataset.od = '1'; el.setAttribute('aria-label', text);
  const frag = document.createDocumentFragment(); let k = 0; const total = (text.match(/\d/g) || []).length;
  for (const c of text) {
    if (!/\d/.test(c)) { const s = document.createElement('span'); s.className = 'od-s'; s.textContent = c; s.setAttribute('aria-hidden', 'true'); frag.append(s); continue; }
    const col = document.createElement('span'), reel = document.createElement('span'); col.className = 'od-d'; reel.className = 'od-r'; col.setAttribute('aria-hidden', 'true');
    for (let d = 0; d <= 9; d++) { const n = document.createElement('span'); n.textContent = d; reel.append(n); }
    col.append(reel); frag.append(col);
    const to = -(+c) * 1.1, i = k++;      // left digits settle last, like a counter
    an(reel, [{ transform: 'translateY(0)' }, { transform: `translateY(${to}em)` }], { duration: 650 + (total - i) * 110, delay, easing: 'cubic-bezier(.16,.8,.24,1)', fill: 'both' });
  }
  el.replaceChildren(frag);
  setTimeout(() => { el.textContent = text; el.removeAttribute('aria-label'); delete el.dataset.od; }, delay + 650 + total * 110 + 120);
  return true;
}

// ---- 2. text morph on the sign-in button
function setLabel(btn, label, spin) {
  const old = btn.firstElementChild?.classList.contains('fx-lab') ? btn.firstElementChild : null;
  const s = document.createElement('span'); s.className = 'fx-lab';
  if (spin) { const r = document.createElement('i'); r.className = 'fx-spin'; s.append(r); }
  s.append(label);
  if (old) { old.style.position = 'absolute'; an(old, [{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: 'blur(6px)', transform: 'translateY(-8px)' }], { duration: 220, fill: 'forwards' }); setTimeout(() => old.remove(), 240); }
  else btn.replaceChildren();
  btn.append(s); an(s, [{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(8px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 320, delay: old ? 90 : 0 });
}
document.addEventListener('submit', e => {
  const f = e.target, btn = f?.matches?.('form.box') && f.querySelector('button[type=submit]'); if (!btn || reduce() || !/^sign in$/i.test(btn.textContent.trim())) return;
  btn.style.position = 'relative'; btn.style.overflow = 'hidden'; const orig = btn.textContent.trim(); setLabel(btn, 'Signing in…', true); btn.disabled = true;
  let n = 0; const t = setInterval(() => {      // back to "Sign in" when the page shows an error or the form is gone
    const err = f.querySelector('.err-msg:not([hidden])'); if (++n > 100 || !f.isConnected || err) { clearInterval(t); if (f.isConnected) { btn.disabled = false; setLabel(btn, orig, false); } }
  }, 250);
}, true);

// ---- 3. ring to checkmark inside the success messages
const OK = /saved|imported|synced|updated|uploaded|installed|downloaded|added|created|approved|copied|complete|done/i;
function tick(toast) {
  if (reduce() || toast.querySelector('.fx-ok') || toast.classList.contains('bad') || !OK.test(toast.textContent)) return;
  const s = svgEl('svg', { viewBox: '0 0 24 24', class: 'fx-ok', 'aria-hidden': 'true' });
  const ring = svgEl('circle', { cx: 12, cy: 12, r: 10, fill: 'currentColor', 'fill-opacity': 0, stroke: 'currentColor', 'stroke-width': 2, pathLength: 1 });
  const tk = svgEl('path', { d: 'M7 12.5l3.2 3.2L17 9', fill: 'none', stroke: '#0A5F22', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1 });
  s.append(ring, tk); toast.prepend(s);
  an(ring, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 420 });
  an(ring, [{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 200, delay: 380, fill: 'both' });
  an(tk, [{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 0 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1 }], { duration: 300, delay: 480, fill: 'both' });
}

// ---- 4. quick actions: a + button whose choices fan out along an arc, one after the other
const QUICK = [['entry', 'Data entry'], ['reports', 'Reports'], ['kpis', 'KPIs'], ['updates', 'App updates']];
function fab() {
  if (document.getElementById('fab')) return;
  const items = QUICK.filter(([id]) => document.querySelector(`#nav button[data-r=${id}]`)); if (!items.length) return;
  const wrap = document.createElement('div'); wrap.id = 'fab'; wrap.className = 'fab';
  const main = document.createElement('button'); main.type = 'button'; main.className = 'fab-main'; main.setAttribute('aria-label', 'Quick actions'); main.setAttribute('aria-expanded', 'false');
  main.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const R = 84, pos = items.map((_, i) => { const a = (90 + i * (90 / Math.max(1, items.length - 1))) * Math.PI / 180; return [Math.round(R * Math.cos(a)), Math.round(-R * Math.sin(a))]; });
  const kids = items.map(([id, label], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fab-item'; b.title = label; b.setAttribute('aria-label', label); b.hidden = true;
    const ic = document.querySelector(`#nav button[data-r=${id}] svg`); if (ic) b.append(ic.cloneNode(true));
    const t = document.createElement('span'); t.textContent = label; b.append(t);
    b.onclick = () => { location.hash = '#/' + id; set(false); }; return b;
  });
  let open = false;
  const set = o => {
    open = o; main.setAttribute('aria-expanded', String(o)); wrap.classList.toggle('open', o);
    an(main, [{ transform: o ? 'rotate(0)' : 'rotate(135deg)' }, { transform: o ? 'rotate(135deg)' : 'rotate(0)' }], { duration: 320, easing: spring, fill: 'forwards' });
    kids.forEach((b, i) => {
      const [x, y] = pos[i], d = (o ? i : kids.length - 1 - i) * 55;
      if (o) { b.hidden = false; an(b, [{ transform: 'translate(0,0) scale(.3)', opacity: 0 }, { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1 }], { duration: reduce() ? 1 : 420, delay: reduce() ? 0 : d, easing: spring, fill: 'both' }); }
      else { const a = an(b, [{ transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1 }, { transform: 'translate(0,0) scale(.3)', opacity: 0 }], { duration: reduce() ? 1 : 240, delay: reduce() ? 0 : d / 2, fill: 'both' }); setTimeout(() => { if (!open) b.hidden = true; }, 240 + d / 2 + 30); }
    });
  };
  main.onclick = () => set(!open);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) set(false); });
  document.addEventListener('click', e => { if (open && !wrap.contains(e.target)) set(false); });
  wrap.append(...kids, main); document.body.append(wrap);
}

// ---- 5. the menu button swaps between "menu" and "close" with a blur
function menuSwap(mb) {
  if (mb.dataset.fx) return; mb.dataset.fx = '1'; const menuSvg = mb.firstElementChild?.cloneNode(true); if (!menuSvg) return;
  const closeSvg = menuSvg.cloneNode(true); closeSvg.innerHTML = '<path d="M6 6l12 12M18 6L6 18"/>';
  new MutationObserver(() => {
    const o = mb.getAttribute('aria-expanded') === 'true', cur = mb.firstElementChild, next = (o ? closeSvg : menuSvg).cloneNode(true); if (reduce()) { mb.replaceChildren(next); return; }
    mb.replaceChildren(next);
    if (cur) { const g = cur.cloneNode(true); g.style.cssText = 'position:absolute;pointer-events:none'; mb.style.position = 'relative'; mb.append(g); an(g, [{ opacity: 1, filter: 'blur(0)', transform: 'rotate(0)' }, { opacity: 0, filter: 'blur(6px)', transform: `rotate(${o ? -90 : 90}deg) scale(.6)` }], { duration: 220, fill: 'forwards' }); setTimeout(() => g.remove(), 240); }
    an(next, [{ opacity: 0, filter: 'blur(6px)', transform: `rotate(${o ? 90 : -90}deg) scale(.6)` }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 300, delay: 60 });
  }).observe(mb, { attributes: true, attributeFilter: ['aria-expanded'] });
}

function wire() {
  const t = document.getElementById('toast'); if (t) new MutationObserver(() => { if (t.classList.contains('show')) tick(t); }).observe(t, { attributes: true, attributeFilter: ['class'] });
  const app = document.getElementById('app');
  const boot = () => { if (app && !app.hidden) { const mb = document.getElementById('menu'); if (mb) menuSwap(mb); if (document.querySelector('#nav button')) fab(); } };
  if (app) new MutationObserver(boot).observe(app, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  boot();
}
document.readyState === 'loading' ? addEventListener('DOMContentLoaded', wire) : wire();
