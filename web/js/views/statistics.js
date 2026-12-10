// Statistics tab = a compact dashboard of the analyses (headline number, verdict, one line; tap a tile for its graph).
// The full report format (objective, graph, table, editable Hypothesis comment, tick to include in the PowerPoint) is statSection(), shown on the Reports tab.
import { h, clear, toast } from '../util.js?v=202612101406';
import { S, ensure, setWeek, currentWeek } from '../state.js?v=202612101406';
import { db } from '../db.js?v=202612101406';
import { card, kpi } from './common.js?v=202612101406';
import { lineChart, barChart } from '../charts.js?v=202612101406';
import { build } from '../statlist.js?v=202612101406';
import * as T from '../stats.js?v=202612101406';
import { METRICS, analyse } from '../forecast.js?v=202612101406';
import { evidence } from '../evidence.js?v=202612101406';
import { regressionCard } from './regcard.js?v=202612101406';

export const STAT_KEYS = ['workstation_audits', 'parasitology_samples', 'ras_parasite_prevalence', 'ras_water_volume', 'stocking_audits', 'fry_transfers', 'fry_culling', 'egg_separation_ratings', 'egg_volumetric_jars', 'do_temp_drone', 'do_temp_mis_truck', 'egg_disinfection', 'egg_viability', 'day3_recounts', 'ibc_method_survival', 'biosecurity_audits', 'pond_flips', 'pond_prep_scoring', 'pond_feeding', 'hapa_wash_dispatch', 'bottom_rope_audits', 'hapa_exchanges', 'broodstock_density', 'hapa_cov_aerated', 'hapa_cov_unaerated', 'sr_efficiency', 'sex_reversal_feed', 'salt_bath', 'transfer_to_lake'];
export const statKey = id => 'stat_' + id;
const hex = c => '#' + c;

export function chartEl(c) {
  const o = { labels: c.cats, series: c.series.map(([name, values, col]) => ({ name, values, color: hex(col) })), xTitle: c.x, yTitle: c.y, min: c.min ?? (c.pct || c.kind === 'bar' ? 0 : undefined), max: c.max, joinGaps: true, maxLabels: c.maxLabels ?? 30, title: c.title, w: c.w };
  if (c.pct) o.fmt = v => (v * 100).toFixed(0) + '%';
  return c.kind === 'bar' ? barChart(o) : lineChart(o);
}
// the payload saved with the report: exactly the slide spec the PowerPoint engine draws
export function specOf(a, comment) {
  const lines = (comment || a.comment).split('\n').map(s => s.trim()).filter(Boolean);
  const stats = a.stats?.length ? ['Results: ' + a.stats.map(([k, v]) => `${k} ${v}`).join('; ')] : [];
  return { id: a.id, title: `${a.group}: ${a.title}`, objective: a.objective, n: a.n, lines: [...lines, ...stats],
    charts: (a.charts || (a.chart ? [a.chart] : [])).map(c => ({ kind: c.kind, cats: c.cats, series: c.series, x: c.x, y: c.y, fmt: c.pct ? '0%' : '0.0', min: c.min ?? 0, max: c.max, h: 0.34 })),
    tables: a.table ? [{ head: a.table.head, rows: a.table.rows.slice(0, 12).map(r => r.map(v => v == null ? '-' : String(v))), widths: a.table.head.map(() => 1 / a.table.head.length) }] : [] };
}

export const verdictOf = a => /\. Rejected/.test(a.comment) ? 'sig' : /Not rejected/.test(a.comment) ? 'ns' : /Too few/.test(a.comment) ? 'na' : 'info';
const VERDICT = { sig: ['Significant finding', 'bad'], ns: ['No significant difference', 'good'], na: ['Too few records', 'muted'], info: ['Screen', 'muted'] };
const short = c => { const m = c.match(/^Hypothesis: (.*?\)\.)/); return m ? 'Hypothesis: ' + m[1] : c.split(/\. (?=[A-Z])/)[0] + '.'; };

export async function loadStats(y, w) { const raw = await ensure(STAT_KEYS, y, false); return build(raw, y, w); }

// ---- Statistics tab: dashboard
export async function render({ view, ctx }) {
  const cur = currentWeek(); if (!S.week) S.week = cur;
  const sel = h('select', { 'aria-label': 'Analyse up to week' }), body = h('div', {});
  for (let w = Math.max(S.week.w, cur.y === S.week.y ? cur.w : 52); w >= 1; w--) sel.append(h('option', { value: w, selected: w === S.week.w }, `Up to week ${w}`));
  sel.onchange = () => { setWeek(S.week.y, Number(sel.value)); draw(); };
  ctx.append(h('span', { class: 'muted' }, `Year ${S.week.y}`), sel);
  const draw = async () => {
    clear(body); body.append(h('div', { class: 'empty' }, 'Calculating statistics…'));
    const { y, w } = S.week, list = await loadStats(y, w); clear(body);
    const cnt = k => list.filter(a => verdictOf(a) === k).length;
    body.append(h('div', { class: 'kpis' }, kpi('Analyses run', list.length), kpi('Significant findings', cnt('sig'), { cls: cnt('sig') ? 'red' : '' }), kpi('No significant difference', cnt('ns'), { cls: 'green' })));
    body.append(regressionCard());
    body.append(forecastCard());
    body.append(h('p', { class: 'muted' }, `Year-to-date records up to week ${w}. "Significant" means the data reject the hypothesis (p < 0.05). Every analysis shows its graph; tap a tile for the full comment and objective. Full wording, editing and ticking analyses for the PowerPoint is on the `, h('a', { href: '#/reports' }, 'Reports tab'), ' (Statistical analyses section).'));
    if (!list.length) body.append(card('Not enough data yet', h('p', {}, 'No analysis has enough records for this period. Import or enter more data, then press Refresh.')));
    let grid = null, group = '';
    for (const a of list) {
      if (a.group !== group) { group = a.group; body.append(h('h2', { class: 'stat-group' }, group)); grid = h('div', { class: 'stat-grid' }); body.append(grid); }
      const v = verdictOf(a), det = h('div', { class: 'tile-more', hidden: true }, h('p', {}, a.comment.replace(/^Hypothesis: .*?\)\.\s*/, '')), h('p', { class: 'muted' }, 'Objective: ' + a.objective), evidence(a));
      const pic = a.chart ? h('div', { class: 'tile-chart' }, chartEl({ ...a.chart, title: '' })) : null;
      const tile = h('div', { class: 'stat-tile ' + v, role: 'button', tabindex: 0, onclick: e => { if (e.target.closest('.chart-dl')) return; det.hidden = !det.hidden; tile.classList.toggle('open', !det.hidden); } },
        h('div', { class: 'tt' }, a.title), h('div', { class: 'tv' }, a.stats[0] ? String(a.stats[0][1]) : '–'), h('div', { class: 'tl' }, a.stats[0] ? a.stats[0][0] : ''),
        h('span', { class: 'vpill ' + v }, VERDICT[v][0]), pic, h('div', { class: 'tc' }, short(a.comment)), det);
      grid.append(tile);
    }
  };
  view.append(body); await draw();
}

// ---- Reports tab: the report format. Every analysis with its objective, graph, table and an editable Hypothesis comment; tick = on the PowerPoint.
export async function statSection({ R, y, w, canEdit, locked }) {
  const list = await loadStats(y, w), saved = new Map((R.sections || []).filter(s => s.section_key.startsWith('stat_')).map(s => [s.section_key, s])), incs = [], rid = R.report.id, editable = canEdit && !locked;
  const summary = h('span', { class: 'muted' }), count = () => { summary.textContent = `${list.length} analyses · ${incs.filter(i => i.checked).length} on the PowerPoint`; };
  const saveInc = async (a, on, text) => { await db.saveSection(rid, statKey(a.id), { include: on, comment: text.value, payload: on ? specOf(a, text.value) : saved.get(statKey(a.id))?.payload ?? null }); saved.set(statKey(a.id), { include: on, comment: text.value, payload: on ? specOf(a, text.value) : null }); count(); };
  const box = h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Statistical analyses'), h('span', { class: 'sp' }), summary,
    editable ? h('button', { class: 'btn sec', onclick: () => incs.forEach(i => { if (!i.checked) { i.checked = true; i.onchange(); } }) }, 'Tick all') : null, editable ? h('button', { class: 'btn sec', onclick: () => incs.forEach(i => { if (i.checked) { i.checked = false; i.onchange(); } }) }, 'Clear all') : null),
    h('p', { class: 'muted' }, 'Each analysis has an objective and a comment that begins "Hypothesis:". Edit the comment, then tick the analyses that go on the PowerPoint as extra slides (chart, table and comment). Overview of results: Statistics tab.'));
  if (!list.length) box.append(h('p', { class: 'muted' }, 'No analysis has enough records for this period yet.'));
  let group = '';
  for (const a of list) {
    if (a.group !== group) { group = a.group; box.append(h('h3', { class: 'stat-group' }, group)); }
    const sv = saved.get(statKey(a.id)), text = h('textarea', { rows: 3, 'aria-label': 'Comment: ' + a.title, disabled: !editable }); text.value = sv?.comment || a.comment;
    const inc = h('input', { type: 'checkbox', class: 'inctick', checked: !!sv && sv.include !== false, disabled: !editable, onchange: () => saveInc(a, inc.checked, text).catch(e => { toast('Could not save: ' + e.message, true); inc.checked = !inc.checked; }) }); incs.push(inc);
    let t; text.oninput = () => { clearTimeout(t); if (inc.checked) t = setTimeout(() => saveInc(a, true, text).catch(() => { }), 800); };
    box.append(h('details', { class: 'sec' }, h('summary', {}, h('span', {}, `${a.title}`), h('span', { class: 'sp' }), h('label', { class: 'muted', onclick: e => e.stopPropagation() }, inc, ' on PowerPoint')),
      h('div', { class: 'inner' }, h('p', { class: 'muted' }, 'Objective: ' + a.objective), h('div', { class: 'statchips' }, h('span', { class: 'chip' }, 'n = ' + (a.n ?? '–')), ...a.stats.map(([k, v]) => h('span', { class: 'chip' }, h('b', {}, k + ': '), String(v)))),
        a.chart ? chartEl({ ...a.chart, title: a.title }) : null, evidence(a),
        a.table ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...a.table.head.map(x => h('th', {}, x)))), h('tbody', {}, ...a.table.rows.slice(0, 15).map(r => h('tr', {}, ...r.map(v => h('td', {}, String(v ?? '–'))))))) : null,
        h('label', { class: 'f' }, 'Comment (editable)', text))));
  }
  count(); return box;
}

// ---- Regression forecast: production (hatch rate, survival, stock to pond, stock to lake) projected from its trend and from the audit results that drive it
function regressionCard() {
  const sel = h('select', { 'aria-label': 'Production measure' }, ...Object.entries(PROD).map(([k, v]) => h('option', { value: k }, v.label))), hz = h('select', { 'aria-label': 'Weeks ahead' }, ...[4, 8, 12].map(n => h('option', { value: n, selected: n === 8 }, n + ' weeks ahead'))), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(h('div', { class: 'empty' }, 'Fitting the regression…'));
    try {
      const rows = production(), key = sel.value, H = Number(hz.value), tr = trend(rows, key, H), aud = await auditMaps(rows), dm = MODELS[key] ? driverModel(rows, key, aud, H) : null; clear(out);
      out.append(projectionBlock(key, rows, tr, dm));
    } catch (e) { clear(out); out.append(h('p', { class: 'muted' }, 'The regression could not run: ' + e.message)); }
  };
  sel.onchange = hz.onchange = draw; draw();
  return card('Regression forecast: production linked to audit results',
    h('p', { class: 'muted' }, 'Least-squares regression is the predictor. The blue line is the trend of the measure over time; the amber line projects it from the audit results that come before it (for example the egg-jar score before the hatch rate). The shaded band is the 80% range. Each audit driver is checked against what the farm process predicts.'),
    h('div', { class: 'row' }, h('label', { class: 'muted' }, 'Measure '), sel, hz), out);
}
// ---- Forecast and process control: trend, 4-week regression forecast with an 80% band, control limits and alarms for the weekly KPIs.
function forecastCard() {
  const sel = h('select', { 'aria-label': 'Measure' }, ...METRICS.map(m => h('option', { value: m.id }, m.label))), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(h('div', { class: 'empty' }, 'Calculating…'));
    const m = METRICS.find(x => x.id === sel.value), a = await analyse(m); clear(out);
    if (a.short) { out.append(h('p', { class: 'muted' }, `Only ${a.n} weeks of data: at least 8 weeks are needed for a forecast.`)); return; }
    const f = m.pct ? v => (v * 100).toFixed(1) + '%' : v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2), n = a.n, H = a.flabels.length;
    const pad = (arr, left) => [...Array(left).fill(null), ...arr];
    const act = [...a.v, ...Array(H).fill(null)], fc = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.f)];
    const hi = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.hi)], lo = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.lo)];
    const line = v => Array(n + H).fill(v);
    const o = { labels: [...a.labels, ...a.flabels], title: m.label + ': weekly, with forecast and control limits', yTitle: m.label, xTitle: 'ISO week',
      series: [{ name: 'Actual', values: act, color: '#0E812E' }, { name: 'Forecast', values: fc, color: '#3B6FD4' }, { name: 'Forecast upper 80%', values: hi, color: '#9DB7EA' }, { name: 'Forecast lower 80%', values: lo, color: '#9DB7EA' },
        { name: 'Average', values: line(a.cc.cl), color: '#777777' }, { name: 'Upper control limit', values: line(a.cc.ucl), color: '#D7263D' }, { name: 'Lower control limit', values: line(a.cc.lcl), color: '#CB8306' }] };
    if (m.pct) o.fmt = v => (v * 100).toFixed(0) + '%';
    out.append(lineChart(o));
    const t = a.tr, dir = t.p < 0.05 ? (t.slope > 0 ? 'rising' : 'falling') : 'flat', better = t.p < 0.05 && m.good && ((t.slope > 0) === (m.good === 'high'));
    const sl = m.pct ? (t.slope * 100).toFixed(2) + ' points' : f(t.slope);
    out.append(h('div', { class: 'kpis' }, kpi('Trend (last ' + n + ' weeks)', dir, { cls: t.p < 0.05 && m.good ? (better ? 'green' : 'red') : '' }), kpi('Chance trend is upward', Math.round(t.up * 100) + '%', { cls: m.good && (t.up >= 0.8 || t.up <= 0.2) ? ((t.up >= 0.8) === (m.good === 'high') ? 'green' : 'red') : '' }), kpi('Change per week', (t.slope >= 0 ? '+' : '') + sl), kpi('Next week forecast', f(a.hl.fc[0].f), { note: Math.round(a.chance[0] * 100) + '% chance above latest' }), kpi(`Week ${a.flabels[H - 1].slice(1)} forecast`, f(a.hl.fc[H - 1].f), { note: Math.round(a.chance[H - 1] * 100) + '% chance above latest' })));
    const fl = a.cc.flags, seen = new Set();
    out.append(h('p', { class: 'muted' }, `Trend test: slope ${sl} per week, R² ${t.r2.toFixed(2)}, p = ${t.p < 0.001 ? '<0.001' : t.p.toFixed(3)} (${t.p < 0.05 ? 'significant' : 'no significant trend'}). The chance the trend is upward is the one-sided probability from the same test: near 50% means no clear direction, above 80% or below 20% means a likely rise or fall. "Chance above latest" is the probability that the week ends higher than the most recent value, given the spread of past forecast errors. Forecast: Holt linear smoothing (α ${a.hl.alpha}, β ${a.hl.beta}); the shaded band is the 80% prediction range. Control limits are the average ± 3σ from the moving range.`));
    out.append(fl.length ? h('div', { class: 'card' }, h('strong', {}, `${fl.length} alarm${fl.length > 1 ? 's' : ''} for review`), h('ul', {}, ...fl.filter(x => !seen.has(x.i + x.rule) && seen.add(x.i + x.rule)).map(x => h('li', {}, `${a.labels[x.i]} ${a.s[x.i].y}: ${f(a.v[x.i])} (${x.rule})`)))) : h('p', { class: 'muted' }, 'No alarms: the process is in statistical control over this window.'));
  };
  const all = h('div', {}, h('div', { class: 'empty' }, 'Calculating all measures…'));
  const glance = async () => {
    const rows = await Promise.all(METRICS.map(async m => { try { return [m, await analyse(m)]; } catch { return [m, { short: true, n: 0 }]; } }));
    clear(all);
    all.append(h('h3', {}, 'All measures at a glance'), h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Measure', 'Weeks', 'Latest', 'Next week', 'Trend', 'Chance up', 'Alarms'].map(x => h('th', {}, x)))),
      h('tbody', {}, ...rows.map(([m, a]) => {
        const f = m.pct ? v => (v * 100).toFixed(1) + '%' : v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2);
        if (a.short) return h('tr', { onclick: () => { sel.value = m.id; draw(); } }, h('td', {}, m.label), h('td', {}, a.n), h('td', { colspan: 5, class: 'muted' }, 'Needs at least 8 weeks of data'));
        const t = a.tr, dir = t.p < 0.05 ? (t.slope > 0 ? 'Rising' : 'Falling') : 'Flat';
        return h('tr', { style: 'cursor:pointer', onclick: () => { sel.value = m.id; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, h('td', {}, m.label), h('td', {}, a.n), h('td', {}, f(a.v.at(-1))), h('td', {}, f(a.hl.fc[0].f)), h('td', {}, dir), h('td', {}, Math.round(a.tr.up * 100) + '%'), h('td', {}, a.cc.flags.length || '–'));
      }))), h('p', { class: 'muted' }, 'Tap a row to open its chart.'));
  };
  sel.onchange = draw; draw();
  const gbtn = h('button', { class: 'btn', onclick: () => { gbtn.remove(); glance(); } }, 'Show all measures at a glance');
  clear(all); all.append(gbtn);   // loads many tables, so it only runs when asked
  return card('Forecast and process control', h('div', { class: 'row' }, h('label', { class: 'muted' }, 'Measure '), sel), out, all);
}
