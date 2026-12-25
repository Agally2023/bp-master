// KPIs tab: Best Practice monthly scorecard (audit compliance 40%, pond survival 20%, hatch rate 20%, pond/egg efficiency 20%), stars 1 to 5.
import { h, clear, loader } from '../util.js?v=202612251244';
import { model, loadAll, mondayOf, today } from '../contrib.js?v=202612251244';
import { weekly } from '../weekly.js?v=202612251244';
import { updates } from './kpi-updates.js?v=202612251244';
import { updateCard } from '../kpi-update.js?v=202612251244';
import { lineChart } from '../charts.js?v=202612251244';
import { WEIGHTS, BANDS, SAFETY, targetFor, AUDITS, stars, starText, loadCfg, saveCfg, load, compute, scoreMonth, auditDetail, terminalItems, FORCED } from '../kpi.js?v=202612251244';
const NAMES = { audit: 'Audit compliance', survival: 'Pond survival', hatch: 'Hatch rate', eff: 'Pond / egg efficiency' };
const WHY = { audit: 'Audits conducted ÷ audits planned (active audits only)', survival: 'Day-3: fish recounted ÷ fish stocked. Terminal: average 22-day survival per hapa transferred to the lake, as on the Dashboard', hatch: 'Weekly hatch rate (FIFO) from the Weekly report data, averaged over the weeks of the month', eff: 'Weekly egg efficiency (g eggs per m²) from the Weekly report data, averaged over the weeks of the month' };
const mlabel = m => new Date(m + '-01T00:00:00Z').toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const fv = (k, v) => v == null ? '–' : k === 'eff' ? v.toFixed(2) : v.toFixed(1) + '%';
const cls = n => n == null ? '' : n >= 4 ? 'good' : n >= 3 ? '' : 'bad';
export async function render({ view }) {
  const cfg = loadCfg(); let month = null, c = null;
  const top = h('div', {}), body = h('div', {});
  const draw0 = async () => {
    clear(body); body.append(loader('Calculating'));
    try { await load(cfg); } catch (e) { clear(body); body.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    c = compute(cfg); const months = [...new Set([...c.months, ...Object.keys(cfg.manual || {}).filter(m => cfg.manual[m] != null)])].sort().slice(-12); if (!month || !months.includes(month)) month = months.at(-1);
    clear(body);
    try { await loadAll(cfg); body.append(updateCard(cfg)); } catch (e) { body.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Daily and weekly update unavailable: ' + e.message))); }
    if (!months.length) { body.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No monthly data yet. Import the audit and survival files on the Data Entry tab, or tick audits as active below.'))); }
    else {
      const s = scoreMonth(cfg, c, month), sel = h('select', { 'aria-label': 'Month' }, ...months.slice().reverse().map(m => h('option', { value: m }, mlabel(m))));
      sel.value = month; sel.onchange = () => { month = sel.value; draw(); };
      const rows = Object.keys(WEIGHTS).map(k => { const pending = s.v[k] == null; return h('tr', {}, h('td', {}, h('b', {}, NAMES[k]), h('div', { class: 'muted small' }, k === 'audit' && s.manual ? `Entered by management (${s.st.audit} stars). From the audit records: ${s.a.pct == null ? 'no data' : s.a.pct.toFixed(1) + '%'}` : WHY[k])), h('td', {}, WEIGHTS[k] + '%'), h('td', {}, pending ? h('span', { class: 'muted' }, k === 'hatch' || k === 'eff' ? 'Waiting for file' : 'No data') : fv(k, s.v[k])), h('td', {}, k === 'eff' ? s.tg[k].toFixed(2) : s.tg[k].toFixed(1) + '%'), h('td', {}, pending ? '–' : s.pct[k].toFixed(1) + '%'), h('td', { style: 'white-space:nowrap' }, starText(s.st[k])), h('td', {}, pending ? '–' : (s.st[k] * WEIGHTS[k] / s.wsum).toFixed(2) + ' of ' + (5 * WEIGHTS[k] / s.wsum).toFixed(2))); });
      const safe = h('select', { 'aria-label': 'Safety, compliance and integrity incidents', onchange: () => { (cfg.safety ||= {})[month] = safe.value; saveCfg(cfg); draw(); } }, ...SAFETY.map(x => h('option', { value: x[0] }, `${x[1]} (×${x[2]})`))); safe.value = cfg.safety?.[month] || 'none';
      const safetyRow = h('tr', {}, h('td', {}, h('b', {}, 'M1 Safety, compliance, integrity'), h('div', { class: 'muted small' }, 'Multiplier on the overall rating: choose the incident level for the month')), h('td', {}, '×'), h('td', { colspan: 3 }, safe), h('td', {}, s.mult === 1 ? '' : `Overall × ${s.mult}`), h('td', {}, s.base == null ? '–' : s.base.toFixed(2) + ' → ' + s.total.toFixed(2)));
      body.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, 'Scorecard'), h('span', { class: 'sp' }), sel),
        h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, s.total == null ? '–' : s.total.toFixed(1) + ' / 5'), h('div', { class: 'l' }, 'Overall rating, ' + mlabel(month))), h('div', { class: 'kpi' }, h('div', { class: 'v' }, starText(s.total)), h('div', { class: 'l' }, 'Stars')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, s.total == null ? '–' : (s.total / 5 * 100).toFixed(0) + '%'), h('div', { class: 'l' }, 'Of the maximum score'))),
        h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ...['KPI', 'Weight', 'Result', 'Target', 'Result as % of target', 'Rating', 'Points'].map(x => h('th', {}, x)))), h('tbody', {}, ...rows,
          safetyRow, h('tr', {}, h('td', {}, h('b', {}, 'Total')), h('td', {}, '100%'), h('td', {}), h('td', {}), h('td', {}), h('td', {}, starText(s.total)), h('td', {}, s.total == null ? '–' : s.total.toFixed(2) + ' of 5.00'))))),
        s.wsum < 100 ? h('p', { class: 'muted' }, `Scored on the ${s.wsum}% of the weight that has data. KPIs waiting for their file are left out and the rest are scaled up; they count automatically once the data is imported.`) : null));
      const WEEKLY = weekly();
      try { body.append(updates(cfg, WEEKLY)); } catch (e) { body.append(h('p', { class: 'muted' }, 'Daily and weekly updates could not be shown: ' + e.message)); }
      // weekly trend of hatch rate and egg efficiency (Weekly report data sheet)
      const wl = WEEKLY.map(w => String(w.week)), pe = w => w.yield == null ? null : w.yield / w.yieldT * 100, ph = w => w.hatch == null ? null : w.hatch / w.hatchT * 100;
      const slope = ys => { const p = ys.map((y, i) => [i, y]).filter(a => a[1] != null), n = p.length; if (n < 3) return null; const mx = p.reduce((s, a) => s + a[0], 0) / n, my = p.reduce((s, a) => s + a[1], 0) / n, d = p.reduce((s, a) => s + (a[0] - mx) ** 2, 0); return d ? p.reduce((s, a) => s + (a[0] - mx) * (a[1] - my), 0) / d : null; };
      const sh = slope(WEEKLY.map(w => w.hatch == null ? null : w.hatch * 100)), se = slope(WEEKLY.map(w => w.yield)), dir = (v, u) => v == null ? 'not enough weeks' : Math.abs(v) < 0.05 * (u === '%' ? 1 : 0.1) ? 'flat' : v > 0 ? 'rising' : 'falling';
      const f = (v, d) => v == null ? '–' : v.toFixed(d);
      // audit compliance by week: the records, or the management entry for the month (as on the Contribution tab)
      let ac = WEEKLY.map(() => null);
      try {
        await loadAll(cfg); const M = model(cfg, today());
        ac = WEEKLY.map(w => { const st = mondayOf(w.end), mo = new Date(Date.parse(st) + 3 * 864e5).toISOString().slice(0, 7); if (w.comp != null && FORCED[mo] == null) return +w.comp.toFixed(1); const man = cfg.manual?.[mo]; if (man != null) return +Number(man).toFixed(1); const cc = M.compliance({ key: st, s: st, e: w.end }); return cc.pct == null ? null : +cc.pct.toFixed(1); });
      } catch (e) { /* the curve is left empty when the audit records cannot be loaded */ }
      // pond survival: monthly on both bases (the scorecard uses the selected one) and weekly terminal survival, same values as the Dashboard
      { const cT = compute({ ...cfg, basis: 'lake' }), c3 = compute({ ...cfg, basis: 'd3' }), r1 = v => v == null ? null : +v.toFixed(1), ms12 = months, TI = terminalItems(),
          wk = WEEKLY.map(w => { const e = w.end, st = new Date(Date.parse(e) - 6 * 864e5).toISOString().slice(0, 10), l = TI.filter(x => x.d >= st && x.d <= e); return l.length ? +(l.reduce((a, x) => a + x.v, 0) / l.length * 100).toFixed(1) : null; });
        const used = cfg.basis === 'd3' ? 'Day-3 recounts' : 'Transfer to lake (terminal)';
        body.append(h('div', { class: 'card' }, h('h3', {}, 'Pond survival'), h('p', { class: 'muted' }, `The scorecard rates pond survival on: ${used}. Terminal survival is the average 22-day survival of every hapa transferred to the lake, the same figure as the Dashboard; day-3 is fish recounted ÷ fish stocked.`),
          h('div', { class: 'grid2' },
            lineChart({ title: 'Pond survival by month (%)', labels: ms12.map(m => mlabel(m).slice(0, 3)), dashSkipped: true, yTitle: '%', series: [{ name: 'Terminal (22-day)', values: ms12.map(m => r1(cT.surv[m])) }, { name: 'Day-3', values: ms12.map(m => r1(c3.surv[m])) }, { name: 'Target', values: ms12.map(m => +targetFor('survival', m).toFixed(1)) }] }),
            lineChart({ title: 'Terminal survival by week (%)', labelStep: 2, dashSkipped: true, labels: wl, yTitle: '%', series: [{ name: 'Terminal (22-day)', values: wk }, { name: 'Target', values: WEEKLY.map(() => +targetFor('survival', month).toFixed(1)) }] })))); }
      body.append(h('div', { class: 'card' }, h('h3', {}, `Weekly trend: hatch rate, egg efficiency and audit compliance (weeks ${WEEKLY[0].week} to ${WEEKLY.at(-1).week})`), h('p', { class: 'muted' }, 'From the Weekly report data sheet of the KPI Pull file. Each week is rated on its result as a % of target, with the same star bands as the scorecard.'),
        h('div', { class: 'plain' }, `Hatch rate is ${dir(sh, '%')}${sh == null ? '' : ` (${sh >= 0 ? '+' : ''}${sh.toFixed(2)} points a week)`}; egg efficiency is ${dir(se, 'g')}${se == null ? '' : ` (${se >= 0 ? '+' : ''}${se.toFixed(3)} g/m² a week)`}.`),
        h('div', { class: 'grid2' },
          lineChart({ title: 'Hatch rate by week (%)', labelStep: 2, dashSkipped: true, labels: wl, series: [{ name: 'Hatch rate', values: WEEKLY.map(w => w.hatch == null ? null : +(w.hatch * 100).toFixed(1)) }, { name: 'Target', values: WEEKLY.map(w => w.hatchT == null ? null : +(w.hatchT * 100).toFixed(1)) }], yTitle: '%' }),
          lineChart({ title: 'Egg efficiency by week (g eggs/m²)', labelStep: 2, dashSkipped: true, labels: wl, series: [{ name: 'Egg efficiency', values: WEEKLY.map(w => w.yield == null ? null : +w.yield.toFixed(2)) }, { name: 'Target', values: WEEKLY.map(w => w.yieldT) }], yTitle: 'g/m²' }),
          lineChart({ title: 'Audit compliance by week (%)', labelStep: 2, dashSkipped: true, labels: wl, series: [{ name: 'Audit compliance', values: ac }, { name: 'Target', values: WEEKLY.map(() => 100) }], yTitle: '%' })),
        h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Week', 'Week ends', 'Egg efficiency (g/m²)', 'Target', '% of target', 'Rating', 'Hatch rate', 'Target', '% of target', 'Rating'].map(x => h('th', {}, x)))),
          h('tbody', {}, ...WEEKLY.slice().reverse().map(w => h('tr', {}, h('th', {}, String(w.week)), h('td', {}, new Date(w.end + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })), h('td', {}, f(w.yield, 2)), h('td', {}, f(w.yieldT, 2)), h('td', {}, pe(w) == null ? '–' : pe(w).toFixed(0) + '%'), h('td', {}, starText(stars('eff', pe(w)))), h('td', {}, w.hatch == null ? (w.hatchT != null && w.end >= new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10) ? 'Ongoing' : '–') : (w.hatch * 100).toFixed(1) + '%'), h('td', {}, w.hatchT == null ? '–' : (w.hatchT * 100).toFixed(1) + '%'), h('td', {}, ph(w) == null ? '–' : ph(w).toFixed(0) + '%'), h('td', {}, starText(stars('hatch', ph(w)))))))))));
      const lbl = months.map(m => mlabel(m).slice(0, 3)), tot = months.map(m => scoreMonth(cfg, c, m).total);
      body.append(h('div', { class: 'card' }, h('h3', {}, 'Monthly trend'), lineChart({ title: 'Overall rating by month (stars out of 5)', labels: lbl, series: [{ name: 'Overall', values: tot.map(v => v == null ? null : +v.toFixed(2)) }], yTitle: 'Stars', min: 0, max: 5 }),
        h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Month'), ...Object.keys(WEIGHTS).map(k => h('th', {}, NAMES[k])), h('th', {}, 'Overall'))),
          h('tbody', {}, ...months.slice().reverse().map(m => { const x = scoreMonth(cfg, c, m); return h('tr', { style: 'cursor:pointer', onclick: () => { month = m; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, h('td', {}, mlabel(m)), ...Object.keys(WEIGHTS).map(k => h('td', {}, x.v[k] == null ? '–' : fv(k, x.v[k]) + ' (' + x.pct[k].toFixed(0) + '% of target) ', starText(x.st[k]))), h('td', {}, x.total == null ? '–' : x.total.toFixed(1) + ' ', starText(x.total))); }))))));
      const d = auditDetail(cfg, c, month), mv = h('input', { type: 'number', min: 0, max: 150, step: 0.5, value: cfg.manual?.[month] ?? '', placeholder: 'from records', style: 'width:7em', 'aria-label': 'Audit compliance entered by management (%)', onchange: () => { (cfg.manual ||= {})[month] = mv.value === '' ? null : Math.max(0, Number(mv.value)); saveCfg(cfg); draw(); } });
      body.append(h('div', { class: 'card' }, h('h3', {}, 'Audit compliance entered by management, ' + mlabel(month)), h('p', { class: 'muted' }, 'Where the audits were done but the records do not show it, enter the compliance for the month as a percentage of plan. It replaces the figure from the records for this month and is marked "entered by management". Leave it empty to use the records. 4 stars = 105% to 110%; 107.5% is the middle of that band.'),
        h('div', { class: 'row' }, mv, h('span', { class: 'muted' }, '% of plan'), h('span', { class: 'sp' }), h('span', {}, 'Records show: ', h('b', {}, d.pct == null ? 'no data' : d.pct.toFixed(1) + '%'), cfg.manual?.[month] != null ? ' (not used for this month)' : ''))));
      body.append(h('div', { class: 'card' }, h('h3', {}, 'Audit compliance detail, ' + mlabel(month)), h('p', { class: 'muted' }, 'Tick the audits that are active and set how many are expected each month. An audit counts as conducted for each day it was recorded. Compliance = conducted ÷ expected, and above 100% earns the higher stars.'),
        h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ...['Active', 'Audit', 'Expected per month', 'Conducted', 'Compliance'].map(x => h('th', {}, x)))),
          h('tbody', {}, ...d.rows.map(r => { const chk = h('input', { type: 'checkbox', checked: r.active, 'aria-label': 'Active ' + r.label, onchange: () => { cfg.active[r.key] = chk.checked; saveCfg(cfg); draw(); } }), ex = h('input', { type: 'number', min: 0, step: 1, value: r.expected, style: 'width:5em', 'aria-label': 'Expected ' + r.label, onchange: () => { cfg.expected[r.key] = Math.max(0, Number(ex.value) || 0); saveCfg(cfg); draw(); } });
            return h('tr', { style: r.active ? '' : 'opacity:.55' }, h('td', {}, chk), h('td', {}, r.label, h('div', { class: 'muted small' }, r.hold ? 'On hold in part of this month: ' + r.hold + (r.reported ? '; also reported on ' + r.done + ' day(s)' : '') : r.reported ? 'Active: reported on ' + r.done + ' day(s)' : 'No records this month')), h('td', {}, ex), h('td', {}, r.done), h('td', {}, r.active && r.expected ? (r.done / r.expected * 100).toFixed(0) + '%' : '–')); }),
            h('tr', {}, h('td', {}), h('td', {}, h('b', {}, 'All active audits')), h('td', {}, d.exp), h('td', {}, d.done), h('td', {}, h('b', {}, d.pct == null ? '–' : d.pct.toFixed(0) + '%')))))),
        h('p', { class: 'muted' }, 'Expected days come from the Week 50 activity plan (the weekdays each audit is planned, counted for the month, or up to today in the running month). Type a number to override it.')));
    }
    const basis = h('select', { 'aria-label': 'Pond survival basis', onchange: () => { cfg.basis = basis.value; saveCfg(cfg); draw(); } }, h('option', { value: 'd3' }, 'Day-3 recounts'), h('option', { value: 'lake' }, 'Transfer to lake (terminal)')); basis.value = cfg.basis;
    const bandBox = k => h('div', { class: 'evidbox' }, h('b', {}, NAMES[k] + ' (' + WEIGHTS[k] + '%)'), h('table', { class: 't' }, h('tbody', {}, ...BANDS[k].rows.map(r => h('tr', {}, h('td', {}, r[2]), h('td', {}, starText(r[1])))))));
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Rating rules'), h('div', { class: 'row', style: 'margin-bottom:8px' }, h('span', { class: 'muted' }, 'Pond survival is measured from '), basis),
      h('div', { class: 'evidence' }, ...Object.keys(BANDS).map(bandBox)),
      h('p', { class: 'muted' }, 'Every KPI is rated on its result as a percentage of its target (hatch and survival targets come from the Monthly targets sheet, egg yield target 1.7 g/m²). Below the lowest band is rated 1 star. Safety, compliance and integrity multiplies the overall rating: ×1 no incidents, ×0.5 minor, ×0 major. Results are calculated per calendar month from the recorded dates.')));
  };
  let _n = 0; const draw = async () => { await draw0(); if (_n++) document.dispatchEvent(new CustomEvent('bpm:redrawn', { detail: { root: body } })); };
  view.append(h('div', { class: 'card' }, h('h2', {}, 'Best Practice KPIs'), h('p', { class: 'muted' }, 'Monthly departmental scorecard: audit compliance 40%, pond survival 20%, hatch rate 20% and pond/egg efficiency 20%, each rated 1 to 5 stars on its result as a % of target.')), body);
  draw();
}
