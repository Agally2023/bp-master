// Regression predictor UI: used by the Statistics tab (full card with drivers, model table and what-if) and the AQUALAB tab (2D trend and projection charts).
import { h, clear, loader } from '../util.js?v=202612301045';
import { lineChart } from '../charts.js?v=202612301045';
import { load, project, OUTCOMES, SERIES, METHOD, fmtOf } from '../regress.js?v=202612301045';

const fp = p => p == null ? 'n/a' : p < 0.001 ? '<0.001' : p.toFixed(3);
export function projChart(p, title) {
  const f = fmtOf(p.meta), n = p.actual.length - p.H, pad = (a, lead) => [...Array(lead).fill(null), ...a];
  const join = a => [...Array(n - 1).fill(null), p.actual[n - 1], ...a];
  const series = [{ name: 'Actual', values: p.actual, color: '#0E812E' }, { name: p.method === 'drivers' ? 'Model estimate' : p.method === 'trend' ? 'Trend line' : 'Average', values: [...p.fitted.slice(0, n), ...Array(p.H).fill(null)], color: '#7A8794', noDots: true },
    { name: 'Projection', values: join(p.fc), color: '#3B6FD4', dash: '7 5', noDots: true }, { name: 'Likely high', values: join(p.hi), color: '#9DB7EA', dash: '3 4', noDots: true }, { name: 'Likely low', values: join(p.lo), color: '#9DB7EA', dash: '3 4', noDots: true }];
  if (p.target != null) series.push({ name: 'Target', values: Array(p.actual.length).fill(p.target), color: '#CB8306', noDots: true });
  return lineChart({ labels: p.labels, title: title || p.meta.label + ': trend and projection', yTitle: p.meta.label, xTitle: 'Week', keepTail: p.labels.length - p.n, series, fmt: p.meta.pct ? v => (v * 100).toFixed(0) + '%' : fmtOf(p.meta) });
}
// one plain sentence on what the projection says
export function sentence(p) {
  if (p.short) return `Only ${p.n} weeks of data are available, and at least 10 are needed.`;
  const f = fmtOf(p.meta), a = p.fc[0], z = p.fc.at(-1), last = p.actual[p.actual.length - p.H - 1];
  let s = `Expected ${p.labels[p.actual.length - p.H]}: ${f(a)}. Expected ${p.labels.at(-1)}: ${f(z)}, most likely between ${f(p.lo.at(-1))} and ${f(p.hi.at(-1))}. Latest actual: ${f(last)}.`;
  if (p.target != null) s += z >= p.target ? ' The projection is at or above the target.' : ` The projection is below the target of ${f(p.target)}.`;
  return s;
}
// plain-language reliability for people who do not use statistics
export function reliability(p) {
  const r2 = p.model?.r2 ?? 0;
  if (p.method === 'drivers') return r2 >= 0.5 ? 'Good' : 'Moderate';
  return p.method === 'trend' ? 'Moderate' : 'Low';
}
export function plainNote(p) {
  const f = fmtOf(p.meta), r = reliability(p), err = p.model?.sigma != null ? ` Typically the actual result is within ±${p.meta.pct ? (p.model.sigma * 100).toFixed(1) + ' points' : f(p.model.sigma)} of the estimate.` : '';
  if (p.method === 'drivers') return `Reliability: ${r}. Worked out from ${p.model.drivers.map(d => d.label.replace(/^./, c => c.toLowerCase())).join(', ')}. The model explains about ${Math.round(p.model.r2 * 100)}% of the weekly ups and downs.${err}`;
  if (p.method === 'trend') return `Reliability: ${r}. No audit measure explained this result well, so the line follows the recent trend.${err}`;
  return `Reliability: ${r}. There is no clear pattern, so the projection stays flat at the average. Do not plan around it.${err}`;
}
const methodNote = p => p.method === 'drivers' ? `Predicted from ${p.ds.map(d => d.id && SERIES[d.id].label.toLowerCase()).join(', ')} (leave-one-out error ${fmtOf(p.meta)(p.cmp.drivers)} against ${fmtOf(p.meta)(Math.min(p.cmp.trend ?? 1e99, p.cmp.mean))} for the next best method).`
  : p.method === 'trend' ? 'No audit driver improved on a simple time trend, so the projection follows the regression trend line.' : 'No driver or trend beat the plain average in cross-validation, so the projection is flat. Treat it as "no reliable pattern", not as a promise.';

// ---- AQUALAB: 2D graphs, history up to projection
export function trendSection() {
  const box = h('div', {}), sel = h('select', { style: 'width:auto', 'aria-label': 'Weeks to project' }, ...[4, 8, 12].map(v => h('option', { value: v, selected: v === 8 }, v + ' weeks'))), grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:12px' });
  const draw = async () => {
    clear(grid); grid.append(loader('Calculating projections'));
    try { await load(); } catch (e) { clear(grid); grid.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    clear(grid);
    for (const id of ['hatch', 'd3', 'term', 'surv', 'pond', 'lake']) {
      const p = project(id, Number(sel.value)); if (p.short) { grid.append(h('div', { class: 'card' }, h('h3', {}, SERIES[id].label), h('p', { class: 'muted' }, sentence(p)))); continue; }
      grid.append(h('div', { class: 'card' }, projChart(p), h('p', {}, sentence(p)), h('p', { class: 'muted small' }, plainNote(p)), id === 'hatch' ? h('p', { class: 'muted small' }, 'Hatch rate drivers tested: egg separation, workstation compliance, parasitology, egg fertility, non-viable eggs, DO during egg transport and the egg disinfection SOP. Not recorded yet, so not in the model: stocking density per jar (1 kg/jar), jar flow rate, lab water quality, larvae jar-to-tray timing, sunlight and air exposure, and chemical or microbial contamination.') : null));
    }
  };
  sel.onchange = draw; draw();
  box.append(h('div', { class: 'card' }, h('h2', {}, '2. Where we are heading'),
    h('p', { class: 'muted' }, 'Each graph shows the weekly results so far, then the projection as a dashed line. The two dotted lines show the range the result is most likely to fall in. Hatch rate, survival and stocking are projected from the audit results and the earlier production that drive them. Open Statistics for the full model.'),
    h('div', { class: 'row' }, h('label', { class: 'muted' }, 'Project the next '), sel)), grid);
  return box;
}

// ---- Statistics: the full card
export function regressionCard() {
  const so = h('select', { style: 'width:auto', 'aria-label': 'Outcome' }, ...OUTCOMES.map(id => h('option', { value: id }, SERIES[id].label))), sh = h('select', { style: 'width:auto', 'aria-label': 'Weeks to project' }, ...[4, 8, 12].map(v => h('option', { value: v }, v + ' weeks'))), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(loader('Fitting the model'));
    try { await load(); } catch (e) { clear(out); out.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    const p = project(so.value, Number(sh.value)); clear(out);
    if (p.short) { out.append(h('p', { class: 'muted' }, sentence(p))); return; }
    const f = fmtOf(p.meta);
    out.append(projChart(p), h('p', {}, sentence(p)), h('div', { class: 'statchips' }, h('span', { class: 'chip' }, h('b', {}, 'Method: '), METHOD[p.method]), h('span', { class: 'chip' }, p.model.n + ' weeks of data'),
      h('span', { class: 'chip' }, h('b', {}, 'Reliability: '), reliability(p)), p.model.drivers.length ? h('span', { class: 'chip' }, 'Explains ' + Math.round(p.model.r2 * 100) + '% of the ups and downs') : null, h('span', { class: 'chip' }, 'Typical miss ±' + (p.meta.pct ? (p.model.sigma * 100).toFixed(1) + ' points' : f(p.model.sigma)))), h('p', { class: 'muted' }, plainNote(p)));
    const dr = p.model.drivers;
    if (dr.length) {
      const deltas = dr.map(() => 0), res = h('p', { class: 'lens-t' });
      const upd = () => { const d = dr.reduce((s, q, i) => s + q.b * deltas[i], 0); res.textContent = deltas.some(x => x) ? `Next week would be ${f(Math.max(0, p.fc[0] + d))} instead of ${f(p.fc[0])} (${d >= 0 ? '+' : '−'}${p.meta.pct ? Math.abs(d * 100).toFixed(1) + ' points' : fmtOf(p.meta)(Math.abs(d))}).` : 'Move a slider to see the effect on next week.'; };
      out.append(h('h3', {}, 'What drives it'), h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Driver', 'Timing', 'Effect of +1 unit', 'Evidence', 'Why it makes sense'].map(x => h('th', {}, x)))),
        h('tbody', {}, ...dr.map(q => h('tr', {}, h('td', {}, q.label), h('td', {}, q.lag ? q.lag + (q.lag > 1 ? ' weeks' : ' week') + ' earlier' : 'same week'), h('td', {}, (q.pct && p.meta.pct ? (q.b >= 0 ? '+' : '') + q.b.toFixed(2) + ' points per 1 point' : q.pct ? (q.b / 100).toPrecision(3) + ' per 1 point' : q.b.toPrecision(3)) + (q.sign > 0 ? ' (expected to raise it)' : ' (expected to lower it)')), h('td', {}, q.p < 0.01 ? 'Strong' : q.p < 0.05 ? 'Good' : q.p < 0.15 ? 'Weak' : 'Not proven'), h('td', {}, q.why))))),
        h('p', { class: 'muted small' }, 'Each effect is for one unit of the driver (one percentage point for a percentage driver). A driver whose effect pointed against biology was removed.'),
        h('h3', {}, 'What if?'), h('div', { class: 'row', style: 'flex-wrap:wrap;gap:16px' }, ...dr.map((q, i) => { const step = q.pct ? 0.01 : (q.sd || 1) / 10, r = h('input', { type: 'range', min: -2 * (q.sd || 1), max: 2 * (q.sd || 1), step, value: 0, 'aria-label': q.label, oninput: () => { deltas[i] = Number(r.value); v.textContent = (q.pct ? (deltas[i] * 100).toFixed(1) + ' pts' : deltas[i].toFixed(2)); upd(); } }), v = h('span', { class: 'muted' }, '0'); return h('label', { class: 'f' }, q.label + ' ', r, ' ', v); })), res);
      upd();
    }
    if (p.tried.length) out.append(h('details', {}, h('summary', {}, `Drivers tested but not used (${p.tried.length})`), h('ul', { class: 'small' }, ...p.tried.map(t => h('li', {}, h('b', {}, SERIES[t.d.id].label + ': '), t.reason)))));
    out.append(h('details', {}, h('summary', {}, 'How this is calculated (technical)'), h('p', { class: 'small' }, 'Multiple linear regression by least squares, y = b0 + b1·x1 + b2·x2 + …, with each driver taken at the delay (lag) that fits best within the range biology allows. Drivers whose sign contradicts biology are removed; the rest are pruned by leave-one-out cross-validation. The projection uses the driver model, a time-trend regression, or the average, whichever has the smallest leave-one-out error. Future driver values come from their own Holt forecasts when the lagged value is not yet known. The band is an 80% prediction interval. With a few dozen weeks of data, treat the numbers as guidance.')));
  };
  so.onchange = sh.onchange = draw; draw();
  return h('div', { class: 'card' }, h('h2', {}, '2. Predict and project'), h('p', { class: 'muted' }, 'Predicts hatch rate, survival and production from the audit results and earlier production that drive them, then projects the next weeks. Reliability tells you how far to trust the projection: Good, Moderate or Low.'), h('div', { class: 'row', style: 'gap:12px;flex-wrap:wrap' }, h('label', { class: 'muted' }, 'Predict '), so, h('label', { class: 'muted' }, 'Project '), sh), out);
}
