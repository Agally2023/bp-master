// Opening animation for the dashboard: side menu slides in, greeting reveals, cards rise, numbers count up, lines draw, bars grow.
// Skipped when the person (or their device) prefers reduced motion.
const reduce = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.7,.2,1)';
let first = true;
const run = (el, kf, o) => { try { return el.animate(kf, { duration: 600, easing: ease, fill: 'backwards', ...o }); } catch { return null; } };

import { odometer } from './fx.js?v=202612301009';
function countUp(el, delay) {
  if (odometer(el, Math.max(0, delay))) return;
  const m = /^(-?\d[\d,]*(?:\.\d+)?)(.*)$/.exec(el.textContent.trim()); if (!m) return;
  const end = parseFloat(m[1].replace(/,/g, '')); if (!isFinite(end)) return;
  const dec = (m[1].split('.')[1] || '').length, comma = m[1].includes(','), fin = el.textContent, t0 = performance.now() + delay, dur = 1000;
  const fmt = v => { let s = v.toFixed(dec); if (comma) s = Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); return s + m[2]; };
  el.textContent = fmt(0);
  const tick = now => { const p = Math.min(1, Math.max(0, (now - t0) / dur)); el.textContent = p >= 1 ? fin : fmt(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// Each chart animates once, at the moment it comes into the reader's view (at once if it is already on screen)
const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); animateSvg(e.target, 0, 0); } }, { threshold: 0.2 }) : null;
function charts(root, base) {
  let i = 0;
  for (const svg of root.querySelectorAll('.chartbox svg')) {
    if (svg._an) continue; svg._an = 1;
    const r = svg.getBoundingClientRect(), n = i++;
    if (!seen || (r.top < innerHeight * 0.9 && r.bottom > 0)) animateSvg(svg, base, n); else seen.observe(svg);
  }
}
function animateSvg(svg, base, i) {
  {
    const W = svg.viewBox?.baseVal?.width || svg.clientWidth || 300, d0 = base + 250 + (i % 6) * 90;
    for (const p of svg.querySelectorAll('path')) {
      if (p.getAttribute('fill') !== 'none') { run(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: d0 + 500 }); continue; }
      let len = 0; try { len = p.getTotalLength(); } catch { }
      if (len < 40 || +(p.getAttribute('stroke-width') || 1) < 1.5) continue;
      p.setAttribute('pathLength', '1');
      const a = run(p, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 1300, delay: d0 });
      if (a) a.onfinish = () => p.removeAttribute('pathLength');
    }
    for (const r of svg.querySelectorAll('rect')) {
      const w = +r.getAttribute('width') || 0, hh = +r.getAttribute('height') || 0;
      if (w > W * 0.6 || hh < 2 || w < 2) continue;
      r.style.transformBox = 'fill-box'; r.style.transformOrigin = 'bottom';
      run(r, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 800, delay: d0 + (+r.getAttribute('x') / W) * 500 });
    }
    for (const c of svg.querySelectorAll('circle')) { c.style.transformBox = 'fill-box'; c.style.transformOrigin = 'center'; run(c, [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 400, delay: d0 + 900 }); }
  }
}

export function animateIn(view, withShell) {
  if (reduce()) return;
  if (withShell) {
    const side = document.querySelector('#side'); if (side) run(side, [{ transform: 'translateX(-28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700 });
    [...document.querySelectorAll('#nav button')].forEach((b, i) => run(b, [{ transform: 'translateX(-18px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 450, delay: 150 + i * 45 }));
    const top = document.querySelector('.top'); if (top) run(top, [{ transform: 'translateY(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600 });
  }
  const gr = view.querySelector('.greet'); if (gr) { run(gr.querySelector('h2'), [{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 800, delay: 120 }); run(gr.querySelector('p'), [{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 450 }); }
  view.querySelectorAll('.kpi').forEach((k, i) => { const d = 250 + i * 70; run(k, [{ opacity: 0, transform: 'translateY(22px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: d }); const v = k.querySelector('.v'); if (v) countUp(v, d + 150); });
  view.querySelectorAll('.card').forEach((c, i) => { if (c.getBoundingClientRect().top > innerHeight + 200) return; run(c, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 500 + Math.min(i, 8) * 90 }); });
  charts(view, 400);
}

document.addEventListener('bpm:view-ready', () => {
  if (!/^#\/dashboard\b|^#?$|^#\/?$/.test(location.hash)) return;
  const v = document.getElementById('view'); if (!v || !v.querySelector('.kpi')) return;
  const shell = first; first = false; animateIn(v, shell);
});

// Changing the week, day, month or year redraws the figures: count them up again (no menu or page-entry effects)
document.addEventListener('bpm:redrawn', e => {
  const v = e.detail?.root || document.getElementById('view'); if (!v || !v.querySelector('.kpi') || reduce()) return;
  v.querySelectorAll('.kpi').forEach((k, i) => { const d = i * 50; run(k, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: d }); const n = k.querySelector('.v'); if (n) countUp(n, d + 80); });
  charts(v, 0);
});

// Any page: animate its charts as they scroll into view (also after a redraw)
{ let t = 0; const go = () => { t = 0; const v = document.getElementById('view'); if (v && !reduce()) charts(v, 0); };
  const start = () => { const v = document.getElementById('view'); if (!v) return setTimeout(start, 300); new MutationObserver(() => { if (!t) t = setTimeout(go, 150); }).observe(v, { childList: true, subtree: true }); };
  start(); }
