import { download } from './util.js?v=202612311200';
import { S } from './state.js?v=202612311200';
import { periodWord } from './period.js?v=202612311200';
// Dependency-free SVG charts in the Victory Farms palette.
// Bars never use red (red is reserved for targets / non-compliance markers): their own palette, in order
export const BARPAL = ['#0E812E', '#CB8306', '#00BDF0', '#3B6FD4', '#9B59D0', '#14A3A3'];
export const PAL = ['#0E812E', '#CB8306', '#D7263D', '#00BDF0', '#3B6FD4', '#9B59D0'];
const NS = 'http://www.w3.org/2000/svg';
const el = (t, a = {}, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
const fmtDef = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$/, '');

// One look for every graph: a single red / gold / purple (older call sites passed slightly different hex values), both axis titles on every graph,
// and value labels only while they stay readable (more than 16 labels (points x lines) would overprint each other).
const SAME = { '#C0392B': '#D7263D', '#c0392b': '#D7263D', '#FFC000': '#CB8306', '#ffc000': '#CB8306', '#7030A0': '#9B59D0', '#7030a0': '#9B59D0' };
const hue = c => SAME[c] || c;
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// x labels written for people: 12-22 / 2026-12-22 become "22 Dec", 2026-12 becomes "Dec 26"
const pretty = l => { const s = String(l); let m; if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return +m[3] + ' ' + MON3[+m[2] - 1]; if ((m = /^(\d{2})-(\d{2})$/.exec(s))) return +m[2] + ' ' + MON3[+m[1] - 1]; if ((m = /^(\d{4})-(\d{2})$/.exec(s))) return MON3[+m[2] - 1] + ' ' + m[1].slice(2); return l; };
// Day labels: the month is written once, not at every tick. One month: ticks are day numbers and the axis title names the month ("Day of Dec").
// Several months: day numbers, with the month name only on the first tick and where a new month starts.
function dayAxis(n) {
  const ds = n.labels.map(l => { const s = String(l); let m; if ((m = /^\d{4}-(\d{2})-(\d{2})$/.exec(s)) || (m = /^(\d{2})-(\d{2})$/.exec(s))) return [+m[1], +m[2]]; if ((m = /^(\d{1,2}) ([A-Z][a-z]{2})$/.exec(s)) && MON3.includes(m[2])) return [MON3.indexOf(m[2]) + 1, +m[1]]; return null; });
  if (!ds.length || ds.some(d => !d)) return null;
  const months = [...new Set(ds.map(d => d[0]))];
  if (months.length === 1) { n.xTitle = 'Day of ' + MON3[months[0] - 1]; return ds.map(d => String(d[1])); }
  return ds.map((d, i) => i === 0 || d[0] !== ds[i - 1][0] ? d[1] + ' ' + MON3[d[0] - 1] : String(d[1]));
}
const RECENT = 6;   // a graph with weeks on the x axis shows the latest 6 weeks only (the projection after them stays)
function recentWeeks(n) {
  const L = n.labels.length, tail = n.keepTail || 0;
  if (S.period !== 'week' || n.allWeeks || L - tail <= RECENT) return n;
  const weekly = /week/i.test(n.xTitle || '') || /by week|weekly|per week/i.test(n.title || '');
  if (!weekly || !n.labels.slice(0, L - tail).every(l => /^(W|Wk |Week )?\d{1,2}$/.test(String(l).trim()))) return n;
  const from = L - tail - RECENT, cut = a => Array.isArray(a) && a.length === L ? a.slice(from) : a, r = { ...n, labels: n.labels.slice(from), labelStep: undefined };
  r.series = n.series.map(s => ({ ...s, values: cut(s.values) })); if (n.line) r.line = { ...n.line, values: cut(n.line.values) };
  for (const k of Object.keys(n)) if (!['labels', 'series', 'line'].includes(k) && Array.isArray(n[k]) && n[k].length === L) r[k] = n[k].slice(from);
  return r;
}
// Yearly / quarterly reports list the numbers behind every chart: while `grab.on` is set, each chart drawn is remembered here
export const grab = { on: false, list: [] };
function norm(o) {
  let n = { ...o, series: o.series.map(s => ({ ...s, color: s.color ? hue(s.color) : s.color })) };
  if (Array.isArray(n.labels)) n.labels = n.labels.map(l => typeof l === 'string' ? l.replace(/^(?:Wk|W)\s?(\d{1,2})$/i, '$1') : l);   // week numbers only on the x axis, no "W" or "Wk" prefix
  if (!n.noRecent && Array.isArray(n.labels)) { n = recentWeeks(n); n.labels = dayAxis(n) || n.labels.map(pretty); }
  if (n.line) n.line = { ...n.line, color: n.line.color ? hue(n.line.color) : n.line.color };
  if (!n.yTitle && n.series.length === 1 && n.series[0].name) n.yTitle = n.series[0].name;
  if (n.valueLabels && !n.stacked && n.valueLabels !== 'always' && n.labels.length * n.series.length > 16) n.valueLabels = false;
  return n;
}
function frame(o) {
  const W = o.w || 520, H = (o.h || 250) + (o.xTitle ? 18 : 0), m = { t: 14, r: 14, b: (o.labels.length > 9 ? 44 : 30) + (o.xTitle ? 18 : 0), l: o.yTitle ? 60 : 44 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': o.title || 'chart' });
  const vals = o.series.flatMap(s => s.values).filter(v => v != null && !Number.isNaN(v));
  if (o.target != null) vals.push(o.target);
  if (o.line) vals.push(...o.line.values.filter(v => v != null));
  let lo = o.min ?? Math.min(0, ...vals), hi = o.max ?? Math.max(...vals, 0.0001);
  if (o.stacked) hi = o.max ?? Math.max(...o.labels.map((_, i) => o.series.reduce((s, x) => s + (x.values[i] || 0), 0)), 0.0001);
  // Even scale: 4 to 6 equal intervals of a tidy step (1, 2, 2.5, 5 x 10^n); whole-number steps for count data. The top is rounded up to the next tidy tick, never left uneven.
  let nT = 4;
  if (hi > lo) {
    const intData = vals.length && vals.every(Number.isInteger) && Math.max(...vals) >= 4, cands = intData ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]; let best = null;
    for (const n of (o.max != null && !o.stacked ? [4, 5, 6] : [4, 5, 6])) {
      const raw = (hi - lo) / n, pw = Math.pow(10, Math.floor(Math.log10(raw))); let nz = cands.map(k => k * pw).find(v => v >= raw * 0.9999) ?? 10 * pw; if (intData && nz < 1) nz = 1;
      const top = lo + n * nz; if (!best || top < best.top - 1e-9) best = { n, nz, top };
    }
    hi = best.top; nT = best.n;
  }
  if (lo === hi) hi = lo + 1;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, y = v => m.t + ih - (v - lo) / (hi - lo) * ih;
  const f = o.fmt || fmtDef;
  for (let i = 0; i <= nT; i++) {
    const v = lo + (hi - lo) * i / nT;
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'gl' }), el('text', { x: m.l - 6, y: y(v) + 3, 'text-anchor': 'end', fill: '#555' }, f(v)));
  }
  const step = o.labelStep || Math.ceil(o.labels.length / (o.maxLabels || 14));
  // axis titles (every chart carries both)
  if (o.xTitle) svg.append(el('text', { x: m.l + iw / 2, y: H - 6, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, o.xTitle === 'Week' ? periodWord[S.period] || o.xTitle : o.xTitle));
  if (o.yTitle) svg.append(el('text', { transform: `translate(13,${m.t + ih / 2}) rotate(-90)`, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, o.yTitle));
  return { svg, W, H, m, iw, ih, y, f, lo, hi, step };
}
function finish(c, o) {
  const { svg, m, y } = c;
  if (o.target != null) svg.append(el('line', { x1: m.l, x2: c.W - m.r, y1: y(o.target), y2: y(o.target), stroke: '#D7263D', 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }), el('text', { x: c.W - m.r, y: y(o.target) - 4, 'text-anchor': 'end', fill: '#D7263D' }, o.targetLabel || 'Target'));
  const wrap = document.createElement('div'); wrap.className = 'chartbox';
  const head = document.createElement('div'); head.className = 'chart-head';          // title (if any) and the PNG button sit above the graph, outside the plot area
  if (o.title) { const t = document.createElement('div'); t.className = 'chart-title'; t.textContent = o.title; head.append(t); }
  const dl = document.createElement('button'); dl.type = 'button'; dl.className = 'chart-dl'; dl.title = 'Download this graph as a PNG'; dl.textContent = 'PNG';
  dl.onclick = () => downloadPng(c, o); head.append(dl); wrap.append(head, svg);
  if (o.series.length > 1 || o.legend) { const lg = document.createElement('div'); lg.className = 'legend'; o.series.forEach((s, i) => { const sp = document.createElement('span'); const sw = document.createElement('i'); sw.style.background = s.color || PAL[i % PAL.length]; sp.append(sw, s.name); lg.append(sp); }); wrap.append(lg); }
  return wrap;
}
export function lineChart(o0) {
  const o = norm(o0); if (grab.on) grab.list.push(o);
  const c = frame(o), { svg, m, iw, y, f } = c, n = o.labels.length, x = i => m.l + (n === 1 ? iw / 2 : i * iw / (n - 1));
  if (o.dashSkipped) o.labels.forEach((l, i) => { if ((n - 1 - i) % c.step !== 0) svg.append(el('line', { x1: x(i), x2: x(i), y1: m.t, y2: c.H - m.b, stroke: '#999', 'stroke-width': 0.8, 'stroke-dasharray': '3 3', opacity: 0.6 })); });
  o.labels.forEach((l, i) => { if ((n - 1 - i) % c.step === 0) svg.append(el('text', { x: x(i), y: c.H - m.b + 15, 'text-anchor': 'middle', fill: '#444', ...(o.xFont ? { 'font-size': o.xFont } : {}) }, l)); });
  o.series.forEach((s, k) => {
    const col = o.series.length === 1 ? PAL[0] : (s.color || PAL[k % PAL.length]); let d = '', pen = false;   // a single line is always Victory Farms green
    s.values.forEach((v, i) => { if (v == null || Number.isNaN(v)) { if (!o.joinGaps) pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    if (o.area && d) {                       // light shaded area under the line (the PPT biosecurity look); weeks without data are joined, not broken
      const pts = s.values.map((v, i) => v == null || Number.isNaN(v) ? null : [x(i), y(v)]).filter(Boolean);
      if (pts.length > 1) svg.append(el('path', { d: `M${pts[0][0].toFixed(1)},${y(c.lo).toFixed(1)}` + pts.map(q => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('') + `L${pts.at(-1)[0].toFixed(1)},${y(c.lo).toFixed(1)}Z`, fill: col, 'fill-opacity': 0.16, stroke: 'none' }));
    }
    svg.append(el('path', { d, fill: 'none', stroke: col, 'stroke-width': 2.4, 'stroke-linejoin': 'round', ...(s.dash ? { 'stroke-dasharray': s.dash } : {}) }));
    s.values.forEach((v, i) => { if (v == null || Number.isNaN(v)) return; if (s.noDots) return; const p = el('circle', { cx: x(i), cy: y(v), r: 3.4, fill: col }); p.append(el('title', {}, `${s.name} · ${o.labels[i]}: ${f(v)}`)); svg.append(p); });
    if (o.valueLabels) s.values.forEach((v, i) => { if (v != null && !Number.isNaN(v)) svg.append(el('text', { x: x(i), y: y(v) - 7, 'text-anchor': 'middle', fill: col, 'font-weight': 700 }, f(v))); });
  });
  return finish(c, o);
}
export function barChart(o0) {
  const o = norm(o0); if (grab.on) grab.list.push(o);
  const c = frame(o), { svg, m, iw, y, f } = c, n = o.labels.length, gw = iw / n, k = o.stacked ? 1 : o.series.length, bw = Math.min(34, gw * 0.76 / k);
  o.labels.forEach((l, i) => {
    const cx = m.l + gw * (i + 0.5);
    if (o.dashSkipped && (o.labels.length - 1 - i) % c.step !== 0) svg.append(el('line', { x1: cx, x2: cx, y1: m.t, y2: c.H - m.b, stroke: '#999', 'stroke-width': 0.8, 'stroke-dasharray': '3 3', opacity: 0.6 }));
    if ((o.labels.length - 1 - i) % c.step === 0) svg.append(el('text', { x: cx, y: c.H - m.b + 15, 'text-anchor': 'middle', fill: '#444', ...(o.xFont ? { 'font-size': o.xFont } : {}) }, String(l).slice(0, o.labelLen || 10)));
    let acc = 0;
    o.series.forEach((s, j) => {
      const v = s.values[i]; if (v == null || Number.isNaN(v)) return; const col = s.color || BARPAL[j % BARPAL.length];
      const x0 = o.stacked ? cx - bw / 2 : cx - bw * k / 2 + bw * j, y1 = y(o.stacked ? acc + v : v), y0 = y(o.stacked ? acc : 0);
      const r = el('rect', { x: x0, y: Math.min(y1, y0), width: bw, height: Math.abs(y0 - y1), fill: col, rx: 2 }); r.append(el('title', {}, `${s.name} · ${l}: ${f(v)}`)); svg.append(r);
      if (o.valueLabels && !o.stacked) svg.append(el('text', { x: x0 + bw / 2, y: y1 - 4, 'text-anchor': 'middle', fill: '#333' }, f(v)));
      if (o.stacked) acc += v;
    });
  });
  if (o.line) {   // reference line over the bars (e.g. expected days per stage)
    let d = ''; o.line.values.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + (m.l + gw * (i + 0.5)).toFixed(1) + ' ' + y(v).toFixed(1); });
    svg.append(el('path', { d, fill: 'none', stroke: o.line.color || '#FFC000', 'stroke-width': 2.5 }));
    o.line.values.forEach((v, i) => { if (v != null) svg.append(el('circle', { cx: m.l + gw * (i + 0.5), cy: y(v), r: 3, fill: o.line.color || '#FFC000' })); });
    return finish(c, { ...o, legend: true, series: [...o.series, { name: o.line.name, color: o.line.color || '#FFC000' }] });
  }
  return finish(c, o);
}

// PNG download of any graph: the SVG is cloned with its styles inlined, then drawn on a white canvas with the title and legend, at 2x resolution.
function chartTitle(c, o) {   // graphs without their own title take the heading of the card / report slide they sit in (plus the axis title when the card holds several graphs)
  if (o.title) return o.title;
  const box = c.svg.closest('.card, .slide'), hd = box && box.querySelector('h2, h3'), base = hd ? hd.textContent.trim() : '';
  const many = box ? box.querySelectorAll('svg.chart').length > 1 : false;
  return [base, many && o.yTitle ? o.yTitle : ''].filter(Boolean).join(': ') || o.yTitle || 'Graph';
}
function downloadPng(c, o0) {
  const o = { ...o0, title: chartTitle(c, o0) };
  const W = c.W, H = c.H, sc = 2, tH = o.title ? 26 : 0, items = (o.series.length > 1 || o.legend) ? o.series : [];
  const clone = c.svg.cloneNode(true); clone.setAttribute('xmlns', NS); clone.setAttribute('width', W); clone.setAttribute('height', H);
  clone.querySelectorAll('text').forEach(t => { t.setAttribute('font-family', 'Arial, Helvetica, sans-serif'); if (!t.getAttribute('font-size')) t.setAttribute('font-size', '11'); if (!t.getAttribute('fill')) t.setAttribute('fill', '#444'); });
  clone.querySelectorAll('.ax').forEach(e => e.setAttribute('stroke', '#cfd8cf')); clone.querySelectorAll('.gl').forEach(e => e.setAttribute('stroke', '#e8eee8'));
  const bg = el('rect', { x: 0, y: 0, width: W, height: H, fill: '#ffffff' }); clone.insertBefore(bg, clone.firstChild);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' })), img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d'), lgH = items.length ? 26 : 0; cv.width = W * sc; cv.height = (H + tH + lgH) * sc;
    ctx.scale(sc, sc); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H + tH + lgH);
    if (o.title) { ctx.fillStyle = '#0B5A22'; ctx.font = 'bold 15px Arial, sans-serif'; ctx.fillText(o.title, 10, 19); }
    ctx.drawImage(img, 0, tH, W, H); URL.revokeObjectURL(url);
    let x = 12; ctx.font = '12px Arial, sans-serif'; items.forEach((it, i) => { ctx.fillStyle = it.color || PAL[i % PAL.length]; ctx.fillRect(x, tH + H + 8, 12, 12); ctx.fillStyle = '#333'; ctx.fillText(it.name, x + 17, tH + H + 18); x += 17 + ctx.measureText(it.name).width + 16; });
    cv.toBlob(b => { const nm = (o.title || o.yTitle || 'graph').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60); download(`${nm || 'graph'}.png`, b); }, 'image/png');
  };
  img.onerror = () => { URL.revokeObjectURL(url); alert('Could not create the PNG for this graph.'); }; img.src = url;
}

// Candlestick chart. candles: [{ o, c, h, l, n }] (first reading, last reading, highest, lowest, number of readings); a gap is null.
// Body green when the period ended higher than it started, gold when lower (red stays reserved for targets); a candle whose lowest reading is under `target`
// (when lowIsBad) gets a red outline. A single reading is drawn as a short flat tick.
export function candleChart(o0) {
  const cs = o0.candles, hs = cs.map(c => c && c.h), ls = cs.map(c => c && c.l), n = cs.length;
  const all = [...hs, ...ls, ...(o0.target != null ? [o0.target] : [])].filter(v => v != null), L = Math.min(...all), H = Math.max(...all), pad = (H - L) * 0.12 || 1;   // a candle chart is about the spread, so the scale does not start at zero
  const o = norm({ ...o0, noRecent: true, min: o0.min ?? Math.max(0, Math.floor((L - pad) / ((H - L) > 40 ? 10 : (H - L) > 15 ? 5 : (H - L) > 6 ? 2 : 1)) * ((H - L) > 40 ? 10 : (H - L) > 15 ? 5 : (H - L) > 6 ? 2 : 1)), series: [{ name: o0.name || 'value', values: [...hs, ...ls] }], labels: o0.labels }), c = frame(o), { svg, m, iw, y, f } = c, x = i => m.l + (i + 0.5) * iw / n, bw = Math.max(4, Math.min(22, iw / n * 0.55));
  o.labels.forEach((l, i) => { if ((n - 1 - i) % c.step === 0) svg.append(el('text', { x: x(i), y: c.H - m.b + 15, 'text-anchor': 'middle', fill: '#444' }, l)); });
  cs.forEach((k, i) => {
    if (!k) return; const up = k.c >= k.o, col = up ? '#0E812E' : '#CB8306', low = o.lowIsBad && o.target != null && k.l < o.target, g = el('g', {});
    g.append(el('line', { x1: x(i), x2: x(i), y1: y(k.h), y2: y(k.l), stroke: col, 'stroke-width': 1.6 }),
      el('rect', { x: x(i) - bw / 2, y: Math.min(y(k.o), y(k.c)), width: bw, height: Math.max(2, Math.abs(y(k.o) - y(k.c))), fill: col, 'fill-opacity': up ? 0.85 : 0.9, stroke: low ? '#D7263D' : col, 'stroke-width': low ? 2 : 1 }),
      el('title', {}, `${o.labels[i]}: first ${f(k.o)}, last ${f(k.c)}, highest ${f(k.h)}, lowest ${f(k.l)} (${k.n} reading${k.n === 1 ? '' : 's'})`)); svg.append(g);
  });
  const wrap = finish(c, o), lg = document.createElement('div'); lg.className = 'legend';
  [['#0E812E', 'Ended higher than it started'], ['#CB8306', 'Ended lower']].forEach(([col, t]) => { const sp = document.createElement('span'), sw = document.createElement('i'); sw.style.background = col; sp.append(sw, ' ' + t); lg.append(sp); });
  if (o.lowIsBad && o.target != null) { const sp = document.createElement('span'); sp.textContent = 'Red outline: lowest reading below target'; lg.append(sp); }
  wrap.append(lg); return wrap;
}

// Violin chart: the shape of the readings in each group. groups: [{ vals: [...] }]. A smoothed density (Gaussian kernel) is mirrored around the group's centre line, scaled so the
// widest point of every violin is the same width (the chart compares shapes; the reading count is printed under each label). Median dot and a bar for the middle half of the readings.
// A group with fewer than `minN` readings is not drawn, because its shape would be invented.
const quant = (a, q) => { const p = (a.length - 1) * q, i = Math.floor(p); return a[i] + (a[Math.min(a.length - 1, i + 1)] - a[i]) * (p - i); };
export function violinChart(o0) {
  const gs = o0.groups.map(g => ({ ...g, vals: [...g.vals].filter(v => Number.isFinite(v)).sort((a, b) => a - b) })), n = gs.length, minN = o0.minN || 8;
  const all = [...gs.flatMap(g => g.vals), ...(o0.target != null ? [o0.target] : [])], L = Math.min(...all), H = Math.max(...all), pad = (H - L) * 0.1 || 1, st = (H - L) > 40 ? 10 : (H - L) > 15 ? 5 : (H - L) > 6 ? 2 : 1;
  const o = norm({ ...o0, noRecent: true, min: o0.min ?? Math.max(0, Math.floor((L - pad) / st) * st), series: [{ name: o0.name || 'value', values: [L, H] }], labels: o0.labels }), c = frame(o), { svg, m, iw, y, f } = c, x = i => m.l + (i + 0.5) * iw / n, hw = Math.min(iw / n * 0.44, 38);
  o.labels.forEach((l, i) => { if ((n - 1 - i) % c.step === 0) { svg.append(el('text', { x: x(i), y: c.H - m.b + 15, 'text-anchor': 'middle', fill: '#444' }, l)); svg.append(el('text', { x: x(i), y: c.H - m.b + 27, 'text-anchor': 'middle', fill: '#777', 'font-size': 9 }, 'n = ' + gs[i].vals.length)); } });
  gs.forEach((g, i) => {
    const v = g.vals; if (v.length < minN) { svg.append(el('text', { x: x(i), y: y((c.lo + c.hi) / 2), 'text-anchor': 'middle', fill: '#888', 'font-size': 10 }, 'too few')); return; }
    const sd = Math.sqrt(v.reduce((s, q) => s + (q - v.reduce((a, b) => a + b, 0) / v.length) ** 2, 0) / (v.length - 1)), iqr = quant(v, 0.75) - quant(v, 0.25), bw = Math.max(0.9 * Math.min(sd, iqr / 1.34 || sd) * Math.pow(v.length, -0.2), (H - L) / 60 || 0.1);
    // the shape runs from the lowest to the highest reading and narrows smoothly to a point at both ends (like a real violin), so it never reaches past the data (no values over 100%)
    const a = v[0], b = v.at(-1), K = 56, ys = Array.from({ length: K }, (_, k) => a + (b - a) * k / (K - 1)), span = Math.min(b - a, 3 * bw) || 1;
    const d = ys.map(t => { const e = Math.min(t - a, b - t) / span, sm = e >= 1 ? 1 : e * e * (3 - 2 * e); return sm * v.reduce((s, q) => s + Math.exp(-0.5 * ((t - q) / bw) ** 2), 0); }), mx = Math.max(...d) || 1;
    const right = ys.map((t, k) => `${k ? 'L' : 'M'}${(x(i) + d[k] / mx * hw).toFixed(1)},${y(t).toFixed(1)}`).join(''), left = ys.map((t, k) => `L${(x(i) - d[ys.length - 1 - k] / mx * hw).toFixed(1)},${y(ys[ys.length - 1 - k]).toFixed(1)}`).join('');
    const q1 = quant(v, 0.25), md = quant(v, 0.5), q3 = quant(v, 0.75), low = o.lowIsBad && o.target != null && v[0] < o.target, col = PAL[(o.colorBy ? i : 0) % PAL.length];
    const grp = el('g', {}); grp.append(el('path', { d: right + left + 'Z', fill: col, 'fill-opacity': 0.3, stroke: low ? '#D7263D' : col, 'stroke-width': low ? 1.8 : 1.2 }),
      el('line', { x1: x(i), x2: x(i), y1: y(q3), y2: y(q1), stroke: '#222', 'stroke-width': 4, 'stroke-linecap': 'round' }), el('circle', { cx: x(i), cy: y(md), r: 3, fill: '#fff' }),
      el('title', {}, `${o.labels[i]}: ${v.length} readings. Lowest ${f(v[0])}, middle half ${f(q1)} to ${f(q3)}, median ${f(md)}, highest ${f(v.at(-1))}`)); svg.append(grp);
  });
  const wrap = finish(c, o), lg = document.createElement('div'); lg.className = 'legend';
  const sp = document.createElement('span'); sp.textContent = 'Width = how many readings sit at that value. White dot = median, black bar = middle half of the readings.'; lg.append(sp);
  if (o.lowIsBad && o.target != null) { const s2 = document.createElement('span'); s2.textContent = 'Red outline: some readings below target'; lg.append(s2); }
  wrap.append(lg); return wrap;
}

// Pond depth: % of ponds in each depth class (bars coloured by band) with the normal curve centred on the standard depth, and the Green / Blue / Red zones shaded behind.
const ncdf = (x, mu, sd) => { const z = (x - mu) / (sd * Math.SQRT2), t = 1 / (1 + 0.3275911 * Math.abs(z)), pl = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))), e = 1 - pl * Math.exp(-z * z); return 0.5 * (1 + (z >= 0 ? e : -e)); };
export function depthChart(a) {
  const BAND = { Green: '#0E812E', Blue: '#2F7FD1', Red: '#D7263D' }, ZONE = { Green: 'rgba(14,129,46,.10)', Blue: 'rgba(47,127,209,.12)', Red: 'rgba(215,38,61,.10)' };
  const cls = a.cls, top = Math.max(...cls.map(c => c.pct), ...cls.map(c => c.exp), 0.05);
  const o = { labels: cls.map(c => c.label), series: [{ name: 'Ponds (%)', values: [...cls.map(c => c.pct * 100)] }], min: 0, max: Math.ceil(top * 10 + 1.5) * 10, fmt: v => Math.round(v) + '%', yTitle: '% of ponds', xTitle: 'Water depth (m)', noRecent: true, w: 560, h: 270 };
  if (grab.on) grab.list.push({ ...o, series: [{ name: 'Ponds (%)', values: cls.map(c => c.pct * 100) }, { name: 'Normal curve (%)', values: cls.map(c => c.exp * 100) }] });
  const c = frame({ ...o, labels: ['1', '2', '3'] }), { svg, m, iw, ih, y } = c, x0 = 0.95, x1 = 1.65, X = d => m.l + (d - x0) / (x1 - x0) * iw, bw = (X(1.1) - X(1.0)) * 0.78;
  const zone = (lo, hi, b) => { const r = el('rect', { x: X(lo), y: m.t, width: X(hi) - X(lo), height: ih, fill: ZONE[b] }); svg.insertBefore(r, svg.firstChild); svg.append(el('text', { x: (X(lo) + X(hi)) / 2, y: m.t + 12, 'text-anchor': 'middle', fill: BAND[b], 'font-weight': 700, 'font-size': 11 }, b === 'Green' ? 'GREEN: standard' : b === 'Blue' ? 'BLUE: low urgency' : 'RED: top up now')); };
  zone(x0, 1.25, 'Red'); zone(1.25, 1.35, 'Blue'); zone(1.35, x1, 'Green');
  cls.forEach(k => { const cx = X(k.c), v = k.pct * 100; svg.append(el('text', { x: cx, y: c.H - m.b + 15, 'text-anchor': 'middle', fill: '#444' }, k.label.replace(' or less', '−').replace(' or more', '+')));
    if (!v) return; const r = el('rect', { x: cx - bw / 2, y: y(v), width: bw, height: y(0) - y(v), fill: BAND[k.band], rx: 3, opacity: 0.92 }); r.append(el('title', {}, `${k.label} m: ${k.n} pond(s), ${v.toFixed(0)}%`)); svg.append(r);
    svg.append(el('text', { x: cx, y: y(v) - 5, 'text-anchor': 'middle', fill: '#222', 'font-weight': 700 }, `${v.toFixed(0)}% (${k.n})`)); });
  let d = ''; for (let i = 0; i <= 120; i++) { const t = x0 + (x1 - x0) * i / 120, v = (ncdf(t + 0.05, a.std, a.sd) - ncdf(t - 0.05, a.std, a.sd)) * 100;; d += `${i ? 'L' : 'M'}${X(t).toFixed(1)},${y(Math.min(v, c.hi)).toFixed(1)}`; }
  svg.append(el('path', { d, fill: 'none', stroke: '#222', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
  svg.append(el('line', { x1: X(a.std), x2: X(a.std), y1: m.t + 16, y2: y(0), stroke: '#222', 'stroke-dasharray': '4 4', 'stroke-width': 1.2 }), el('text', { x: X(a.std) + 4, y: m.t + 28, fill: '#222', 'font-size': 10 }, `standard ${a.std} m`));
  if (a.mean != null) svg.append(el('line', { x1: X(a.mean), x2: X(a.mean), y1: y(0), y2: y(0) - 14, stroke: '#CB8306', 'stroke-width': 3 }), el('text', { x: X(a.mean), y: y(0) - 17, 'text-anchor': 'middle', fill: '#CB8306', 'font-size': 10, 'font-weight': 700 }, `mean ${a.mean.toFixed(2)} m`));
  const wrap = document.createElement('div'); wrap.className = 'chartbox'; const lg = document.createElement('div'); lg.className = 'legend';
  for (const [t, col] of [['Green band: 1.4 m or more', BAND.Green], ['Blue band: 1.3 m', BAND.Blue], ['Red band: below 1.3 m', BAND.Red], ['Normal curve about 1.4 m', '#222']]) { const sp = document.createElement('span'), sw = document.createElement('i'); sw.style.background = col; sp.append(sw, t); lg.append(sp); }
  wrap.append(svg, lg); return wrap;
}
