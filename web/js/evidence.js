// "Evidence" graphs for every statistical analysis, drawn from the results the analysis already reports (no extra data needed):
//  * p-value  -> bell curve of the test statistic under "no difference"; the rejection zone (alpha 0.05) and the area beyond the observed result are shaded
//  * rho / tau -> strength-of-relationship scale (-1 to +1) with shaded bands and an illustrative trend line tilted by the value
//  * IQR / median / lowest / highest -> box-and-whisker plot with the interquartile box shaded
import * as T from './stats.js?v=202612061805';
const NS = 'http://www.w3.org/2000/svg';
const el = (t, a = {}, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
const G = '#0E812E', RD = '#D7263D', GO = '#CB8306', GREY = '#8a948c', TXT = '#444';

// --- reading the numbers back out of an analysis result -------------------------------------------------------------------------------------
const pNum = s => { s = String(s ?? '').trim(); if (/^<\s*0?\.001/.test(s)) return 0.0005; const x = parseFloat(s); return Number.isFinite(x) && x >= 0 && x <= 1 ? x : null; };
const numOf = s => { const t = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return t ? parseFloat(t[0]) * (/%/.test(String(s)) ? 0.01 : 1) : null; };
export function pValues(a) {
  const out = [], seen = new Set(), add = (label, p) => { if (p == null) return; const k = p.toFixed(5); if (seen.has(k) || out.length >= 3) return; seen.add(k); out.push({ label, p }); };
  const m = /\bp (<\s*0\.001|=\s*[\d.]+)\)/.exec(a.comment || ''); if (m) add('Test of the hypothesis', pNum(m[1].replace(/^=\s*/, '')));
  for (const [k, v] of a.stats || []) if (/(^|\s)p(\)|\s|$)|p-value/i.test(k) && !/rho|tau/i.test(k)) add(k.replace(/\s*\bp\b\s*/i, ' ').trim() || 'p-value', pNum(v));
  const ci = a.table?.head?.findIndex(x => /^p$/i.test(x)); if (ci >= 0) for (const r of a.table.rows) add(String(r[0]), pNum(r[ci]));
  return out;
}
export function rhos(a) {
  const out = [];
  for (const [k, v] of a.stats || []) if (/rho|tau/i.test(k) && !/ p\b|p-value/i.test(k)) { const x = parseFloat(v); if (Number.isFinite(x) && Math.abs(x) <= 1) out.push({ label: k.replace(/\s*\(.*\)/, ''), r: x }); }
  const ci = a.table?.head?.findIndex(x => /rho/i.test(x)); if (ci >= 0) for (const r of a.table.rows) { const x = parseFloat(r[ci]); if (Number.isFinite(x) && Math.abs(x) <= 1 && out.length < 4) out.push({ label: String(r[0]), r: x }); }
  return out.slice(0, 4);
}
export function boxes(a) {
  const t = a.table, out = [];
  if (t) {
    const hd = t.head.map(x => String(x).toLowerCase()), iq = hd.findIndex(x => x === 'iqr'), md = hd.findIndex(x => /median/.test(x)), lo = hd.findIndex(x => x === 'lowest'), hi = hd.findIndex(x => x === 'highest');
    if (iq >= 0 && md >= 0) for (const r of t.rows) { const m = /^(.+?) to (.+)$/.exec(String(r[iq] ?? '')); if (!m) continue; const q1 = numOf(m[1]), q3 = numOf(m[2]), med = numOf(r[md]); if ([q1, q3, med].some(v => v == null)) continue;
      out.push({ label: String(r[0]), q1, q3, med, min: lo >= 0 ? numOf(r[lo]) ?? q1 : q1, max: hi >= 0 ? numOf(r[hi]) ?? q3 : q3, pct: /%/.test(String(r[md])) }); }
  }
  if (!out.length) for (const [k, v] of a.stats || []) { const m = /^(.+?) \(IQR (.+?) to (.+?)\)$/.exec(String(v)); if (m) out.push({ label: k, q1: numOf(m[2]), q3: numOf(m[3]), med: numOf(m[1]), min: numOf(m[2]), max: numOf(m[3]), pct: /%/.test(m[1]) }); }
  return out.slice(0, 12);
}

// --- drawing --------------------------------------------------------------------------------------------------------------------------------
const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
function panel(title, note, w, h) { const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'chart evid', role: 'img', 'aria-label': title }); const box = document.createElement('div'); box.className = 'chartbox evidbox';
  const t = document.createElement('div'); t.className = 'chart-title'; t.textContent = title; box.append(t, svg); if (note) { const n = document.createElement('div'); n.className = 'muted evnote'; n.textContent = note; box.append(n); } return { svg, box }; }

export function pCurve({ label, p }) {
  const W = 520, H = 190, m = { l: 44, r: 16, t: 14, b: 36 }, X0 = -4, X1 = 4, ph = H - m.t - m.b, pw = W - m.l - m.r, x = z => m.l + (z - X0) / (X1 - X0) * pw, y = d => m.t + ph - d / 0.42 * ph;
  const zc = 1.959964, zo = Math.min(3.9, Math.max(0, T.normInv(1 - p / 2))), sig = p < 0.05;
  const { svg, box } = panel(`p-value curve: ${label}`, sig ? `p ${p < 0.001 ? '< 0.001' : '= ' + p.toFixed(3)} is below 0.05: the observed result lies inside the red rejection zone, so the hypothesis is rejected.` : `p = ${p.toFixed(3)} is not below 0.05: the observed result lies inside the unshaded centre, so the hypothesis is not rejected.`, W, H);
  const area = (a, b, cls, fill, op) => { const pts = []; for (let z = a; z <= b + 1e-9; z += 0.05) pts.push(`${x(z).toFixed(1)},${y(phi(z)).toFixed(1)}`); svg.append(el('polygon', { points: `${x(a)},${y(0)} ${pts.join(' ')} ${x(b)},${y(0)}`, fill, 'fill-opacity': op, class: cls })); };
  area(-4, -zc, 'rej', RD, 0.22); area(zc, 4, 'rej', RD, 0.22);                               // rejection zone, alpha = 0.05 split over both tails
  area(-4, -zo, 'obs', GO, 0.55); area(zo, 4, 'obs', GO, 0.55);                               // area beyond the observed result = the p-value
  const pts = []; for (let z = X0; z <= X1 + 1e-9; z += 0.05) pts.push(`${x(z).toFixed(1)},${y(phi(z)).toFixed(1)}`); svg.append(el('polyline', { points: pts.join(' '), fill: 'none', stroke: G, 'stroke-width': 2.2 }));
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: '#999' }));
  for (const z of [-zc, zc]) svg.append(el('line', { x1: x(z), x2: x(z), y1: y(0), y2: y(phi(z)) - 6, stroke: RD, 'stroke-dasharray': '4 3' }));
  for (const z of [-zo, zo]) svg.append(el('line', { x1: x(z), x2: x(z), y1: y(0), y2: y(phi(z)) - 2, stroke: sig ? RD : '#222', 'stroke-width': 2 }));
  svg.append(el('text', { x: x(zo) + 5, y: y(phi(zo)) - 8, fill: '#222', 'font-weight': 700 }, `observed (p ${p < 0.001 ? '< 0.001' : '= ' + p.toFixed(3)})`));
  svg.append(el('text', { x: x(-zc) - 4, y: y(0.06), 'text-anchor': 'end', fill: RD }, 'reject'), el('text', { x: x(zc) + 4, y: y(0.06), fill: RD }, 'reject'), el('text', { x: x(0), y: y(0.2), 'text-anchor': 'middle', fill: G, 'font-weight': 700 }, 'no difference'));
  svg.append(el('text', { x: m.l + pw / 2, y: H - 6, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Test statistic if there were no real effect (standard scale)'), el('text', { transform: `translate(12,${m.t + ph / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Likelihood'));
  return box;
}

export function rhoScale(list) {
  const W = 520, rowH = 44, H = 36 + list.length * rowH + 26, m = { l: 150, r: 20 }, pw = W - m.l - m.r, x = r => m.l + (r + 1) / 2 * pw;
  const { svg, box } = panel('Strength of the relationship (rho / tau)', 'Closer to +1 or -1 = stronger. The shaded bands mark weak (under 0.2), moderate (0.2 to 0.4 / 0.7) and strong (0.7 and above); the small line shows the direction of the trend.', W, H);
  const bands = [[-1, -0.7, 0.28], [-0.7, -0.4, 0.17], [-0.4, -0.2, 0.09], [0.2, 0.4, 0.09], [0.4, 0.7, 0.17], [0.7, 1, 0.28]];
  list.forEach((it, i) => { const cy = 22 + i * rowH + 14; for (const [a, b, op] of bands) svg.append(el('rect', { x: x(a), y: cy - 11, width: x(b) - x(a), height: 22, fill: it.r >= 0 ? G : RD, 'fill-opacity': op }));
    svg.append(el('line', { x1: x(0), x2: x(0), y1: cy - 14, y2: cy + 14, stroke: '#777' }), el('rect', { x: Math.min(x(0), x(it.r)), y: cy - 5, width: Math.abs(x(it.r) - x(0)), height: 10, fill: it.r >= 0 ? G : RD, rx: 2 }),
      el('circle', { cx: x(it.r), cy, r: 6, fill: '#fff', stroke: it.r >= 0 ? G : RD, 'stroke-width': 2.5 }),
      el('text', { x: m.l - 8, y: cy + 4, 'text-anchor': 'end', fill: TXT }, it.label.length > 24 ? it.label.slice(0, 23) + '…' : it.label), el('text', { x: x(it.r), y: cy - 14, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, (it.r >= 0 ? '+' : '') + it.r.toFixed(2)));
    const sx = 8, sy = cy; svg.append(el('line', { x1: sx, y1: sy + 10 * it.r, x2: sx + 28, y2: sy - 10 * it.r, stroke: it.r >= 0 ? G : RD, 'stroke-width': 2.5, 'stroke-linecap': 'round' })); });
  const ay = 22 + list.length * rowH + 8; for (const v of [-1, -0.5, 0, 0.5, 1]) svg.append(el('text', { x: x(v), y: ay + 8, 'text-anchor': 'middle', fill: '#555' }, v.toFixed(1).replace('-0.0', '0.0')));
  svg.append(el('text', { x: m.l + pw / 2, y: H - 2, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'falls together  ←  rho / tau  →  rises together'));
  return box;
}

export function boxPlot(list) {
  const pct = list.every(b => b.pct), sc = pct ? 100 : 1, W = 520, rowH = 28, m = { l: 120, r: 16, t: 12, b: 44 }, H = m.t + m.b + list.length * rowH, pw = W - m.l - m.r;
  const lo = Math.min(...list.map(b => b.min)), hi = Math.max(...list.map(b => b.max)), pad = (hi - lo) * 0.06 || 0.05, a = lo - pad, b = hi + pad, x = v => m.l + (v - a) / (b - a) * pw;
  const { svg, box } = panel('Spread of values (interquartile range)', 'Shaded box = interquartile range (the middle half of the values); bar inside = median; whiskers = lowest to highest.', W, H);
  const f = v => pct ? (v * 100).toFixed(0) + '%' : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2).replace(/\.?0+$/, ''));
  for (let i = 0; i <= 4; i++) { const v = a + (b - a) * i / 4; svg.append(el('line', { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b, class: 'gl' }), el('text', { x: x(v), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, f(v))); }
  list.forEach((it, i) => { const cy = m.t + i * rowH + rowH / 2;
    svg.append(el('line', { x1: x(it.min), x2: x(it.max), y1: cy, y2: cy, stroke: GREY, 'stroke-width': 1.5 }), el('line', { x1: x(it.min), x2: x(it.min), y1: cy - 5, y2: cy + 5, stroke: GREY }), el('line', { x1: x(it.max), x2: x(it.max), y1: cy - 5, y2: cy + 5, stroke: GREY }),
      el('rect', { x: x(it.q1), y: cy - 8, width: Math.max(2, x(it.q3) - x(it.q1)), height: 16, fill: G, 'fill-opacity': 0.35, stroke: G, rx: 2 }), el('line', { x1: x(it.med), x2: x(it.med), y1: cy - 10, y2: cy + 10, stroke: '#222', 'stroke-width': 2.5 }),
      el('text', { x: m.l - 8, y: cy + 4, 'text-anchor': 'end', fill: TXT }, it.label.length > 18 ? it.label.slice(0, 17) + '…' : it.label)); });
  svg.append(el('text', { x: m.l + pw / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Value (lowest to highest, box = IQR)'));
  return box;
}

// all the evidence graphs for one analysis (null when its result carries no p-value, rho/tau or IQR)
export function evidence(a) {
  const parts = [], ps = pValues(a), rs = rhos(a), bx = boxes(a);
  for (const p of ps) parts.push(pCurve(p)); if (rs.length) parts.push(rhoScale(rs)); if (bx.length) parts.push(boxPlot(bx));
  if (!parts.length) return null; const d = document.createElement('div'); d.className = 'evidence'; d.append(...parts); return d;
}
