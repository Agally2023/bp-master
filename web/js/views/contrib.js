// Contribution tab: how much the weekly Best Practice audits add to the company targets, for a day, week, month or year.
import { h, clear } from '../util.js?v=202612080835';
import { barChart } from '../charts.js?v=202612080835';
import { WEIGHTS, loadCfg } from '../kpi.js?v=202612080835';
import { periods, loadAll, model, mondayOf, today } from '../contrib.js?v=202612080835';
import { SOP_TARGETS, TNAME } from '../targets-data.js?v=202612080835';
import { SOPS } from '../sops-data.js?v=202612080835';
const N = v => v == null ? '–' : Math.round(v).toLocaleString('en-GB'), P = (v, d = 0) => v == null ? '–' : v.toFixed(d) + '%';
const MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const tile = (v, l, sub, cls = '') => h('div', { class: 'kpi' }, h('div', { class: 'v ' + cls }, v), h('div', { class: 'l' }, l), sub ? h('div', { class: 'muted small' }, sub) : null);
const bar = (pct, ok) => h('div', { class: 'cbar' }, h('i', { style: `width:${Math.max(0, Math.min(100, pct || 0))}%;background:${ok ? '#1b9a4a' : (pct || 0) >= 80 ? '#e8a317' : '#d7263d'}` }));
export async function render({ view }) {
  const cfg = loadCfg(); let mode = 'week', idx = null; const body = h('div', {}), T = today();
  const draw = async () => {
    clear(body); body.append(h('div', { class: 'empty' }, 'Calculating…'));
    try { await loadAll(cfg); } catch (e) { clear(body); body.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    const M = model(cfg, T), ps = periods(mode, T); idx = idx == null || idx >= ps.length ? (mode === 'week' ? ps.length - 2 : ps.length - 1) : idx; const p = ps[idx];
    clear(body);
    if (!M.act.length) { body.append(h('div', { class: 'note' }, 'No audits are marked active. Tick them on the KPIs tab (the four core audits are the default).')); return; }
    const c = M.compliance(p), a = M.actual(p), tl = M.target(p, 'lake'), lp = tl && a.lake != null ? a.lake / tl * 100 : null, pts = c.pct == null ? null : c.pct / 100 * WEIGHTS.audit;
    const sr = M.rate(p, 'pond'), hr = M.rate(p, 'hatch');
    const nav = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...MODES.map(([k, l]) => h('button', { class: 'btn ' + (k === mode ? '' : 'sec'), type: 'button', onclick: () => { mode = k; idx = null; draw(); } }, l)), h('span', { class: 'sp' }),
      h('button', { class: 'btn sec', type: 'button', disabled: idx === 0, 'aria-label': 'Earlier', onclick: () => { idx--; draw(); } }, '‹'), h('b', {}, p.label + (p.e >= T && p.s < T && mode !== 'day' ? ' (still running)' : '')), h('button', { class: 'btn sec', type: 'button', disabled: idx === ps.length - 1, 'aria-label': 'Later', onclick: () => { idx++; draw(); } }, '›'));
    body.append(h('div', { class: 'card' }, h('h2', {}, 'How the audits contribute to the company targets'), nav,
      h('div', { class: 'plain' }, h('b', {}, 'In one line: '), `the ${M.act.length} active audits are done once a week. When all of them are done, audit compliance is 100% and that part of the KPI scorecard (${WEIGHTS.audit} of 100 points) is fully earned. Each audit is worth ${M.share.toFixed(0)} points.`)));
    // tiles
    body.append(h('div', { class: 'card' }, h('div', { class: 'kpis' },
      tile(P(c.pct), 'Audit compliance', c.daily ? `${c.done} of ${c.exp} active audits done on this day` : `${c.done} of ${c.exp} audit-weeks done`, c.pct == null ? '' : c.pct >= 100 ? 'good' : c.pct >= 80 ? '' : 'bad'),
      tile(pts == null ? '–' : pts.toFixed(1) + ' / ' + WEIGHTS.audit, 'Scorecard points earned', pts == null ? '' : `${pts.toFixed(1)}% of the whole KPI score`),
      tile(P(lp), 'Stock to lake target reached', tl ? `${N(a.lake)} of ${N(tl)} pcs (target to date)` : 'no target set for this period'),
      tile(a.surv == null ? '–' : P(a.surv * 100, 1), 'Survival to the lake', sr ? `target ${P(sr * 100, 1)} · ${(a.surv * 100 - sr * 100 >= 0 ? '+' : '') + (a.surv * 100 - sr * 100).toFixed(1)} pts` : ''),
      tile(a.hatch == null ? '–' : P(a.hatch * 100, 1), 'Hatch rate', hr ? `target ${P(hr * 100, 1)}` : ''))));
    // each audit's contribution
    body.append(h('div', { class: 'card' }, h('h3', {}, 'What each audit adds'), h('p', { class: 'muted' }, c.daily ? 'Tick = done on this day. Weekly audits can be done on any day of the week.' : 'Done = weeks in this period when the audit was carried out at least once.'),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Audit', 'Share of audit compliance', 'Points of 100', 'Done', 'Points earned', 'Company targets it supports'].map(x => h('th', {}, x)))),
        h('tbody', {}, ...M.act.map(k => { const d = c.per[k] || 0, ex = c.daily ? (c.plan.has(k) ? 1 : 0) : c.weeks, tg = [...new Set(SOPS.filter(s => s.audits.includes(k)).flatMap(s => (SOP_TARGETS[s.id] || []).map(x => TNAME[x[0]])))];
          return h('tr', {}, h('th', {}, M.label(k)), h('td', {}, P(100 / M.act.length, 0)), h('td', {}, M.share.toFixed(1)), h('td', {}, c.daily ? (!c.plan.has(k) ? 'not planned' : d ? '✔' : '✘') : `${d} of ${ex}`), h('td', {}, ex ? (d / ex * M.share).toFixed(1) + ' / ' + M.share.toFixed(1) : '–'), h('td', { class: 'small' }, tg.join(', ') || '–')); }),
          h('tr', {}, h('th', {}, 'All active audits'), h('td', {}, '100%'), h('td', {}, WEIGHTS.audit), h('td', {}, c.daily ? `${c.done} of ${c.exp}` : `${c.done} of ${c.exp}`), h('td', {}, pts == null ? '–' : pts.toFixed(1) + ' / ' + WEIGHTS.audit), h('td', {})))))));
    // week grid heatmap of the last 12 weeks
    const wks = periods('week', T), cell = (ok, fut) => h('td', { class: fut ? '' : ok ? 'good' : 'poor', style: 'text-align:center;min-width:2.2em' }, fut ? '' : ok ? '✔' : '✘');
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Did every audit get done each week? (last 12 weeks)'), h('p', { class: 'muted' }, 'Green = done that week. Red = missed. A column that is all green is a week of 100% compliance.'),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Audit'), ...wks.map(w => h('th', { style: 'font-size:11px' }, w.label.slice(-3))))),
        h('tbody', {}, ...M.act.map(k => h('tr', {}, h('th', {}, M.label(k)), ...wks.map(w => { const cc = M.compliance(w); return cell((cc.per[k] || 0) > 0, w.s > T); }))), h('tr', {}, h('th', {}, 'Compliance'), ...wks.map(w => { const cc = M.compliance(w); return h('td', { style: 'text-align:center;font-weight:700' }, cc.pct == null ? '' : cc.pct.toFixed(0) + '%'); })))))));
    // trend charts for the selected mode
    const cs = ps.map(x => M.compliance(x)), ts = ps.map(x => { const t = M.target(x, 'lake'), ac = M.actual(x).lake; return t && ac != null ? ac / t * 100 : null; });
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Trend'), h('div', { class: 'grid2' },
      barChart({ title: 'Audit compliance (%), 100% earns the full KPI part', labels: ps.map(x => x.label), series: [{ name: 'Compliance %', values: cs.map(x => x.pct == null ? null : Math.round(x.pct)) }], target: 100, max: 110, min: 0, valueLabels: true, unit: '%' }),
      barChart({ title: 'Stock to lake: share of the target reached (%)', labels: ps.map(x => x.label), series: [{ name: 'Target reached %', values: ts.map(v => v == null ? null : Math.round(v)) }], target: 100, min: 0, valueLabels: true, unit: '%' }))));
    // relationship
    const R = M.rel, d = R.fAvg != null && R.pAvg != null ? R.fAvg - R.pAvg : null, enough = R.full.length >= 3 && R.part.length >= 3;
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Do weeks with every audit done do better?'),
      enough ? [h('div', { class: 'kpis' }, tile(P(R.fAvg, 1), `Survival in weeks with all audits done (${R.full.length} weeks)`), tile(P(R.pAvg, 1), `Survival in weeks with audits missed (${R.part.length} weeks)`), tile((d >= 0 ? '+' : '') + d.toFixed(1) + ' pts', 'Difference', R.avgStocked ? `≈ ${N(Math.abs(d) / 100 * R.avgStocked)} fry a week on an average ${N(R.avgStocked)} stocked` : ''), tile(R.r == null ? '–' : R.r.toFixed(2), 'Correlation (−1 to +1)', 'compliance vs survival, by week')),
        barChart({ title: 'Average survival to the lake (%)', labels: ['All audits done', 'Audits missed'], series: [{ name: 'Survival %', values: [R.fAvg, R.pAvg].map(v => Math.round(v * 10) / 10) }], min: 0, valueLabels: true, unit: '%' }),
        h('div', { class: 'plain' }, `Weeks when every active audit was done had ${Math.abs(d).toFixed(1)} points ${d >= 0 ? 'higher' : 'lower'} survival than weeks when some were missed. This shows that the two move together; it does not prove that the audits caused the difference, because other things change from week to week.`)]
        : h('p', { class: 'muted' }, `Not enough weeks yet to compare (needs at least 3 weeks with all audits done and 3 with some missed; now ${R.full.length} and ${R.part.length}). It fills in as weeks of data are added.`)));
    body.append(h('div', { class: 'card' }, h('h3', {}, 'How to read this page'), h('ul', { class: 'small' },
      h('li', {}, 'Audit compliance = audits done ÷ audits expected. Each active audit is expected once a week, so a week is 100% when all are done. A month or year adds up its weeks.'),
      h('li', {}, `Points: audit compliance is ${WEIGHTS.audit}% of the KPI scorecard; with ${M.act.length} audits, each is worth ${M.share.toFixed(1)} points. A daily view shows which audits were done that day.`),
      h('li', {}, 'Target reached = pieces counted at the lake ÷ the monthly target spread evenly over the days (target to date). Rates (survival, hatch) are compared with the month\'s target rate.'),
      h('li', {}, 'Change which audits are active on the KPIs tab; this page follows the same list.'))));
  };
  view.append(body); draw();
}
