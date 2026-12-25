// Small touches of craft, applied everywhere from one place (nothing in the views has to change):
//  tap-pill glide (the highlight slides between Day / Week / Month / Year), magnetic buttons, hold-to-confirm for delete buttons,
//  squash on switches, a progress sweep on buttons that are working, and a value bubble that tilts with the speed of a slider.
// Everything is skipped when the person asked for reduced motion.
const still = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---- 1. tap pill glide: one green pill moves under the pressed button; a redrawn bar starts where the old pill was
const lastPill = new Map();
function pill(seg) {
  if (seg._pill) return; const key = seg.getAttribute('aria-label') || seg.className, p = document.createElement('i'); p.className = 'pill'; seg._pill = p;
  seg.classList.add('glide'); seg.prepend(p);
  const place = (animate) => {
    const on = seg.querySelector('button[aria-pressed=true]'); if (!on) { p.style.opacity = 0; return; }
    p.style.opacity = 1; const x = on.offsetLeft, w = on.offsetWidth;
    if (!animate || still()) p.style.transition = 'none'; else p.style.transition = '';
    p.style.width = w + 'px'; p.style.transform = `translateX(${x}px)`; lastPill.set(key, { x, w, t: Date.now() });
  };
  const old = lastPill.get(key);
  if (old && Date.now() - old.t < 3000 && !still()) { p.style.transition = 'none'; p.style.width = old.w + 'px'; p.style.transform = `translateX(${old.x}px)`; p.getBoundingClientRect(); requestAnimationFrame(() => place(true)); }
  else place(false);
  new MutationObserver(() => place(true)).observe(seg, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
}

// ---- 2. hold to confirm: a red delete button must be held for a moment (keyboard use keeps the normal question)
let held = null;
document.addEventListener('click', e => {
  const b = e.target.closest?.('.btn.danger'); if (!b || b._ok || e.detail === 0 || b.disabled) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!b._warned) { b._warned = 1; const t = b.title; b.title = 'Press and hold to confirm'; b.classList.add('nudge'); setTimeout(() => { b.classList.remove('nudge'); b._warned = 0; b.title = t; }, 1400); }
}, true);
document.addEventListener('pointerdown', e => {
  const b = e.target.closest?.('.btn.danger'); if (!b || b.disabled || e.button > 0) return;
  b.classList.add('holding'); b.style.setProperty('--hold', '0');
  const t0 = performance.now(), MS = 900;
  const tick = () => { if (held?.b !== b) return; const f = Math.min(1, (performance.now() - t0) / MS); b.style.setProperty('--hold', f);
    if (f >= 1) { cancel(); b._ok = 1; const c = window.confirm; window.confirm = () => true; try { b.click(); } finally { window.confirm = c; b._ok = 0; } } else held.raf = requestAnimationFrame(tick); };
  held = { b, raf: requestAnimationFrame(tick) };
});
function cancel() { if (!held) return; cancelAnimationFrame(held.raf); held.b.classList.remove('holding'); held.b.style.setProperty('--hold', '0'); held = null; }
['pointerup', 'pointercancel', 'pointerleave', 'dragstart'].forEach(ev => document.addEventListener(ev, e => { if (held && (ev !== 'pointerleave' || e.target === held.b)) cancel(); }, true));

// ---- 3. magnetic buttons: a normal-size button leans a few pixels towards the pointer
if (fine) {
  document.addEventListener('pointermove', e => {
    if (still()) return; const b = e.target.closest?.('.btn:not(.sm):not(:disabled):not(.danger)');
    if (!b) { if (mag) { mag.style.transform = ''; mag = null; } return; }
    if (mag && mag !== b) mag.style.transform = ''; mag = b;
    const r = b.getBoundingClientRect(), dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    b.style.transform = `translate(${(dx * 8).toFixed(1)}px,${(dy * 6).toFixed(1)}px)`;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (mag) { mag.style.transform = ''; mag = null; } }, true);
}
let mag = null;

// ---- 4. squash on a switch / tick box
document.addEventListener('change', e => { const c = e.target; if (c?.type === 'checkbox' && !still()) { c.classList.remove('squash'); void c.offsetWidth; c.classList.add('squash'); } });

// ---- 5. progress sweep on a button that is busy (disabled with a text ending in "…")
const busy = b => { const on = b.disabled && /(…|\.\.\.)\s*$/.test(b.textContent || ''); if (on) b.dataset.busy = '1'; else delete b.dataset.busy; };

// ---- 6. slider with a value bubble that tilts with the speed of the drag
function slider(r) {
  if (r._bub) return; const b = document.createElement('div'); b.className = 'rbub'; document.body.append(b); r._bub = b;
  let lx = 0, lt = 0, tilt = 0, raf = 0, show = false;
  const pos = () => { const rc = r.getBoundingClientRect(), min = +r.min || 0, max = +r.max || 100, f = (r.value - min) / ((max - min) || 1), x = rc.left + 10 + f * (rc.width - 20);
    b.textContent = r.getAttribute('aria-valuetext') || (Math.abs(r.value) < 10 ? (+r.value).toFixed(2).replace(/\.?0+$/, '') : Math.round(r.value)); b.style.left = x + 'px'; b.style.top = (rc.top - 6) + 'px'; return x; };
  const loop = () => { tilt *= 0.86; b.style.transform = `translate(-50%,-100%) rotate(${tilt.toFixed(1)}deg)`; if (show || Math.abs(tilt) > .3) raf = requestAnimationFrame(loop); else { raf = 0; b.classList.remove('on'); } };
  const move = () => { const x = pos(), t = performance.now(); if (lt) tilt = Math.max(-22, Math.min(22, tilt + (x - lx) / Math.max(1, t - lt) * 5)); lx = x; lt = t; if (!raf) raf = requestAnimationFrame(loop); };
  r.addEventListener('pointerdown', () => { if (still()) return; show = true; lx = pos(); lt = 0; b.classList.add('on'); if (!raf) raf = requestAnimationFrame(loop); });
  r.addEventListener('input', () => { if (show) move(); });
  ['pointerup', 'pointercancel', 'blur'].forEach(ev => addEventListener(ev, () => { show = false; }));
}

// ---- wiring: attach to what is on the page now and to whatever the views draw later
let q = 0;
const scan = root => {
  root.querySelectorAll?.('.seg').forEach(pill);
  root.querySelectorAll?.('input[type=range]').forEach(slider);
};
function start() {
  const v = document.getElementById('view') || document.body; scan(document);
  new MutationObserver(ms => {
    for (const m of ms) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement, bt = t?.closest?.('button.btn'); if (bt && (m.type !== 'attributes' || m.attributeName === 'disabled')) busy(bt); }
    if (!q) q = setTimeout(() => { q = 0; scan(document); }, 80);
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
}
document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
