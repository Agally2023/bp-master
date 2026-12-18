// MATLAB tab: interactive 3D surfaces and meshes (rotate, zoom, hover), each with objective, method with formulas, and results. A .m script reproduces each one in desktop MATLAB.
import { h, clear, download as saveFile, loader } from '../util.js?v=202612181253';
import { trendSection } from './regcard.js?v=202612181253';
import { candleCard, shapeCard } from '../candles.js?v=202612181253';
import { actionsSection } from './actions.js?v=202612181253';
import { ANALYSES, byId, run, equation, matlabScript, business, PERIODS } from '../matlab3d.js?v=202612181253';

let loading = null;
const loadPlotly = () => window.Plotly ? Promise.resolve() : (loading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/plotly-gl3d.min.js'; s.onload = ok; s.onerror = () => { loading = null; no(new Error('3D library could not be loaded')); }; document.head.append(s); }));
const COLORS = [[0, '#2b4ea2'], [0.25, '#1fa3a8'], [0.5, '#7fcf6a'], [0.75, '#f3d03e'], [1, '#d7432f']];
const mesh3 = (gx, gy, gz) => { const x = [], y = [], z = [], push = (a, b, c) => { x.push(a); y.push(b); z.push(c); };
  gy.forEach((yy, j) => { gx.forEach((xx, i) => push(xx, yy, gz[j][i])); push(null, null, null); }); gx.forEach((xx, i) => { gy.forEach((yy, j) => push(xx, yy, gz[j][i])); push(null, null, null); }); return { x, y, z }; };

function download(name, text) { saveFile(name, new Blob([text], { type: 'text/plain' })); }
function formulas(r) {
  const a = r.a;
  if (a.type === 'rsm') return h('div', {},
    h('p', {}, 'The data are fitted with a ', h('b', {}, 'quadratic response surface'), ' (MATLAB: ', h('code', {}, "fitlm(tbl, 'quadratic')"), '), found by least squares:'),
    h('pre', { class: 'formula' }, 'z = c0 + c1·x + c2·y + c3·x² + c4·y² + c5·x·y'),
    h('p', { class: 'muted' }, `Here x = ${a.xl}, y = ${a.yl}, z = ${a.zl}. The coefficients c0 to c5 are chosen to make the sum of squared errors SSE = Σ(z − ẑ)² as small as possible.`),
    h('p', {}, 'Fitted for these data:'), h('pre', { class: 'formula' }, equation(r.fit, a)),
    h('ul', { class: 'small' },
      h('li', {}, h('b', {}, 'R²'), ' = 1 − SSE / SST: the share of the variation the surface explains (0 = none, 1 = all). Adjusted R² corrects for the six terms.'),
      h('li', {}, h('b', {}, 'F test'), ' = (R² / 5) / ((1 − R²) / (n − 6)): asks whether the surface explains more than chance; p is the chance of seeing a fit this good from noise.'),
      h('li', {}, h('b', {}, 'Stationary point'), ': where ∂z/∂x = 0 and ∂z/∂y = 0. With D = 4·c3·c4 − c5², D > 0 and c3 < 0 is a peak, D > 0 and c3 > 0 is a valley, D < 0 is a saddle.')));
  if (a.type === 'anova') return h('div', {},
    h('p', {}, 'Each point of the mesh is the ', h('b', {}, 'mean survival'), ' of the transfers from one pond in one week (only cells with at least 3 transfers). The variation is then split with a ', h('b', {}, 'two-way additive model'), ':'),
    h('pre', { class: 'formula' }, 'z(pond, week) = μ + a(pond) + b(week) + error'),
    h('ul', { class: 'small' }, h('li', {}, h('b', {}, 'μ'), ' is the overall average, ', h('b', {}, 'a'), ' the pond effect and ', h('b', {}, 'b'), ' the week effect.'),
      h('li', {}, 'Share explained by a factor = 1 − SSE / SST, using that factor alone: R² = 1 − Σ(z − group mean)² / Σ(z − μ)².'), h('li', {}, 'Pond-weeks with too few transfers are filled with μ + a + b so the mesh is complete; dots mark the cells that were measured.')));
  return h('div', {}, h('p', {}, 'Each point of the mesh is a ', h('b', {}, 'sum'), ' of hapas washed in one week for one size:'), h('pre', { class: 'formula' }, 'z(size, week) = Σ washed'),
    h('ul', { class: 'small' }, h('li', {}, 'Total for a size = Σ over weeks; share = size total / grand total.'), h('li', {}, 'Amount paid = Σ (washed × rate per hapa).')));
}
async function plot(box, r, mode) {
  const a = r.a, P = window.Plotly; let gx, gy, gz, ytick, xtick, pts = null;
  if (a.type === 'rsm') { ({ gx, gy, gz } = r.g); pts = r.pts; }
  else { gx = r.weeks.map((_, i) => i); gz = r.gzFill || r.gz; pts = r.pts || null; gy = (a.type === 'anova' ? r.ponds : r.sizes).map((_, j) => j); ytick = { tickvals: gy, ticktext: a.type === 'anova' ? r.ponds : r.sizes }; xtick = { tickvals: gx.filter((_, i) => i % Math.ceil(gx.length / 10) === 0), ticktext: r.xlab.filter((_, i) => i % Math.ceil(gx.length / 10) === 0) }; }
  const tr = [];
  tr.push({ type: 'surface', x: gx, y: gy, z: gz, colorscale: COLORS, opacity: mode === 'mesh' ? 0.18 : 0.93, showscale: true, colorbar: { title: { text: a.unit || '', side: 'right' }, thickness: 10, len: 0.6 }, contours: { z: { show: mode !== 'mesh', usecolormap: true, project: { z: false } } }, hovertemplate: `${a.xl}: %{x}<br>${a.yl}: %{y}<br>${a.zl}: %{z:.2f}<extra></extra>`, connectgaps: false });
  if (mode === 'mesh') { const m = mesh3(gx, gy, gz); tr.push({ type: 'scatter3d', mode: 'lines', x: m.x, y: m.y, z: m.z, line: { color: '#145c2a', width: 2 }, hoverinfo: 'skip', showlegend: false }); }
  if (pts && mode !== 'plain') tr.push({ type: 'scatter3d', mode: 'markers', x: pts.x, y: pts.y, z: pts.z, marker: { size: 2.6, color: '#1b2430', opacity: 0.55 }, name: 'Records', hovertemplate: `${a.xl}: %{x}<br>${a.yl}: %{y}<br>${a.zl}: %{z:.2f}<extra>record</extra>`, showlegend: false });
  const ax = (t, extra = {}) => ({ title: { text: t, font: { size: 12 } }, backgroundcolor: 'rgba(240,247,242,.7)', gridcolor: '#c9d6cc', showbackground: true, ...extra });
  await P.react(box, tr, { margin: { l: 0, r: 0, t: 0, b: 24 }, paper_bgcolor: 'rgba(0,0,0,0)', font: { family: 'Lato, Arial, sans-serif', size: 11, color: '#1b2430' },
    scene: { xaxis: ax(a.xl, xtick || {}), yaxis: ax(a.yl, ytick || {}), zaxis: ax(a.zl), aspectmode: 'manual', aspectratio: { x: 1.3, y: 1.3, z: 0.95 }, camera: { eye: { x: 1.2, y: -1.3, z: 0.8 } } } },
    { displaylogo: false, responsive: true, toImageButtonOptions: { format: 'png', filename: 'bp-master-' + a.id, scale: 2 } });
}
const AS_KEY = 'bpm_matlab_assumptions';
const loadAs = () => { try { return JSON.parse(localStorage.getItem(AS_KEY) || '{}'); } catch { return {}; } };
const saveAs = a => { try { localStorage.setItem(AS_KEY, JSON.stringify(a)); } catch { } };
export async function render({ view }) {
  let cur = ANALYSES[0].id, mode = 'surface', res = null, per = (() => { try { return localStorage.getItem('bpm_matlab_period') || 'year'; } catch { return 'year'; } })(); const as = loadAs();
  const list = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }), body = h('div', {}), score = h('div', {});
  const pick = id => { cur = id; mode = 'surface'; draw(); };
  const money = (key, label, hint) => { const i = h('input', { type: 'number', min: 0, step: 'any', value: as[key] ?? '', placeholder: 'KES', 'aria-label': label, style: 'width:7em', oninput: () => { as[key] = i.value === '' ? '' : Number(i.value); saveAs(as); drawScore(); } }); return h('label', { class: 'row', title: hint }, h('span', { class: 'muted' }, label + ' '), i); };
  const drawScore = () => { if (!res || res.short) return; clear(score); score.append(h('div', { class: 'lens-grid' }, ...business(res, as, per).map(r => h('div', { class: 'lens' }, h('div', { class: 'lens-h' }, r.lens), h('div', { class: 'lens-t' }, r.text))))); };
  const draw = async () => {
    clear(list); ANALYSES.forEach(a => list.append(h('button', { class: 'btn ' + (a.id === cur ? '' : 'sec'), type: 'button', onclick: () => pick(a.id) }, a.short)));
    const a = byId(cur); clear(body); body.append(loader('Calculating'));
    try { res = await run(a); } catch (e) { clear(body); body.append(h('p', { class: 'muted' }, 'This analysis could not run: ' + e.message)); return; }
    clear(body);
    body.append(h('div', { class: 'card' }, h('h2', {}, a.title), h('p', {}, h('b', {}, 'Objective: '), a.objective)));
    if (res.short) { body.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, `Only ${res.n} usable records: this analysis needs more data (at least 12 records, or 30 for the pond and week mesh). Import the source file on the Data Entry tab and open this again.`))); return; }
    const box = h('div', { style: 'width:100%;height:600px' }), modes = h('div', { class: 'row', style: 'gap:6px' });
    const setModes = () => { clear(modes); [['surface', 'Surface'], ['mesh', 'Mesh'], ...(res.pts ? [['plain', 'Surface only']] : [])].forEach(([k, l]) => modes.append(h('button', { class: 'btn ' + (mode === k ? '' : 'sec'), type: 'button', onclick: () => { mode = k; setModes(); plot(box, res, mode).catch(() => { }); } }, l))); modes.append(h('span', { class: 'sp' }), h('button', { class: 'btn sec', type: 'button', onclick: () => download(`bp-master-${a.id}.m`, matlabScript(res)) }, 'Download MATLAB script (.m)')); };
    setModes(); drawScore();
    const pb = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }), setPer = () => { clear(pb); pb.append(h('span', { class: 'muted' }, 'Show the decision figures per: ')); Object.entries(PERIODS).forEach(([k, o]) => pb.append(h('button', { class: 'btn ' + (per === k ? '' : 'sec'), type: 'button', onclick: () => { per = k; try { localStorage.setItem('bpm_matlab_period', k); } catch { } setPer(); drawScore(); } }, o.t))); };
    setPer(); body.append(h('div', { class: 'card' }, h('h3', {}, 'What it means for the business'), pb, h('p', { class: 'muted small' }, 'Averages per record and the best point do not change; the projection, output and gains are scaled to the period you choose.'), score));
    body.append(h('div', { class: 'card' }, h('h3', {}, '3D plot'), h('p', { class: 'muted' }, 'Drag to rotate, scroll to zoom, hover for values. Dots are real records.'), modes, box));
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Statistics'), h('ul', {}, ...res.results.map(t => h('li', {}, t)))));
    body.append(h('details', { class: 'card' }, h('summary', {}, 'Method and formulas'), formulas(res)));
    try { await loadPlotly(); await plot(box, res, mode); } catch (e) { clear(box); box.append(h('p', { class: 'muted' }, e.message + '. 3D needs WebGL; the scorecard and statistics are still valid.')); }
  };
  const jump = id => h('button', { class: 'btn sec', type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) });
  const sec = (id, el) => { el.id = id; el.style.scrollMarginTop = '70px'; return el; };
  view.append(h('div', { class: 'card' }, h('h2', {}, 'AQUALAB'), h('p', { class: 'muted' }, 'Three steps: what to do now, where production is heading, and the detailed analysis behind the decisions.'),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, Object.assign(jump('al-act'), { textContent: '1. What to do now' }), Object.assign(jump('al-trend'), { textContent: '2. Where we are heading' }), Object.assign(jump('al-detail'), { textContent: '3. Detailed analysis' })),
    h('p', { class: 'muted small' }, 'Solid line: what happened. Dashed line: the projection. Dotted lines: the range the result is most likely to fall in. Reliability tells you how far to trust a projection: Good, Moderate or Low.')));
  view.append(sec('al-act', actionsSection()));
  view.append(sec('al-trend', trendSection()));
  view.append(h('div', { id: 'al-candles', style: 'scroll-margin-top:70px' }, candleCard(['do', 'temp', 'hatch', 'surv3', 'survT'], 'Water quality and production by week: candlestick view')));
  view.append(h('div', { id: 'al-shape', style: 'scroll-margin-top:70px' }, shapeCard(['do', 'temp', 'hatch', 'surv3', 'survT'])));
  view.append(sec('al-detail', h('div', { class: 'card' }, h('h2', {}, '3. Detailed analysis'),
    h('p', { class: 'muted' }, 'This section is for analysts and managers who want the detail. Each analysis shows the input, output, profitability, production, the decision, management and the projection, then the 3D surface and the statistics behind it. Enter your prices once and every KES figure updates.'),
    h('div', { class: 'row', style: 'gap:16px;flex-wrap:wrap' }, money('v', 'Value of one surviving fry (KES)', 'Selling or transfer value of one fry that survives'), money('c', 'Cost of one stocked fry (KES)', 'Cost of one fry put into a hapa or pond')), h('div', { class: 'mt' }, list))), body);
  draw();
}
