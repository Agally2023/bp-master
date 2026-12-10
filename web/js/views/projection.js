// Shared by the Statistics and AQUALAB tabs: a 2D graph of a production measure (actual, regression trend, audit-driven projection with its range, target)
// and the plain-language table that explains which audit results move it, by how much, and whether that agrees with how the farm works.
import { h } from '../util.js?v=202612101406';
import { lineChart } from '../charts.js?v=202612101406';
import { PROD, fmtOf, trendLine, sentenceOf, driverLine } from '../regress.js?v=202612101406';

export function projectionBlock(key, rows, tr, dm, { title, h: ht = 260 } = {}) {
  const f = fmtOf(key), P = PROD[key], n = rows.length, out = h('div', {});
  if (tr.short) { out.append(h('p', { class: 'muted' }, P.label + ': ' + trendLine(key, tr))); return out; }
  const H = tr.fc.length, pad = a => [...a, ...Array(H).fill(null)], lead = a => [...Array(n - 1).fill(null), ...a];
  const labels = [...rows.map(r => String(r.week)), ...tr.fc.map(q => String(q.w))], lastAct = rows.map(r => r[key]).findLastIndex(v => v != null);
  const useDm = dm && !dm.short && dm.pF != null && dm.pF < 0.1;
  const tgtRow = [...rows].reverse().find(r => r[P.T] != null), tgt = tgtRow ? tgtRow[P.T] : null;
  const series = [{ name: 'Actual', values: pad(rows.map(r => r[key])), color: '#0E812E' },
    { name: 'Trend regression', values: [...tr.fitted, ...tr.fc.map(q => q.f)], color: '#3B6FD4', dash: '6 4', noDots: true, width: 2 }];
  if (useDm) series.push({ name: 'Audit-driven projection', values: [...dm.fitted, ...dm.fc.map(q => q.f)], color: '#CB8306', dash: '2 3', noDots: true, width: 2.2 });
  const o = { title: title || P.label + ': actual, regression and projection', labels, series, xTitle: 'ISO week', yTitle: P.label, h: ht, labelStep: 2, dashSkipped: true, cut: n - 1,
    band: { lo: lead([tr.fitted[n - 1], ...tr.fc.map(q => q.lo)]), hi: lead([tr.fitted[n - 1], ...tr.fc.map(q => q.hi)]) } };
  if (tgt != null) o.target = tgt;
  o.fmt = P.pct ? v => (v * 100).toFixed(0) + '%' : v => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1000 ? Math.round(v / 1000) + 'k' : v.toFixed(1);
  out.append(lineChart(o));
  out.append(h('p', { class: 'small' }, trendLine(key, tr), tgt != null ? ' Target: ' + f(tgt) + '.' : ''));
  if (dm) out.append(driversTable(key, dm));
  return out;
}
export function driversTable(key, dm) {
  if (dm.short) return h('p', { class: 'muted small' }, 'Audit link: ' + sentenceOf(key, dm));
  return h('details', { class: 'small', style: 'margin:6px 0' }, h('summary', { style: 'cursor:pointer;font-weight:700' }, 'Which audit results move this, and does it make sense?'),
    h('p', {}, sentenceOf(key, dm)),
    h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Driver', 'When', 'Effect', 'p', 'Farm logic'].map(x => h('th', {}, x)))),
      h('tbody', {}, ...dm.drivers.map(d => h('tr', {}, h('td', {}, d.label), h('td', {}, d.lagWord), h('td', {}, d.effect + ' per +' + d.step), h('td', {}, d.p < 0.001 ? '<0.001' : d.p.toFixed(3)),
        h('td', { style: 'color:' + (d.ok ? '#0E812E' : '#D7263D') }, d.ok ? '✓ as expected' : '⚠ opposite'))))),
    ...dm.drivers.map(d => h('p', {}, driverLine(key, d))),
    dm.dropped?.length ? h('p', { class: 'muted' }, 'Left out because it points the wrong way and has no statistical support: ' + dm.dropped.join(', ') + '.') : null,
    h('p', { class: 'muted' }, 'Projection: weeks whose audit result is already known use it; later weeks use the audit measure\'s own trend. The shaded band is the 80% range of the trend regression. With few weeks, treat every line as a guide, not a promise.'));
}
