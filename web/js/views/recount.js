import { h, clear, toast } from '../util.js?v=202611291011';
import { db } from '../db.js?v=202611291011';
import { S, ensure } from '../state.js?v=202611291011';
import { recountMonths, recountTerminal, monthLabel, terminalByMonth, pondsByMonth } from '../recount.js?v=202611291011';
import { lineChart, barChart } from '../charts.js?v=202611291011';
import { chartEl, specOf, statKey } from './statistics.js?v=202611291011';
const KEYS = ['day3_recounts', 'transfer_to_lake', 'salt_bath'];
const ID = 'recount_terminal';
const scrollChart = (charts, title) => h('div', { style: 'overflow-x:auto' }, ...charts.flatMap(c => { const e = chartEl({ ...c, title: c.cap || title }); if (c.w && c.w > 520) e.style.minWidth = c.w + 'px'; return [c.cap ? h('h3', { style: 'margin:12px 0 2px' }, c.cap) : null, e, c.note ? h('p', { class: 'note', style: 'margin:2px 0 8px' }, c.note) : null]; }));   // wide graphs scroll sideways so every unit stays readable
// One card: month picker, KPI chips, one graph (day-3 vs terminal survival per hapa) and an editable comment.
// In the Reports tab (R given) the comment is saved with the report and the graph goes on the PowerPoint (ticked by default).
export async function recountCard({ y, R = null, canEdit = false, locked = false }) {
  const raw = await ensure(KEYS, y - 1, false), months = recountMonths(raw), box = h('div', { class: 'card' }), editable = R && canEdit && !locked;
  const sel = h('select', { 'aria-label': 'Month' }, ...(R ? [] : [h('option', { value: 'ALL' }, 'All months (a graph for each)')]), ...months.map(m => h('option', { value: m }, monthLabel(m))));
  const key = statKey(ID), saved = () => (R?.sections || []).find(s => s.section_key === key);
  const stored = (S.recountMonth && months.includes(S.recountMonth)) ? S.recountMonth : (saved()?.payload?.ym && months.includes(saved().payload.ym) ? saved().payload.ym : months[0]);
  if (stored) sel.value = stored;
  const body = h('div', {});
  box.append(h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Day-3 recount vs terminal survival (by month of transfer to the lake)'), h('span', { class: 'sp' }), months.length ? h('label', { class: 'muted' }, 'Month ', sel) : null), body);
  const draw = async () => {
    clear(body); if (!months.length) { body.append(h('p', { class: 'muted' }, 'No hapas can be matched yet. Import the 3-Day Pond Survival file and the VF Hatchery Masterfile (Fingerling Transfer Worksheet tab, saved as .xlsx).')); return; }
    if (sel.value === 'ALL') { for (const m of months) { const x = recountTerminal(raw, m); body.append(h('h3', { style: 'margin:14px 0 4px' }, monthLabel(m)), h('div', { class: 'statchips' }, h('span', { class: 'chip' }, 'n = ' + (x.n ?? '–')), ...x.stats.map(([k, v]) => h('span', { class: 'chip' }, h('b', {}, k + ': '), String(v)))), x.charts ? scrollChart(x.charts, x.title) : h('p', { class: 'muted' }, x.comment)); } return; }
    const ym = sel.value; S.recountMonth = ym; const a = recountTerminal(raw, ym), sv = saved(), useSaved = sv && sv.payload?.ym === ym;
    const text = h('textarea', { rows: 4, disabled: !editable, 'aria-label': 'Comment' }); text.value = useSaved && sv.comment ? sv.comment : a.comment;
    const inc = R ? h('input', { type: 'checkbox', checked: sv ? sv.include !== false : true, disabled: !editable }) : null;
    const save = async () => { try { await db.saveSection(R.report.id, key, { include: inc.checked, comment: text.value, payload: inc.checked ? { ...specOf(a, text.value), ym } : { ym } }); const rec = { section_key: key, include: inc.checked, comment: text.value, payload: { ym } }; const i = R.sections.findIndex(s => s.section_key === key); i < 0 ? R.sections.push(rec) : R.sections[i] = rec; } catch (e) { toast('Could not save: ' + e.message, true); } };
    let t; if (editable) { inc.onchange = save; text.oninput = () => { clearTimeout(t); t = setTimeout(save, 800); }; if (!sv) save(); }   // reports include it automatically; untick to leave it out
    body.append(h('p', { class: 'muted' }, 'Objective: ' + a.objective), h('div', { class: 'statchips' }, h('span', { class: 'chip' }, 'n = ' + (a.n ?? '–')), ...a.stats.map(([k, v]) => h('span', { class: 'chip' }, h('b', {}, k + ': '), String(v)))),
      a.charts ? scrollChart(a.charts, a.title) : null,   // one graph with the day-3 and terminal survival curves
      a.table ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...a.table.head.map(x => h('th', {}, x)))), h('tbody', {}, ...a.table.rows.map(r => h('tr', {}, ...r.map(v => h('td', {}, String(v ?? '–'))))))) : null,
      R ? h('label', { class: 'f' }, 'Comment (editable)', text) : h('div', { class: 'note' }, a.comment),
      inc ? h('label', { class: 'muted' }, inc, ' on the PowerPoint (graph, comment and table)') : null);
  };
  sel.onchange = draw; await draw(); return box;
}

// Average terminal (22-day) survival per month (dashboard)
export async function terminalTrendCard({ y }) {
  const raw = await ensure(['transfer_to_lake'], y - 1, false), t = terminalByMonth(raw), box = h('div', { class: 'card' });
  box.append(h('h2', { style: 'margin:0 0 6px' }, 'Average terminal (22-day) survival per month'));
  if (!t.length) { box.append(h('p', { class: 'muted' }, 'No terminal survival yet. Import the VF Hatchery Masterfile (Fingerling Transfer Worksheet tab).')); return box; }
  const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], lab = ym => MS[+ym.slice(5) - 1] + ' ' + ym.slice(2, 4);
  box.append(lineChart({ labels: t.map(x => lab(x.ym)), series: [{ name: 'Average terminal survival', values: t.map(x => x.avg), color: '#0E812E' }], xTitle: 'Month of transfer to the lake', yTitle: 'Average 22-day survival (%)', min: 0, max: 1, fmt: v => (v * 100).toFixed(0) + '%', valueLabels: true, maxLabels: 36, joinGaps: true }),
    h('div', { class: 'note' }, 'Each point is the average terminal survival of the hapas transferred in that month (' + t.reduce((a, x) => a + x.n, 0) + ' hapas, survival above 100% excluded). Source: VF Hatchery Masterfile, Fingerling Transfer Worksheet tab.'));
  return box;
}

// Pond performance at terminal survival, one month at a time (dashboard): month picker, KPIs, one bar per pond
export async function pondMonthCard({ y }) {
  const raw = await ensure(['transfer_to_lake', 'salt_bath'], y - 1, false), by = pondsByMonth(raw), months = [...by.keys()].sort().reverse(), box = h('div', { class: 'card' });
  const sel = h('select', { 'aria-label': 'Month' }, ...(R ? [] : [h('option', { value: 'ALL' }, 'All months (a graph for each)')]), ...months.map(m => h('option', { value: m }, monthLabel(m))));
  box.append(h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Pond performance at terminal survival (22 days), by month'), h('span', { class: 'sp' }), months.length ? h('label', { class: 'muted' }, 'Month ', sel) : null));
  const body = h('div', {}); box.append(body);
  if (!months.length) { body.append(h('p', { class: 'muted' }, 'No terminal survival yet. Import the VF Hatchery Masterfile (Fingerling Transfer Worksheet tab).')); return box; }
  const pc = v => (v * 100).toFixed(1) + '%';
  const draw = () => {
    clear(body); const rs = by.get(sel.value), g = new Map(); for (const r of rs) (g.get(r.pond) || g.set(r.pond, []).get(r.pond)).push(r.v);
    const ponds = [...g].map(([pond, v]) => ({ pond, n: v.length, mean: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => b.mean - a.mean), all = rs.map(r => r.v), mean = all.reduce((a, b) => a + b, 0) / all.length, fromBath = rs.filter(r => r.via !== 'Masterfile').length;
    body.append(h('div', { class: 'kpis' }, h('div', { class: 'kpi green' }, h('div', { class: 'v' }, pc(mean)), h('div', { class: 'l' }, 'Mean terminal survival')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, ponds[0].pond + ' ' + pc(ponds[0].mean)), h('div', { class: 'l' }, 'Best pond')), h('div', { class: 'kpi red' }, h('div', { class: 'v' }, ponds.at(-1).pond + ' ' + pc(ponds.at(-1).mean)), h('div', { class: 'l' }, 'Lowest pond')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(all.length)), h('div', { class: 'l' }, 'Hapas transferred'))),
      barChart({ labels: ponds.map(x => `${x.pond} (${x.n})`), series: [{ name: 'Mean terminal survival', values: ponds.map(x => x.mean), color: '#0E812E' }], xTitle: 'Pond (hapas)', yTitle: 'Terminal survival (%)', fmt: v => (v * 100).toFixed(0) + '%', min: 0, valueLabels: true, maxLabels: 40 }),
      h('div', { class: 'note' }, `${monthLabel(sel.value)}: hapas transferred to the lake in the month, survival above 100% excluded. Source: VF Hatchery Masterfile, Fingerling Transfer Worksheet tab${fromBath ? `; ${fromBath} hapa(s) taken from the salt-bath file because the Masterfile does not have them yet` : ''}.`));
  };
  sel.onchange = draw; draw(); return box;
}
