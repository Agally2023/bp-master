// Statistics tab = a compact dashboard of the analyses (headline number, verdict, one line; tap a tile for its graph).
// The full report format (objective, graph, table, editable Hypothesis comment, tick to include in the PowerPoint) is statSection(), shown on the Reports tab.
import { h, clear, toast, loader } from '../util.js?v=202612251247';
import { S, ensure, setWeek, currentWeek } from '../state.js?v=202612251247';
import { db } from '../db.js?v=202612251247';
import { card, kpi } from './common.js?v=202612251247';
import { lineChart, barChart } from '../charts.js?v=202612251247';
import { build } from '../statlist.js?v=202612251247';
import * as T from '../stats.js?v=202612251247';
import { METRICS, analyse } from '../forecast.js?v=202612251247';
import { evidence } from '../evidence.js?v=202612251247';
import { candleCard, shapeCard } from '../candles.js?v=202612251247';
import { regressionCard } from './regcard.js?v=202612251247';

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
const VERDICT = { sig: ['Difference found', 'bad'], ns: ['No difference found', 'good'], na: ['Too few records', 'muted'], info: ['For information', 'muted'] };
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
    clear(body); body.append(loader('Calculating statistics'));
    const { y, w } = S.week, list = await loadStats(y, w); clear(body);
    const cnt = k => list.filter(a => verdictOf(a) === k).length;
    const sig = list.filter(a => verdictOf(a) === 'sig'), jump = (id, t) => h('button', { class: 'btn sec', type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t), sec = (id, el) => { el.id = id; el.style.scrollMarginTop = '70px'; return el; };
    body.append(h('div', { class: 'card' }, h('h2', {}, 'Statistics'), h('p', { class: 'muted' }, `Four steps: what needs attention, what the models predict, how each weekly measure is trending, and every analysis by area. Records are year to date, up to week ${w}.`),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, jump('st-att', '1. What needs attention'), jump('st-pred', '2. Predict and project'), jump('st-fc', '3. Trend and forecast'), jump('st-all', '4. All analyses')),
      h('p', { class: 'muted small' }, '"Difference found" means the data show a real difference and not just chance. "No difference found" means they do not. Dashed lines are projections, and the dotted lines around them show the range a result is most likely to fall in.')));
    body.append(sec('st-att', h('div', { class: 'card' }, h('h2', {}, '1. What needs attention'),
      h('div', { class: 'kpis' }, kpi('Analyses run', list.length), kpi('Differences found', sig.length, { cls: sig.length ? 'red' : '' }), kpi('No difference found', cnt('ns'), { cls: 'green' })),
      sig.length ? h('ul', {}, ...sig.map(a => h('li', {}, h('b', {}, `${a.group}: ${a.title}. `), short(a.comment)))) : h('p', { class: 'muted' }, 'No differences were found, so nothing needs attention from these analyses.'),
      h('p', { class: 'muted small' }, 'Open the full comment, objective and graph of any analysis in step 4. Wording, editing and the choice of analyses for the PowerPoint are on the ', h('a', { href: '#/reports' }, 'Reports tab'), '.'))));
    body.append(sec('st-pred', regressionCard()));
    body.append(sec('st-fc', forecastCard()));
    body.append(candleCard(['hatch', 'surv3', 'survT', 'do', 'temp'], 'Spread within each week: candlestick view'));
    body.append(shapeCard(['hatch', 'surv3', 'survT', 'do', 'temp']));
    if (!list.length) body.append(card('Not enough data yet', h('p', {}, 'No analysis has enough records for this period. Import or enter more data, then press Refresh.')));
    body.append(sec('st-all', h('div', { class: 'card' }, h('h2', {}, '4. All analyses'), h('p', { class: 'muted' }, 'Grouped by area. Tap a tile to open its comment and objective.'))));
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
    h('p', { class: 'muted' }, 'Each analysis has an objective and a comment that begins with "Hypothesis:". Edit the comment, then tick the analyses to add to the PowerPoint as extra slides (chart, table and comment). The overview of results is on the Statistics tab.'));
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

// ---- Trend and forecast: direction, 4-week forecast with a likely range, normal range and unusual weeks for the weekly KPIs.
function forecastCard() {
  const sel = h('select', { 'aria-label': 'Measure' }, ...METRICS.map(m => h('option', { value: m.id }, m.label))), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(loader('Calculating'));
    const m = METRICS.find(x => x.id === sel.value), a = await analyse(m); clear(out);
    if (a.short) { out.append(h('p', { class: 'muted' }, `Only ${a.n} weeks of data are available, and at least 8 are needed for a forecast.`)); return; }
    const f = m.pct ? v => (v * 100).toFixed(1) + '%' : v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2), n = a.n, H = a.flabels.length;
    const pad = (arr, left) => [...Array(left).fill(null), ...arr];
    const act = [...a.v, ...Array(H).fill(null)], fc = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.f)];
    const hi = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.hi)], lo = [...Array(n - 1).fill(null), a.v.at(-1), ...a.hl.fc.map(x => x.lo)];
    const line = v => Array(n + H).fill(v);
    const o = { labels: [...a.labels, ...a.flabels], title: m.label + ': weekly results, forecast and normal range', yTitle: m.label, xTitle: 'Week', keepTail: a.flabels.length,
      series: [{ name: 'Actual', values: act, color: '#0E812E' }, { name: 'Forecast', values: fc, color: '#3B6FD4' }, { name: 'Likely high', values: hi, color: '#9DB7EA' }, { name: 'Likely low', values: lo, color: '#9DB7EA' },
        { name: 'Average', values: line(a.cc.cl), color: '#777777' }, { name: 'Upper normal limit', values: line(a.cc.ucl), color: '#D7263D' }, { name: 'Lower normal limit', values: line(a.cc.lcl), color: '#CB8306' }] };
    if (m.pct) o.fmt = v => (v * 100).toFixed(0) + '%';
    out.append(lineChart(o));
    const t = a.tr, dir = t.p < 0.05 ? (t.slope > 0 ? 'rising' : 'falling') : 'flat', better = t.p < 0.05 && m.good && ((t.slope > 0) === (m.good === 'high'));
    const sl = m.pct ? (t.slope * 100).toFixed(2) + ' points' : f(t.slope);
    out.append(h('div', { class: 'kpis' }, kpi('Direction (last ' + n + ' weeks)', dir, { cls: t.p < 0.05 && m.good ? (better ? 'green' : 'red') : '' }), kpi('Chance it is rising', Math.round(t.up * 100) + '%', { cls: m.good && (t.up >= 0.8 || t.up <= 0.2) ? ((t.up >= 0.8) === (m.good === 'high') ? 'green' : 'red') : '' }), kpi('Average change per week', (t.slope >= 0 ? '+' : '') + sl), kpi('Expected next week', f(a.hl.fc[0].f), { note: Math.round(a.chance[0] * 100) + '% chance it is above the latest result' }), kpi(`Expected week ${a.flabels[H - 1].slice(1)}`, f(a.hl.fc[H - 1].f), { note: Math.round(a.chance[H - 1] * 100) + '% chance it is above the latest result' })));
    const fl = a.cc.flags, seen = new Set();
    const rule = r => /3σ/.test(r) ? 'outside the normal range' : r.replace(/^Run of 8 (above|below) the average$/, '8 weeks in a row $1 the average');
    out.append(h('p', {}, `${m.label} is ${dir === 'flat' ? 'not showing a clear rise or fall' : dir + ' by about ' + sl + ' a week'}. Next week it is expected to be ${f(a.hl.fc[0].f)}, and by week ${a.flabels[H - 1].slice(1)} ${f(a.hl.fc[H - 1].f)}.`),
      h('details', {}, h('summary', {}, 'How this is worked out'), h('p', { class: 'small' }, `The trend is a straight line fitted to the last ${n} weeks (${t.p < 0.05 ? 'the direction is reliable' : 'the direction is not reliable'}). "Chance it is rising" is the probability, from the same fit, that the real trend is upward: near 50% means no clear direction, above 80% or below 20% means a likely rise or fall. The forecast uses Holt smoothing (alpha ${a.hl.alpha}, beta ${a.hl.beta}). The likely range is where 4 in 5 results should fall. The normal range is the average plus or minus three times the typical week-to-week change; a result outside it, or 8 weeks in a row on one side of the average, is flagged as unusual.`)));
    out.append(fl.length ? h('div', { class: 'card' }, h('strong', {}, `${fl.length} unusual ${fl.length > 1 ? 'weeks' : 'week'} to review`), h('ul', {}, ...fl.filter(x => !seen.has(x.i + x.rule) && seen.add(x.i + x.rule)).map(x => h('li', {}, `${a.labels[x.i]} ${a.s[x.i].y}: ${f(a.v[x.i])} (${rule(x.rule)})`)))) : h('p', { class: 'muted' }, 'No unusual weeks: results stayed within the normal range.'));
  };
  const all = h('div', {}, loader('Calculating all measures'));
  const glance = async () => {
    const rows = await Promise.all(METRICS.map(async m => { try { return [m, await analyse(m)]; } catch { return [m, { short: true, n: 0 }]; } }));
    clear(all);
    all.append(h('h3', {}, 'All measures at a glance'), h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Measure', 'Weeks of data', 'Latest', 'Next week', 'Direction', 'Chance it is rising', 'Unusual weeks'].map(x => h('th', {}, x)))),
      h('tbody', {}, ...rows.map(([m, a]) => {
        const f = m.pct ? v => (v * 100).toFixed(1) + '%' : v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2);
        if (a.short) return h('tr', { onclick: () => { sel.value = m.id; draw(); } }, h('td', {}, m.label), h('td', {}, a.n), h('td', { colspan: 5, class: 'muted' }, 'Needs at least 8 weeks of data.'));
        const t = a.tr, dir = t.p < 0.05 ? (t.slope > 0 ? 'Rising' : 'Falling') : 'Flat';
        return h('tr', { style: 'cursor:pointer', onclick: () => { sel.value = m.id; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, h('td', {}, m.label), h('td', {}, a.n), h('td', {}, f(a.v.at(-1))), h('td', {}, f(a.hl.fc[0].f)), h('td', {}, dir), h('td', {}, Math.round(a.tr.up * 100) + '%'), h('td', {}, a.cc.flags.length || '–'));
      }))), h('p', { class: 'muted' }, 'Tap a row to open its chart.'));
  };
  sel.onchange = draw; draw();
  const gbtn = h('button', { class: 'btn', onclick: () => { gbtn.remove(); glance(); } }, 'Show all measures at a glance');
  clear(all); all.append(gbtn);   // loads many tables, so it only runs when asked
  return card('3. Trend and forecast', h('div', { class: 'row' }, h('label', { class: 'muted' }, 'Measure '), sel), h('p', { class: 'muted' }, 'Pick a weekly measure to see its trend, the expected next weeks, and any unusual weeks.'), out, all);
}
