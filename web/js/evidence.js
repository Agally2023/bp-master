// "Evidence" graphs for every statistical analysis, drawn from the results the analysis already reports (no extra data needed):
//  * p-value  -> bell curve of the test statistic under "no difference"; the rejection zone (alpha 0.05) and the area beyond the observed result are shaded
//  * rho / tau -> strength-of-relationship scale (-1 to +1) with shaded bands and an illustrative trend line tilted by the value
//  * IQR / median / lowest / highest -> box-and-whisker plot with the interquartile box shaded
<<<<<<< HEAD
import * as T from './stats.js?v=202612071905';
=======
import * as T from './stats.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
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
function evidenceFallback(a) {
  const parts = [], ps = pValues(a), rs = rhos(a), bx = boxes(a);
  for (const p of ps) parts.push(pCurve(p)); if (rs.length) parts.push(rhoScale(rs)); if (bx.length) parts.push(boxPlot(bx));
  if (!parts.length) return null; const d = document.createElement('div'); d.className = 'evidence'; d.append(...parts); const w = document.createElement('div'); w.className = 'evwrap'; w.append(d, glossary()); return w;
}

// =====================================================================================================================================================
// REAL-DATA graphs: statlist.js records every test while an analysis runs (stats.js REC), so each graph below is drawn from the actual numbers tested.
// =====================================================================================================================================================
const lg = x => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
const DENS = {
  z: () => phi,
  t: v => x => Math.exp(lg((v + 1) / 2) - lg(v / 2)) / Math.sqrt(v * Math.PI) * Math.pow(1 + x * x / v, -(v + 1) / 2),
  chi2: k => x => x <= 0 ? 0 : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.log(2) - lg(k / 2)),
  f: (d1, d2) => x => x <= 0 ? 0 : Math.exp(0.5 * (d1 * Math.log(d1 * x) + d2 * Math.log(d2) - (d1 + d2) * Math.log(d1 * x + d2)) - Math.log(x) - (lg(d1 / 2) + lg(d2 / 2) - lg((d1 + d2) / 2)))
};
const bis = (f, lo, hi) => { for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; f(m) > 0.05 ? lo = m : hi = m; } return (lo + hi) / 2; };   // value whose upper-tail p is 0.05
function testOf(t) {                                    // -> { name, kind, stat, df, df2, p, two } the real test statistic of a recorded call
  const r = t.res || {}, A = t.args || [];
  const tt = (name, stat, df) => stat == null || df == null || !Number.isFinite(stat) ? null : { name, kind: 't', stat, df, p: r.p, two: true };
  switch (t.fn) {
    case 'spearman': return r.rho == null ? null : tt('Spearman rho', r.rho * Math.sqrt((r.n - 2) / Math.max(1e-12, 1 - r.rho * r.rho)), r.n - 2);
    case 'pearson': return r.r == null ? null : tt('Pearson r', r.r * Math.sqrt((r.n - 2) / Math.max(1e-12, 1 - r.r * r.r)), r.n - 2);
    case 'linreg': return r.slope == null || !r.se ? null : tt('Regression slope', r.slope / r.se, r.n - 2);
    case 'welch': case 'pairedT': case 'oneSampleT': return tt({ welch: 'Welch t-test', pairedT: 'Paired t-test', oneSampleT: 't-test' }[t.fn], r.t, r.df);
    case 'mannWhitney': return r.z == null ? null : { name: 'Mann-Whitney', kind: 'z', stat: r.z, p: r.p, two: true };
    case 'wilcoxon': case 'wilcoxonPaired': return r.z == null ? null : { name: 'Wilcoxon signed-rank', kind: 'z', stat: r.z, p: r.p, two: true };
    case 'mannKendall': return r.z == null ? null : { name: 'Mann-Kendall trend', kind: 'z', stat: r.z, p: r.p, two: true };
    case 'twoProp': return r.z == null ? null : { name: 'Two proportions', kind: 'z', stat: r.z, p: r.p, two: true };
    case 'kruskal': return r.H == null ? null : { name: 'Kruskal-Wallis H', kind: 'chi2', stat: r.H, df: r.df, p: r.p };
    case 'chi2Table': return r.chi2 == null ? null : { name: 'Chi-square', kind: 'chi2', stat: r.chi2, df: r.df, p: r.p };
    case 'anova': return r.F == null ? null : { name: 'ANOVA F', kind: 'f', stat: r.F, df: r.df1, df2: r.df2, p: r.p };
  } return null;
}
// the real sampling distribution of the test statistic, the 5% rejection zone and the shaded area beyond the value found in the data
function nullCurve(s, t0) {
  const W = 520, H = 200, m = { l: 44, r: 16, t: 16, b: 38 }, pw = W - m.l - m.r, ph = H - m.t - m.b, two = s.two;
  const pdf = s.kind === 'z' ? DENS.z() : s.kind === 't' ? DENS.t(s.df) : s.kind === 'chi2' ? DENS.chi2(s.df) : DENS.f(s.df, s.df2);
  const upper = s.kind === 'chi2' ? x => 1 - 0 : null; void upper;
  let crit, X0, X1;
  if (s.kind === 'z') { crit = 1.959964; } else if (s.kind === 't') { crit = T.tInv(0.975, s.df); } else if (s.kind === 'chi2') { crit = bis(x => T.chi2P(x, s.df), 0, 5000); } else { crit = bis(x => T.fP(x, s.df, s.df2), 0, 5000); }
  const a = Math.abs(s.stat), reach = Math.max(crit * 1.5, a * 1.12);
  if (two) { X0 = -Math.max(reach, 3.6); X1 = -X0; } else { X0 = 0; X1 = Math.max(reach, crit * 1.6); }
  const x = v => m.l + (v - X0) / (X1 - X0) * pw, N = 240, xs = Array.from({ length: N + 1 }, (_, i) => X0 + (X1 - X0) * i / N);
  let ymax = Math.max(...xs.filter(v => two || v >= X1 * 0.03).map(pdf).filter(Number.isFinite)) * 1.12; if (!Number.isFinite(ymax) || ymax <= 0) ymax = 1;
  const y = d => m.t + ph - Math.min(d, ymax) / ymax * ph, sig = s.p != null && s.p < 0.05, ps = s.p == null ? '' : s.p < 0.001 ? '< 0.001' : '= ' + s.p.toFixed(3);
  const { svg, box } = panel(`${s.name}: where your data fall`, `Real result: statistic ${s.stat.toFixed(2)}${s.df ? ` (df ${s.df}${s.df2 ? ', ' + s.df2 : ''})` : ''}, p ${ps}. The curve is the distribution expected if there were no real effect; red = the 5% rejection zone (beyond ${crit.toFixed(2)}${two ? ' either way' : ''}); orange = the share of outcomes at least as extreme as yours, which is the p-value. ${sig ? 'Your value lies in the rejection zone: the hypothesis is rejected.' : 'Your value lies in the unshaded centre: the hypothesis is not rejected.'}`, W, H);
  const area = (lo, hi, fill, op) => { const ps_ = xs.filter(v => v >= lo && v <= hi); if (ps_.length < 2) return; svg.append(el('polygon', { points: `${x(ps_[0])},${y(0)} ${ps_.map(v => `${x(v).toFixed(1)},${y(pdf(v)).toFixed(1)}`).join(' ')} ${x(ps_.at(-1))},${y(0)}`, fill, 'fill-opacity': op })); };
  if (two) { area(X0, -crit, RD, 0.22); area(crit, X1, RD, 0.22); area(X0, -a, GO, 0.55); area(a, X1, GO, 0.55); } else { area(crit, X1, RD, 0.22); area(a, X1, GO, 0.55); }
  svg.append(el('polyline', { points: xs.map(v => `${x(v).toFixed(1)},${y(pdf(v)).toFixed(1)}`).join(' '), fill: 'none', stroke: G, 'stroke-width': 2.2 }), el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: '#999' }));
  const tick = Math.pow(10, Math.floor(Math.log10((X1 - X0) / 4))) * ([1, 2, 5].find(k => (X1 - X0) / 4 / (Math.pow(10, Math.floor(Math.log10((X1 - X0) / 4)))) <= k) || 10);
  for (let v = Math.ceil(X0 / tick) * tick; v <= X1 + 1e-9; v += tick) svg.append(el('line', { x1: x(v), x2: x(v), y1: y(0), y2: y(0) + 4, stroke: '#999' }), el('text', { x: x(v), y: y(0) + 15, 'text-anchor': 'middle', fill: '#555' }, +v.toFixed(2)));
  for (const v of two ? [-a, a] : [a]) { const xv = Math.min(X1, Math.max(X0, v)); svg.append(el('line', { x1: x(xv), x2: x(xv), y1: y(0), y2: y(pdf(xv)) - 2, stroke: sig ? RD : '#222', 'stroke-width': 2.2 })); }
  svg.append(el('text', { x: Math.min(W - m.r - 4, x(Math.min(X1, a)) + 5), y: m.t + 8, fill: '#222', 'font-weight': 700, 'text-anchor': x(a) > W * 0.7 ? 'end' : 'start' }, `your data: ${s.stat.toFixed(2)}`));
  svg.append(el('text', { x: m.l + pw / 2, y: H - 6, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, `${s.kind === 'z' ? 'z score' : s.kind === 't' ? 't value' : s.kind === 'chi2' ? 'chi-square value' : 'F value'} (expected spread if there were no effect)`), el('text', { transform: `translate(12,${m.t + ph / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Likelihood'));
  if (t0) { const pl = plainBox(t0, s); if (pl) box.insertBefore(pl, svg); box.append(formulaBlock(t0, s, pdf, crit)); }
  return box;
}

const fmtv = (v, pct) => pct ? (v * 100).toFixed(0) + '%' : (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/\.?0+$/, ''));
const nice = (lo, hi) => { const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.05 || 0.5; return [lo - pad, hi + pad]; };
const ptsOf = (arr, k = 160) => arr.length <= k ? arr : arr.filter((_, i) => i % Math.ceil(arr.length / k) === 0);
const jit = i => ((i * 2654435761) % 1000) / 1000 - 0.5;                          // fixed pseudo-random spread so a graph never changes between draws

function scatter(t, a) {
  const [xs, ys] = t.args; const P = xs.map((v, i) => [Number(v), Number(ys[i])]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])); if (P.length < 3) return null;
  const W = 520, H = 280, m = { l: 56, r: 16, t: 14, b: 44 }, X = P.map(p => p[0]), Y = P.map(p => p[1]), [x0, x1] = nice(Math.min(...X), Math.max(...X)), [y0, y1] = nice(Math.min(...Y), Math.max(...Y)), px = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), py = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const pcX = X.every(v => v >= 0 && v <= 1.5) && /surviv|%|compliance|prevalence|rate|ratio/i.test(a.title + (a.chart?.y || '')), pcY = Y.every(v => v >= 0 && v <= 1.5) && /surviv|%|compliance|prevalence|rate|ratio/i.test(a.title + (a.chart?.y || ''));
  const r = t.res, key = t.fn === 'spearman' ? `Spearman rho ${r.rho?.toFixed(2)}` : t.fn === 'pearson' ? `Pearson r ${r.r?.toFixed(2)}` : `slope ${r.slope?.toPrecision(3)}, R² ${r.r2?.toFixed(2)}`, ps = r.p == null ? '' : r.p < 0.001 ? ', p < 0.001' : ', p = ' + r.p.toFixed(3);
  const { svg, box } = panel(`Your data: ${P.length} pairs · ${key}${ps}`, 'Each dot is one real record; the line is the least-squares trend through them. A steeper, tighter line means a stronger relationship.', W, H);
  for (let i = 0; i <= 4; i++) { const vy = y0 + (y1 - y0) * i / 4, vx = x0 + (x1 - x0) * i / 4; svg.append(el('line', { x1: m.l, x2: W - m.r, y1: py(vy), y2: py(vy), class: 'gl' }), el('text', { x: m.l - 6, y: py(vy) + 3, 'text-anchor': 'end', fill: '#555' }, fmtv(vy, pcY)), el('text', { x: px(vx), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, fmtv(vx, pcX))); }
  const lr = (() => { const n = P.length, mx = X.reduce((s, v) => s + v, 0) / n, my = Y.reduce((s, v) => s + v, 0) / n; let sxy = 0, sxx = 0; for (const [u, v] of P) { sxy += (u - mx) * (v - my); sxx += (u - mx) ** 2; } const b = sxx ? sxy / sxx : 0; return { b, a: my - b * mx }; })();
  for (const [u, v] of ptsOf(P, 600)) svg.append(el('circle', { cx: px(u), cy: py(v), r: 3.4, fill: G, 'fill-opacity': 0.55 }));
  svg.append(el('line', { x1: px(x0), y1: py(lr.a + lr.b * x0), x2: px(x1), y2: py(lr.a + lr.b * x1), stroke: RD, 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
  const lab = (a.stats || []).map(s => /\(([^()]+) vs ([^()]+)\)/.exec(s[0])).find(Boolean);
  svg.append(el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 6, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, lab ? lab[1] : 'First value (x)'), el('text', { transform: `translate(13,${m.t + (H - m.t - m.b) / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, lab ? lab[2] : 'Second value (y)'));
  return box;
}

function groupsPlot(groups, labels, a, titleNote) {
  const G_ = groups.map((g, i) => ({ label: labels[i] || 'Group ' + (i + 1), v: g.map(Number).filter(Number.isFinite) })).filter(g => g.v.length).slice(0, 14); if (G_.length < 2) return null;
  const all = G_.flatMap(g => g.v), pct = all.every(v => v >= 0 && v <= 1.5) && /surviv|%|compliance|prevalence|rate|ratio|viab/i.test(a.title + (a.chart?.y || '')), [x0, x1] = nice(Math.min(...all), Math.max(...all));
  const W = 520, rowH = 32, m = { l: 118, r: 16, t: 12, b: 44 }, H = m.t + m.b + G_.length * rowH, x = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r);
  const { svg, box } = panel(`Your data: ${all.length} values in ${G_.length} groups`, `${titleNote || ''}Every dot is one real record. Shaded box = interquartile range (IQR, middle half of the values), black bar = median, whiskers = lowest to highest.`.trim(), W, H);
  for (let i = 0; i <= 4; i++) { const v = x0 + (x1 - x0) * i / 4; svg.append(el('line', { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b, class: 'gl' }), el('text', { x: x(v), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, fmtv(v, pct))); }
  G_.forEach((g, i) => { const cy = m.t + i * rowH + rowH / 2, s = [...g.v].sort((p, q) => p - q), q = f => T.quantile(s, f), q1 = q(0.25), q3 = q(0.75), md = q(0.5);
    svg.append(el('line', { x1: x(s[0]), x2: x(s.at(-1)), y1: cy, y2: cy, stroke: GREY }), el('rect', { x: x(q1), y: cy - 9, width: Math.max(2, x(q3) - x(q1)), height: 18, fill: G, 'fill-opacity': 0.25, stroke: G, rx: 2 }));
    ptsOf(g.v, 120).forEach((v, j) => svg.append(el('circle', { cx: x(v), cy: cy + jit(j + i * 7) * 14, r: 2.4, fill: GO, 'fill-opacity': 0.7 })));
    svg.append(el('line', { x1: x(md), x2: x(md), y1: cy - 11, y2: cy + 11, stroke: '#222', 'stroke-width': 2.6 }), el('text', { x: m.l - 8, y: cy + 1, 'text-anchor': 'end', fill: TXT }, (g.label.length > 16 ? g.label.slice(0, 15) + '…' : g.label)), el('text', { x: m.l - 8, y: cy + 12, 'text-anchor': 'end', fill: '#777', 'font-size': 9 }, `n=${g.v.length} · med ${fmtv(md, pct)}`)); });
  svg.append(el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, a.chart?.y?.replace(/\s*\(%\)/, '') || 'Recorded value'));
  return box;
}

function diffPlot(vals, mu, name, a) {       // histogram of the real differences / values with the IQR band and the reference line
  const v = vals.map(Number).filter(Number.isFinite); if (v.length < 4) return null; const s = [...v].sort((p, q) => p - q), q1 = T.quantile(s, 0.25), q3 = T.quantile(s, 0.75), md = T.quantile(s, 0.5), [x0, x1] = nice(s[0], s.at(-1)), bins = Math.min(20, Math.max(6, Math.round(Math.sqrt(v.length) * 1.6))), bw = (x1 - x0) / bins, cnt = Array(bins).fill(0);
  for (const u of v) cnt[Math.min(bins - 1, Math.floor((u - x0) / bw))]++;
  const W = 520, H = 230, m = { l: 48, r: 16, t: 16, b: 42 }, x = u => m.l + (u - x0) / (x1 - x0) * (W - m.l - m.r), cm = Math.max(...cnt), y = c => H - m.b - c / cm * (H - m.t - m.b), pct = false;
  const { svg, box } = panel(`Your data: ${v.length} ${name}`, `Bars = how many real records fall in each range. Shaded band = interquartile range (${fmtv(q1, pct)} to ${fmtv(q3, pct)}); black line = median ${fmtv(md, pct)}; red dashed line = ${mu ? 'the reference value ' + fmtv(mu, pct) : 'no change (0)'}.`, W, H);
  svg.append(el('rect', { x: x(q1), y: m.t, width: Math.max(2, x(q3) - x(q1)), height: H - m.t - m.b, fill: G, 'fill-opacity': 0.13 }));
  cnt.forEach((c, i) => svg.append(el('rect', { x: x(x0 + i * bw) + 1, y: y(c), width: Math.max(1, x(x0 + bw) - x(x0) - 2), height: y(0) - y(c), fill: GO, 'fill-opacity': 0.75 })));
  for (let i = 0; i <= 4; i++) { const u = x0 + (x1 - x0) * i / 4; svg.append(el('text', { x: x(u), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, fmtv(u, pct))); }
  for (let i = 0; i <= 3; i++) { const c = Math.round(cm * i / 3); svg.append(el('text', { x: m.l - 6, y: y(c) + 3, 'text-anchor': 'end', fill: '#555' }, c)); }
  svg.append(el('line', { x1: x(md), x2: x(md), y1: m.t, y2: H - m.b, stroke: '#222', 'stroke-width': 2.5 }));
  if (mu >= x0 && mu <= x1) svg.append(el('line', { x1: x(mu), x2: x(mu), y1: m.t, y2: H - m.b, stroke: RD, 'stroke-dasharray': '5 4', 'stroke-width': 2 }));
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: '#999' }), el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Value (difference or measurement)'), el('text', { transform: `translate(12,${m.t + (H - m.t - m.b) / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Records'));
  return box;
}

function trendPlot(ys, res, a) {
  const P = ys.map((v, i) => [i + 1, v == null ? null : Number(v)]).filter(p => Number.isFinite(p[1])); if (P.length < 4) return null;
  const labs = a.chart?.cats && a.chart.cats.length === ys.length ? a.chart.cats : null, Y = P.map(p => p[1]), [y0, y1] = nice(Math.min(...Y), Math.max(...Y)), W = 520, H = 250, m = { l: 56, r: 16, t: 14, b: 42 }, x = i => m.l + (i - 1) / Math.max(1, ys.length - 1) * (W - m.l - m.r), y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const pct = Y.every(v => v >= 0 && v <= 1.5) && /surviv|%|compliance|prevalence|rate|ratio|viab/i.test(a.title + (a.chart?.y || '')), slope = res.slope ?? 0, ic = T.quantile(Y.map((v, k) => v - slope * P[k][0]).sort((p, q) => p - q), 0.5);
  const { svg, box } = panel(`Your data: ${P.length} points in time order · tau ${res.tau?.toFixed(2)}, p ${res.p < 0.001 ? '< 0.001' : '= ' + res.p?.toFixed(3)}`, 'Dots/line = the real values in time order; the red line is the median (Theil-Sen) trend. Tau is the share of rising minus falling pairs: +1 always rising, -1 always falling.', W, H);
  for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4; svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'gl' }), el('text', { x: m.l - 6, y: y(v) + 3, 'text-anchor': 'end', fill: '#555' }, fmtv(v, pct))); }
  const step = Math.ceil(ys.length / 10); ys.forEach((_, i) => { if (i % step === 0) svg.append(el('text', { x: x(i + 1), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, labs ? String(labs[i]).slice(0, 8) : i + 1)); });
  svg.append(el('polyline', { points: P.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' '), fill: 'none', stroke: G, 'stroke-width': 2 }), ...P.map(p => el('circle', { cx: x(p[0]), cy: y(p[1]), r: 3.5, fill: G })));
  svg.append(el('line', { x1: x(1), y1: y(ic + slope), x2: x(ys.length), y2: y(ic + slope * ys.length), stroke: RD, 'stroke-width': 2.4, 'stroke-dasharray': '6 4' }), el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, a.chart?.x === 'ISO week' ? 'Period (in order)' : a.chart?.x || 'Order'), el('text', { transform: `translate(13,${m.t + (H - m.t - m.b) / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, a.chart?.y || 'Value'));
  return box;
}

function propsPlot(t) {
  const [k1, n1, k2, n2] = t.args; if (!n1 || !n2) return null; const W = 520, H = 190, m = { l: 90, r: 20, t: 14, b: 38 }, rows = [['Group 1', k1, n1], ['Group 2', k2, n2]], x = p => m.l + p * (W - m.l - m.r);
  const { svg, box } = panel(`Your data: ${k1}/${n1} vs ${k2}/${n2}`, 'Bars = the real proportion in each group; the whisker is its 95% (Wilson) confidence interval. Non-overlapping whiskers point to a real difference.', W, H);
  for (let i = 0; i <= 4; i++) svg.append(el('line', { x1: x(i / 4), x2: x(i / 4), y1: m.t, y2: H - m.b, class: 'gl' }), el('text', { x: x(i / 4), y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555' }, i * 25 + '%'));
  rows.forEach(([lab, k, n], i) => { const cy = m.t + 26 + i * 52, p = k / n, w = T.wilson(k, n); svg.append(el('rect', { x: x(0), y: cy - 12, width: x(p) - x(0), height: 24, fill: i ? GO : G, 'fill-opacity': 0.7, rx: 2 }), w ? el('line', { x1: x(w.lo ?? w[0]), x2: x(w.hi ?? w[1]), y1: cy, y2: cy, stroke: '#222', 'stroke-width': 2 }) : el('g'), el('text', { x: m.l - 8, y: cy + 4, 'text-anchor': 'end', fill: TXT }, lab), el('text', { x: x(p) + 6, y: cy - 16, fill: '#222', 'font-weight': 700 }, `${(p * 100).toFixed(1)}%`)); });
  svg.append(el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Proportion'));
  return box;
}

function tableCounts(t) {
  const M = t.args[0]; if (!Array.isArray(M) || !M.length) return null; const R = M.length, C = M[0].length, rt = M.map(r => r.reduce((s, v) => s + v, 0)), ct = M[0].map((_, j) => M.reduce((s, r) => s + r[j], 0)), N = rt.reduce((s, v) => s + v, 0); if (!N || R * C > 24) return null;
  const cells = []; for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) cells.push({ o: M[i][j], e: rt[i] * ct[j] / N, l: `r${i + 1}·c${j + 1}` });
  const W = 520, H = 220, m = { l: 44, r: 16, t: 14, b: 40 }, mx = Math.max(...cells.map(c => Math.max(c.o, c.e))) * 1.1, bw = (W - m.l - m.r) / cells.length, y = v => H - m.b - v / mx * (H - m.t - m.b);
  const { svg, box } = panel(`Your data: ${N} counted in ${R} × ${C} cells`, 'Green = the real count in each cell; the dashed marker = the count expected if the groups behaved alike. The larger the gaps, the larger the chi-square.', W, H);
  cells.forEach((c, i) => { const x = m.l + i * bw; svg.append(el('rect', { x: x + 4, y: y(c.o), width: bw - 8, height: y(0) - y(c.o), fill: G, 'fill-opacity': 0.7 }), el('line', { x1: x + 1, x2: x + bw - 1, y1: y(c.e), y2: y(c.e), stroke: RD, 'stroke-width': 2.4, 'stroke-dasharray': '4 3' }), el('text', { x: x + bw / 2, y: H - m.b + 14, 'text-anchor': 'middle', fill: '#555', 'font-size': 9 }, c.l), el('text', { x: x + bw / 2, y: y(c.o) - 4, 'text-anchor': 'middle', fill: '#222' }, c.o)); });
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: '#999' }), el('text', { x: m.l + (W - m.l - m.r) / 2, y: H - 4, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Cell (row · column) — observed vs expected count'), el('text', { transform: `translate(12,${m.t + (H - m.t - m.b) / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, 'Count'));
  return box;
}


// ---- the formulas behind each curve, with the real numbers of the analysis put in, plus the equivalent Excel formulas so a manual check gives the same figures
const f4 = v => v == null || !Number.isFinite(v) ? '?' : Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) < 0.001 && v !== 0 ? v.toExponential(2) : +v.toFixed(4);
const PDF_TXT = {
  z: 'f(x) = e^(−x²/2) / √(2π)',
  t: 'f(x) = Γ((ν+1)/2) / (√(νπ)·Γ(ν/2)) · (1 + x²/ν)^(−(ν+1)/2)',
  chi2: 'f(x) = x^(k/2−1) · e^(−x/2) / (2^(k/2) · Γ(k/2)),  x > 0',
  f: 'f(x) = √[ (d₁x)^d₁ · d₂^d₂ / (d₁x + d₂)^(d₁+d₂) ] / (x · B(d₁/2, d₂/2)),  x > 0'
};
function formulaLines(t, s) {
  const r = t.res || {}, A = t.args || [], L = [];
  const p2 = '2 × P(T > |t|)';
  switch (t.fn) {
    case 'spearman': case 'pearson': { const v = t.fn === 'spearman' ? r.rho : r.r, sym = t.fn === 'spearman' ? 'ρ' : 'r';
      L.push(['Statistic', t.fn === 'spearman' ? 'ρ = Pearson correlation of the RANKS of x and y   (no ties: ρ = 1 − 6Σd² / (n(n²−1)))' : 'r = Σ(x−x̄)(y−ȳ) / √[Σ(x−x̄)² · Σ(y−ȳ)²]'], ['Your data', `n = ${r.n}, ${sym} = ${f4(v)}`],
        ['Test value', `t = ${sym}·√((n−2)/(1−${sym}²)) = ${f4(v)}·√((${r.n}−2)/(1−${f4(v)}²)) = ${f4(s.stat)},  df = n−2 = ${s.df}`], ['p-value', `p = ${p2} = ${f4(s.p)}`],
        ['Excel', `${sym} =CORREL(RANK.AVG(x),RANK.AVG(y))  ·  t =${sym}*SQRT((n-2)/(1-${sym}^2))  ·  p =T.DIST.2T(ABS(t),${s.df})`]); break; }
    case 'linreg': L.push(['Statistic', 'b = Σ(x−x̄)(y−ȳ) / Σ(x−x̄)²,  t = b / SE(b),  df = n−2'], ['Your data', `n = ${r.n}, slope b = ${f4(r.slope)}, SE = ${f4(r.se)}, R² = ${f4(r.r2)}`], ['Test value', `t = ${f4(r.slope)} / ${f4(r.se)} = ${f4(s.stat)}, df = ${s.df}`], ['p-value', `p = ${p2} = ${f4(s.p)}`], ['Excel', `=SLOPE(y,x)  ·  =RSQ(y,x)  ·  p =T.DIST.2T(ABS(t),${s.df})`]); break;
    case 'welch': L.push(['Statistic', 't = (x̄₁ − x̄₂) / √(s₁²/n₁ + s₂²/n₂),  df = (s₁²/n₁ + s₂²/n₂)² / [ (s₁²/n₁)²/(n₁−1) + (s₂²/n₂)²/(n₂−1) ]'], ['Your data', `x̄₁ = ${f4(r.m1)} (n₁ = ${r.n1}), x̄₂ = ${f4(r.m2)} (n₂ = ${r.n2})`], ['Test value', `t = ${f4(s.stat)}, df = ${f4(s.df)}`], ['p-value', `p = ${p2} = ${f4(s.p)}`], ['Excel', `=T.TEST(range1,range2,2,3)  (two-tailed, unequal variance)`]); break;
    case 'pairedT': L.push(['Statistic', 't = d̄ / (s_d / √n),  d = after − before,  df = n−1'], ['Your data', `n = ${r.n}, d̄ = ${f4(r.mean)}, s_d = ${f4(r.sd)}`], ['Test value', `t = ${f4(r.mean)} / (${f4(r.sd)} / √${r.n}) = ${f4(s.stat)}, df = ${s.df}`], ['p-value', `p = ${p2} = ${f4(s.p)}`], ['Excel', `=T.TEST(before,after,2,1)`]); break;
    case 'oneSampleT': L.push(['Statistic', 't = (x̄ − μ₀) / (s / √n),  df = n−1'], ['Your data', `n = ${r.n}, x̄ − μ₀ = ${f4(r.diff)}`], ['Test value', `t = ${f4(s.stat)}, df = ${s.df}`], ['p-value', `p = ${p2} = ${f4(s.p)}`], ['Excel', `=T.TEST(range, array of μ₀, 2, 1)  or  =T.DIST.2T(ABS(t),${s.df})`]); break;
    case 'mannWhitney': L.push(['Statistic', 'U = R₁ − n₁(n₁+1)/2;  z = (|U − n₁n₂/2| − 0.5) / σ,  σ = √[ n₁n₂/12 · ((N+1) − Σ(t³−t)/(N(N−1))) ]'], ['Your data', `n₁ = ${r.n1}, n₂ = ${r.n2}, U = ${f4(r.U)}`], ['Test value', `z = ${f4(s.stat)}`], ['p-value', `p = 2 × (1 − Φ(|z|)) = ${f4(s.p)}`], ['Excel', `z above, then p =2*(1-NORM.S.DIST(ABS(z),TRUE))`]); break;
    case 'wilcoxon': case 'wilcoxonPaired': L.push(['Statistic', 'W⁺ = sum of the ranks of the positive differences;  z = (W⁺ − n(n+1)/4 − 0.5·sign) / √[ n(n+1)(2n+1)/24 − Σ(t³−t)/48 ]'], ['Your data', `n (non-zero differences) = ${r.nz}, W⁺ = ${f4(r.W)}, median = ${f4(r.median)}`], ['Test value', `z = ${f4(s.stat)}`], ['p-value', `p = 2 × (1 − Φ(|z|)) = ${f4(s.p)}`], ['Excel', `p =2*(1-NORM.S.DIST(ABS(z),TRUE))`]); break;
    case 'mannKendall': L.push(['Statistic', 'S = Σ sign(yⱼ − yᵢ) over all pairs i<j;  τ = S / (n(n−1)/2);  z = (S − sign(S)) / √Var(S),  Var(S) = [n(n−1)(2n+5) − Σt(t−1)(2t+5)] / 18'], ['Your data', `n = ${r.n}, S = ${f4(r.S)}, τ = ${f4(r.tau)}`], ['Test value', `z = ${f4(s.stat)}`], ['p-value', `p = 2 × (1 − Φ(|z|)) = ${f4(s.p)}`], ['Excel', `S =SUMPRODUCT(SIGN(...)) over pairs  ·  p =2*(1-NORM.S.DIST(ABS(z),TRUE))`]); break;
    case 'twoProp': L.push(['Statistic', 'z = (p₁ − p₂) / √[ p̄(1−p̄)(1/n₁ + 1/n₂) ],  p̄ = (k₁+k₂)/(n₁+n₂)'], ['Your data', `p₁ = ${A[0]}/${A[1]} = ${f4(r.p1)}, p₂ = ${A[2]}/${A[3]} = ${f4(r.p2)}`], ['Test value', `z = ${f4(s.stat)}`], ['p-value', `p = 2 × (1 − Φ(|z|)) = ${f4(r.pz)}${r.p !== r.pz ? `  (Fisher exact used for small counts: ${f4(r.p)})` : ''}`], ['Excel', `p =2*(1-NORM.S.DIST(ABS(z),TRUE))`]); break;
    case 'kruskal': L.push(['Statistic', 'H = [12 / (N(N+1))] · Σ Rᵢ²/nᵢ − 3(N+1), divided by the tie correction 1 − Σ(t³−t)/(N³−N);  Rᵢ = rank sum of group i'], ['Your data', `k = ${r.k} groups, N = ${r.N} records`], ['Test value', `H = ${f4(s.stat)},  df = k−1 = ${s.df}`], ['p-value', `p = P(χ² > H) = ${f4(s.p)}`], ['Excel', `p =CHISQ.DIST.RT(${f4(s.stat)},${s.df})  ·  critical value =CHISQ.INV.RT(0.05,${s.df})`]); break;
    case 'anova': L.push(['Statistic', 'F = [SSB/(k−1)] / [SSW/(N−k)]'], ['Your data', `k = ${r.k} groups, N = ${r.N} records, η² = ${f4(r.eta2)}`], ['Test value', `F = ${f4(s.stat)},  d₁ = ${s.df}, d₂ = ${s.df2}`], ['p-value', `p = P(F > ${f4(s.stat)}) = ${f4(s.p)}`], ['Excel', `p =F.DIST.RT(${f4(s.stat)},${s.df},${s.df2})  ·  critical value =F.INV.RT(0.05,${s.df},${s.df2})`]); break;
    case 'chi2Table': L.push(['Statistic', 'χ² = Σ (O − E)² / E,  E = row total × column total / N  (Yates −0.5 on 2×2 tables),  df = (rows−1)(columns−1)'], ['Your data', `N = ${r.N}, ${r.cells} cells`], ['Test value', `χ² = ${f4(s.stat)},  df = ${s.df}`], ['p-value', `p = P(χ² > ${f4(s.stat)}) = ${f4(s.p)}`], ['Excel', `p =CHISQ.DIST.RT(${f4(s.stat)},${s.df})  ·  =CHISQ.TEST(observed,expected)`]); break;
  }
  return L;
}
function formulaBlock(t, s, pdf, crit) {
  const d = document.createElement('details'); d.className = 'formula'; const sm = document.createElement('summary'); sm.textContent = 'Formula and values behind this curve'; d.append(sm);
  const wrap = document.createElement('div'); wrap.className = 'fbody';
  const rows = formulaLines(t, s);
  const pdfSub = s.kind === 'z' ? 'f(x) = e^(−x²/2) / √(2π)' : s.kind === 't' ? `ν = ${f4(s.df)}` : s.kind === 'chi2' ? `k = ${s.df}` : `d₁ = ${s.df}, d₂ = ${s.df2}`;
  rows.push(['Curve (density)', PDF_TXT[s.kind] + (s.kind === 'z' ? '' : `   with ${pdfSub}`)], ['Excel curve', { z: '=NORM.S.DIST(x,FALSE)', t: `=T.DIST(x,${f4(s.df)},FALSE)`, chi2: `=CHISQ.DIST(x,${s.df},FALSE)`, f: `=F.DIST(x,${s.df},${s.df2},FALSE)` }[s.kind] + '   (fill a column of x values and chart f(x))'],
    ['5% critical value', `${f4(crit)}${s.two ? ' (±)' : ''}`], ['Height of the curve at your value', `f(${f4(s.stat)}) = ${f4(pdf(s.stat))}`]);
  const tb = document.createElement('table'); tb.className = 'tbl'; for (const [k, v] of rows) { const tr = document.createElement('tr'), a = document.createElement('th'), b = document.createElement('td'); a.textContent = k; b.textContent = v; tr.append(a, b); tb.append(tr); }
  wrap.append(tb); d.append(wrap); return d;
}

// ---- plain-language reading of each test, with the real numbers, for readers without a statistics background
const strength = r => { const x = Math.abs(r); return x >= 0.7 ? 'strong' : x >= 0.4 ? 'moderate' : x >= 0.2 ? 'weak' : 'almost no'; };
const chance = p => p < 0.001 ? 'less than 1 in 1,000' : `about ${(p * 100).toFixed(p < 0.1 ? 1 : 0)} in 100`;
function plainText(t, s) {
  const r = t.res || {}, p = s.p, sig = p != null && p < 0.05, A = t.args || [];
  const verdict = p == null ? '' : sig ? ` The chance of seeing a difference this big by luck alone is ${chance(p)} (${p < 0.001 ? 'p < 0.001' : 'p = ' + p.toFixed(3)}). That is below the usual 5-in-100 limit, so it is very likely REAL, not luck.` : ` The chance of seeing a difference this big by luck alone is ${chance(p)} (p = ${p.toFixed(3)}). That is above the usual 5-in-100 limit, so we cannot say it is real: it may just be normal ups and downs.`;
  switch (t.fn) {
    case 'spearman': case 'pearson': { const v = t.fn === 'spearman' ? r.rho : r.r; return `Question: when one value goes up, does the other tend to move too? Answer from ${r.n} pairs: there is ${Math.abs(v) < 0.2 ? 'almost no link (a very faint ' + (v >= 0 ? 'upward' : 'downward') + ' tilt)' : 'a ' + strength(v) + ' ' + (v >= 0 ? 'upward (both rise together)' : 'downward (one rises as the other falls)') + ' link'} (${t.fn === 'spearman' ? 'rho' : 'r'} = ${v.toFixed(2)}; 0 = no link, +1 or −1 = perfect link).` + (p == null ? '' : sig ? ` The chance this link is luck is ${chance(p)}, so it is probably real.` : ` The chance this link is just luck is ${chance(p)}, so it is not proven.`); }
    case 'linreg': return `Question: how much does y change for every 1 step in x? Answer: about ${r.slope?.toPrecision(3)} per step, and the line explains ${(r.r2 * 100).toFixed(0)}% of the ups and downs.` + verdict;
    case 'kruskal': case 'anova': return `Question: do the ${r.k} groups really differ, or do they only look different? We rank all ${r.N} records from lowest to highest and see whether some groups sit mostly at the top or bottom.${verdict}`;
    case 'mannWhitney': case 'welch': return `Question: do the two groups really differ? We compared ${r.n1} records against ${r.n2}.${verdict}`;
    case 'wilcoxon': case 'wilcoxonPaired': return `Question: is the typical change really different from zero? The middle (median) change is ${T.fn(r.median)} from ${r.n} records.${verdict}`;
    case 'pairedT': return `Question: did the value really change between before and after? The average change is ${T.fn(r.mean)} from ${r.n} pairs.${verdict}`;
    case 'oneSampleT': return `Question: is the average really different from the target? It is off by ${T.fn(r.diff)} on average (${r.n} records).${verdict}`;
    case 'mannKendall': return `Question: is there a steady rise or fall over time? tau = ${r.tau.toFixed(2)} (+1 = always rising, −1 = always falling, 0 = no pattern), from ${r.n} points. ${r.tau > 0 ? 'The values lean upwards.' : r.tau < 0 ? 'The values lean downwards.' : 'No lean either way.'}` + (p == null ? '' : sig ? ` The chance of seeing a trend this clear by luck is ${chance(p)}, so the trend is probably real.` : ` The chance of seeing a trend this clear by luck is ${chance(p)}, so the trend is not proven.`);
    case 'twoProp': return `Question: is the rate really different between the two groups? Group 1 is ${(r.p1 * 100).toFixed(1)}% (${A[0]} of ${A[1]}), group 2 is ${(r.p2 * 100).toFixed(1)}% (${A[2]} of ${A[3]}).${verdict}`;
    case 'chi2Table': return `Question: are the counts spread the way we would expect if the groups behaved alike? We compare what was counted with what would be expected by chance (${r.N} records).${verdict}`;
  } return '';
}
function plainBox(t, s) { const txt = plainText(t, s); if (!txt) return null; const d = document.createElement('div'); d.className = 'plain'; const b = document.createElement('b'); b.textContent = 'In plain words: '; d.append(b, txt); return d; }
function glossary() {
  const d = document.createElement('details'); d.className = 'gloss'; const sm = document.createElement('summary'); sm.textContent = 'New to statistics? What do these words mean?'; d.append(sm);
  const items = [['p-value', 'The chance that the pattern you see is just luck. Small (under 0.05, i.e. 5 in 100) = probably real. Large = could easily be luck, so nothing is proven.'], ['Curve (bell shape)', 'Shows what results luck alone would give. Most outcomes sit in the middle. If your result lands far out in the shaded tail, luck is an unlikely explanation.'], ['Red zone', 'The unlikely 5% of outcomes. Land inside it and the result counts as real ("significant").'], ['Orange area', 'The share of outcomes at least as extreme as yours. Its size is the p-value.'], ['z, t, chi-square, F, H', 'Just a score that turns your data into one number that can be placed on the curve. The further from the middle, the stronger the evidence.'], ['rho / tau', 'How strongly two things move together: 0 = no link, +1 = rise together perfectly, −1 = one rises while the other falls.'], ['Median and IQR', 'Median = the middle value. IQR = the range holding the middle half of the records (shown as the shaded box); a narrow box means consistent values.'], ['n', 'How many records were used. More records = more trustworthy.'], ['Significant / not significant', '"Significant" means very likely real. "Not significant" does not mean there is no difference, only that this data cannot prove one.']];
  const ul = document.createElement('dl'); for (const [k, v] of items) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; ul.append(a, b); } d.append(ul); return d;
}

const labelsFor = (a, k) => { const t = a.table, c = a.chart?.cats; if (t && t.rows.length === k) return t.rows.map(r => String(r[0])); if (c && c.length === k) return c.map(s => String(s).replace(/ \(n=\d+\)$/, '')); if (t && t.rows.length > k) { /* groups with too few records were left out of the test */ } return []; };

const pre = (a, uniq, t) => { const i = uniq.indexOf(t), r = a.table?.rows?.length === uniq.length && /^[^\d]/.test(String(a.table.rows[i][0])) ? String(a.table.rows[i][0]) : ''; return r ? `${r} · ` : `Test ${i + 1} of ${uniq.length} · `; };
export function evidence(a) {
  const tests = a.tests || [], parts = [], used = new Set(); let curves = 0, shown = 0;
  const bySmallP = [...tests];   // in the order the analysis ran them: the headline test first
  const seen = new Set(), uniq = bySmallP.filter(t => { const k = t.fn + JSON.stringify(t.res?.p) + JSON.stringify(t.args?.[0])?.length; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const t of uniq) {
    if (shown >= 4) break;
    try {
      let g = null;
      if (['spearman', 'pearson', 'linreg'].includes(t.fn)) g = scatter(t, a);
      else if (t.fn === 'kruskal' || t.fn === 'anova') g = groupsPlot(t.args[0], t.labels && t.labels.every(x => x != null) ? t.labels : labelsFor(a, t.args[0].length), a);
      else if (t.fn === 'mannWhitney' || t.fn === 'welch') g = groupsPlot([t.args[0], t.args[1]], ['Group 1', 'Group 2'], a);
      else if (t.fn === 'wilcoxon') g = diffPlot(t.args[0], t.args[1] || 0, 'values tested', a);
      else if (t.fn === 'wilcoxonPaired' || t.fn === 'pairedT') g = diffPlot(t.args[0].map((v, i) => Number(t.args[1][i]) - Number(v)), 0, 'before→after differences', a);
      else if (t.fn === 'oneSampleT') g = diffPlot(t.args[0], t.args[1] || 0, 'values tested', a);
      else if (t.fn === 'mannKendall') g = trendPlot(t.args[0], t.res, a);
      else if (t.fn === 'twoProp') g = propsPlot(t);
      else if (t.fn === 'chi2Table') g = tableCounts(t);
      if (g) { if (uniq.length > 1) { const tt = g.querySelector('.chart-title'); if (tt) tt.textContent = pre(a, uniq, t) + tt.textContent; } parts.push(g); shown++; }
      const s = testOf(t); if (s && curves < 3 && s.p != null) { const k = s.name + s.stat.toFixed(3); if (!used.has(k)) { used.add(k); { const c = nullCurve(s, t); if (uniq.length > 1) { const tt = c.querySelector('.chart-title'); if (tt) tt.textContent = pre(a, uniq, t) + tt.textContent; } parts.push(c); curves++; } } }
    } catch (e) { console.warn('evidence', a.id, t.fn, e); }
  }
  const rs = []; for (const t of uniq) { if (t.fn === 'spearman' && t.res?.rho != null) rs.push({ label: 'Spearman rho', r: t.res.rho }); if (t.fn === 'mannKendall' && t.res?.tau != null) rs.push({ label: 'Mann-Kendall tau', r: t.res.tau }); if (t.fn === 'pearson' && t.res?.r != null) rs.push({ label: 'Pearson r', r: t.res.r }); }
  if (rs.length) parts.push(rhoScale(rs.slice(0, 4)));
  if (!parts.length) return evidenceFallback(a);
  const d = document.createElement('div'); d.className = 'evidence'; d.append(...parts); const w = document.createElement('div'); w.className = 'evwrap'; w.append(d, glossary()); return w;
}
