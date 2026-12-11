// Regression predictor UI: used by the Statistics tab (full card with drivers, model table and what-if) and the AQUALAB tab (2D trend and projection charts).
import { h, clear } from '../util.js?v=202612110650';
import { lineChart } from '../charts.js?v=202612110650';
import { load, project, OUTCOMES, SERIES, METHOD, fmtOf } from '../regress.js?v=202612110650';

const fp = p => p == null ? 'n/a' : p < 0.001 ? '<0.001' : p.toFixed(3);
export function projChart(p, title) {
  const f = fmtOf(p.meta), n = p.actual.length - p.H, pad = (a, lead) => [...Array(lead).fill(null), ...a];
  const join = a => [...Array(n - 1).fill(null), p.actual[n - 1], ...a];
  const series = [{ name: 'Actual', values: p.actual, color: '#0E812E' }, { name: p.method === 'drivers' ? 'Model fit' : p.method === 'trend' ? 'Trend line' : 'Average', values: [...p.fitted.slice(0, n), ...Array(p.H).fill(null)], color: '#7A8794', noDots: true },
    { name: 'Projection', values: join(p.fc), color: '#3B6FD4', dash: '7 5', noDots: true }, { name: 'Upper 80%', values: join(p.hi), color: '#9DB7EA', dash: '3 4', noDots: true }, { name: 'Lower 80%', values: join(p.lo), color: '#9DB7EA', dash: '3 4', noDots: true }];
  if (p.target != null) series.push({ name: 'Target', values: Array(p.actual.length).fill(p.target), color: '#CB8306' });
  return lineChart({ labels: p.labels, title: title || p.meta.label + ': trend and projection', yTitle: p.meta.label, xTitle: 'ISO week', series, fmt: p.meta.pct ? v => (v * 100).toFixed(0) + '%' : fmtOf(p.meta) });
}
// one plain sentence on what the projection says
export function sentence(p) {
  if (p.short) return `Only ${p.n} weeks of data: at least 10 are needed.`;
  const f = fmtOf(p.meta), a = p.fc[0], z = p.fc.at(-1), last = p.actual[p.actual.length - p.H - 1];
  let s = `${p.labels[p.actual.length - p.H]}: ${f(a)}, ${p.labels.at(-1)}: ${f(z)} (80% range ${f(p.lo.at(-1))} to ${f(p.hi.at(-1))}). Latest actual ${f(last)}.`;
  if (p.target != null) s += z >= p.target ? ' Projected to be at or above target.' : ` Projected below target (${f(p.target)}).`;
  return s;
}
const methodNote = p => p.method === 'drivers' ? `Predicted from ${p.ds.map(d => d.id && SERIES[d.id].label.toLowerCase()).join(', ')} (leave-one-out error ${fmtOf(p.meta)(p.cmp.drivers)} against ${fmtOf(p.meta)(Math.min(p.cmp.trend ?? 1e99, p.cmp.mean))} for the next best method).`
  : p.method === 'trend' ? 'No audit driver improved on a simple time trend, so the projection follows the regression trend line.' : 'No driver or trend beat the plain average in cross-validation, so the projection is flat. Treat it as "no reliable pattern", not as a promise.';

// ---- AQUALAB: 2D graphs, history up to projection
export function trendSection() {
  const box = h('div', {}), sel = h('select', { style: 'width:auto', 'aria-label': 'Weeks to project' }, ...[4, 8, 12].map(v => h('option', { value: v, selected: v === 8 }, v + ' weeks'))), grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:12px' });
  const draw = async () => {
    clear(grid); grid.append(h('div', { class: 'empty' }, 'Calculating projections…'));
    try { await load(); } catch (e) { clear(grid); grid.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    clear(grid);
    for (const id of ['hatch', 'd3', 'term', 'surv', 'pond', 'lake']) {
      const p = project(id, Number(sel.value)); if (p.short) { grid.append(h('div', { class: 'card' }, h('h3', {}, SERIES[id].label), h('p', { class: 'muted' }, sentence(p)))); continue; }
      grid.append(h('div', { class: 'card' }, projChart(p), h('p', {}, sentence(p)), h('p', { class: 'muted small' }, h('b', {}, METHOD[p.method] + '. '), methodNote(p) + (p.model.drivers.length ? ` R² ${p.model.r2.toFixed(2)}, p ${fp(p.model.pF)}, ${p.model.n} weeks.` : ''))));
    }
  };
  sel.onchange = draw; draw();
  box.append(h('div', { class: 'card' }, h('h2', {}, 'Trends and projections'),
    h('p', { class: 'muted' }, 'Each graph shows the weekly actuals up to now, then the regression projection with its 80% range. Hatch rate, survival and pieces stocked are predicted from the audit measures and upstream production that drive them (for example egg jar score and parasite prevalence for hatch rate, pieces stocked to ponds 3 weeks earlier for stock to lake). Open Statistics for the model, the drivers and what-if.'),
    h('div', { class: 'row' }, h('label', { class: 'muted' }, 'Project '), sel)), grid);
  return box;
}

// ---- Statistics: the full card
export function regressionCard() {
  const so = h('select', { style: 'width:auto', 'aria-label': 'Outcome' }, ...OUTCOMES.map(id => h('option', { value: id }, SERIES[id].label))), sh = h('select', { style: 'width:auto', 'aria-label': 'Weeks to project' }, ...[4, 8, 12].map(v => h('option', { value: v }, v + ' weeks'))), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(h('div', { class: 'empty' }, 'Fitting the model…'));
    try { await load(); } catch (e) { clear(out); out.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    const p = project(so.value, Number(sh.value)); clear(out);
    if (p.short) { out.append(h('p', { class: 'muted' }, sentence(p))); return; }
    const f = fmtOf(p.meta);
    out.append(projChart(p), h('p', {}, sentence(p)), h('div', { class: 'statchips' }, h('span', { class: 'chip' }, h('b', {}, 'Method: '), METHOD[p.method]), h('span', { class: 'chip' }, 'n = ' + p.model.n + ' weeks'),
      h('span', { class: 'chip' }, 'R² ' + p.model.r2.toFixed(2)), h('span', { class: 'chip' }, 'Adj. R² ' + p.model.adj.toFixed(2)), h('span', { class: 'chip' }, 'Model p ' + fp(p.model.pF)), h('span', { class: 'chip' }, 'Typical error ' + f(p.model.sigma))), h('p', { class: 'muted' }, methodNote(p)));
    const dr = p.model.drivers;
    if (dr.length) {
      const deltas = dr.map(() => 0), res = h('p', { class: 'lens-t' });
      const upd = () => { const d = dr.reduce((s, q, i) => s + q.b * deltas[i], 0); res.textContent = deltas.some(x => x) ? `Next week would be ${f(Math.max(0, p.fc[0] + d))} instead of ${f(p.fc[0])} (${d >= 0 ? '+' : '−'}${p.meta.pct ? Math.abs(d * 100).toFixed(1) + ' points' : fmtOf(p.meta)(Math.abs(d))}).` : 'Move a slider to see the effect on next week.'; };
      out.append(h('h3', {}, 'Drivers and what they mean'), h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Driver', 'Lag', 'Effect of +1 unit', 'p', 'Makes sense because'].map(x => h('th', {}, x)))),
        h('tbody', {}, ...dr.map(q => h('tr', {}, h('td', {}, q.label), h('td', {}, q.lag ? q.lag + (q.lag > 1 ? ' weeks' : ' week') + ' earlier' : 'same week'), h('td', {}, (q.pct && p.meta.pct ? (q.b >= 0 ? '+' : '') + q.b.toFixed(2) + ' points per 1 point' : q.pct ? (q.b / 100).toPrecision(3) + ' per 1 point' : q.b.toPrecision(3)) + (q.sign > 0 ? ' (up expected)' : ' (down expected)')), h('td', {}, fp(q.p) + (q.p < 0.05 ? ' ✓' : q.p < 0.15 ? ' (weak)' : ' (not significant)')), h('td', {}, q.why))))),
        h('p', { class: 'muted small' }, 'Effects are per one unit of the driver (a percentage driver is per one percentage point). A driver whose effect pointed against biology was removed.'),
        h('h3', {}, 'What if'), h('div', { class: 'row', style: 'flex-wrap:wrap;gap:16px' }, ...dr.map((q, i) => { const step = q.pct ? 0.01 : (q.sd || 1) / 10, r = h('input', { type: 'range', min: -2 * (q.sd || 1), max: 2 * (q.sd || 1), step, value: 0, 'aria-label': q.label, oninput: () => { deltas[i] = Number(r.value); v.textContent = (q.pct ? (deltas[i] * 100).toFixed(1) + ' pts' : deltas[i].toFixed(2)); upd(); } }), v = h('span', { class: 'muted' }, '0'); return h('label', { class: 'f' }, q.label + ' ', r, ' ', v); })), res);
      upd();
    }
    if (p.tried.length) out.append(h('details', {}, h('summary', {}, `Drivers tested and not used (${p.tried.length})`), h('ul', { class: 'small' }, ...p.tried.map(t => h('li', {}, h('b', {}, SERIES[t.d.id].label + ': '), t.reason)))));
    out.append(h('details', {}, h('summary', {}, 'Method'), h('p', { class: 'small' }, 'Multiple linear regression by least squares, y = b0 + b1·x1 + b2·x2 + …, with each driver taken at the delay (lag) that fits best within the range biology allows. Drivers whose sign contradicts biology are removed; the rest are pruned by leave-one-out cross-validation. The projection uses the driver model, a time-trend regression, or the average, whichever has the smallest leave-one-out error. Future driver values come from their own Holt forecasts when the lagged value is not yet known. The band is an 80% prediction interval. With a few dozen weeks, treat the numbers as guidance and read them with the p-values.')));
  };
  so.onchange = sh.onchange = draw; draw();
  return h('div', { class: 'card' }, h('h2', {}, 'Regression predictor'), h('p', { class: 'muted' }, 'Predicts hatch rate, survivals and production from the audit measures that drive them, then projects forward.'), h('div', { class: 'row', style: 'gap:12px;flex-wrap:wrap' }, h('label', { class: 'muted' }, 'Predict '), so, h('label', { class: 'muted' }, 'Project '), sh), out);
}
