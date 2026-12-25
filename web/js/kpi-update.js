// KPIs tab: Daily and Weekly update. One short scoreboard for a chosen day or week (default: yesterday / last completed week),
// the four Best Practice KPIs against target with stars, the change on the previous day/week, and a text version to copy and send.
import { h } from './util.js?v=202612251231';
import { S } from './state.js?v=202612251231';
import { model, loadAll, mondayOf, today } from './contrib.js?v=202612251231';
import { weekly } from './weekly.js?v=202612251231';
import { WEIGHTS, targetFor, stars, starText, terminalItems } from './kpi.js?v=202612251231';
const NAMES = { audit: 'Audit compliance', survival: 'Pond survival', hatch: 'Hatch rate', eff: 'Egg efficiency (g/m²)' };
const D = s => new Date(s + 'T00:00:00Z'), add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lab = s => D(s).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const isoWeek = m => { const d = D(add(m, 3)), y = d.getUTCFullYear(); return Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); };
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const fv = (k, v) => v == null ? '–' : k === 'eff' ? v.toFixed(2) : v.toFixed(1) + '%';

// survival of the pond fish stocked/transferred between s and e, on the basis chosen in the scorecard
function survival(cfg, s, e) {
  if (cfg.basis === 'd3') {
    let a = 0, b = 0; for (const r of S.data.day3_recounts || []) { const d = String(r.recount_date || '').slice(0, 10), x = num(r.recount_pcs), y = num(r.in_fish_no); if (d >= s && d <= e && x > 0 && y > 0) { a += x; b += y; } }
    return b > 0 ? a / b * 100 : null;
  }
  const l = terminalItems().filter(x => x.d >= s && x.d <= e).map(x => x.v * 100); return l.length ? l.reduce((p, q) => p + q, 0) / l.length : null;
}
// all four KPI values for a period {s,e,week?}; hatch and egg efficiency exist per week only, so a day shows its week's figure
function values(cfg, M, p, WK) {
  const mo = add(p.e, -3).slice(0, 7), man = cfg.manual?.[p.week ? mo : p.s.slice(0, 7)], c = M.compliance({ key: p.s, s: p.s, e: p.e });
  const w = WK.find(x => x.end >= p.s && x.end >= p.e - (p.week ? 0 : 6) && x.end <= add(p.e, p.week ? 0 : 6)) || null;
  const wkOf = p.week ? WK.find(x => x.end === p.e) : WK.find(x => x.end >= p.s && add(x.end, -6) <= p.s);
  return { v: { audit: p.week ? (wkOf?.comp != null ? +wkOf.comp.toFixed(1) : man != null ? +Number(man).toFixed(1) : c.pct) : c.pct, survival: survival(cfg, p.s, p.e), hatch: wkOf?.hatch != null ? wkOf.hatch * 100 : null, eff: wkOf?.yield ?? null }, c, wk: wkOf, month: p.week ? mo : p.s.slice(0, 7), w };
}
const rate = (cfg, x) => {
  const pct = {}, st = {}, tg = {}; for (const k of Object.keys(WEIGHTS)) { tg[k] = targetFor(k, x.month); pct[k] = x.v[k] == null ? null : x.v[k] / tg[k] * 100; st[k] = stars(k, pct[k]); }
  const av = Object.keys(st).filter(k => st[k] != null), ws = av.reduce((s, k) => s + WEIGHTS[k], 0);
  return { pct, st, tg, total: ws ? av.reduce((s, k) => s + WEIGHTS[k] * st[k], 0) / ws : null, ws };
};
const arrow = (k, a, b) => { if (a == null || b == null) return h('span', { class: 'muted' }, '–'); const d = a - b, ok = Math.abs(d) < (k === 'eff' ? 0.005 : 0.05); return h('span', { class: ok ? 'muted' : d > 0 ? 'good' : 'bad' }, ok ? '→ same' : (d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(k === 'eff' ? 2 : 1) + (k === 'eff' ? '' : ' pts')); };

export function updateCard(cfg) {
  const T = today(), box = h('div', { class: 'card' }), out = h('div', {});
  let mode = 'week', day = add(T, -1), week = add(mondayOf(T), -7);
  const tab = (m, t) => h('button', { class: 'btn' + (mode === m ? ' on' : ''), 'aria-pressed': String(mode === m), onclick: () => { mode = m; draw(); } }, t);
  // Planned audit completion over the last 6 working days (Monday to Saturday, Sundays skipped, ending today or the last working day): for each audit the days it was
  // planned (activity plan) and the days it was recorded. Each day is taken on its own and summed, so a Sunday never counts as planned.
  const sixDays = end => { const l = []; for (let d = end; l.length < 6; d = add(d, -1)) if ((D(d).getUTCDay() || 7) !== 7) l.push(d); return l.reverse(); };
  const sumDays = (M, days) => { const pe = {}, per = {}, plan = new Set(), assumed = new Set(); let exp = 0, done = 0; for (const d of days) { const c = M.compliance({ s: d, e: d, key: d }); for (const k of c.assumed) assumed.add(k); for (const k of c.plan) { plan.add(k); pe[k] = (pe[k] || 0) + c.pe[k]; per[k] = (per[k] || 0) + c.per[k]; } }
    for (const k of plan) { exp += pe[k]; done += per[k]; } return { plan, assumed, pe, per, exp, done, pct: plan.size ? [...plan].reduce((t, k) => t + per[k] / pe[k], 0) / plan.size * 100 : null }; };
  // newest date an audit was recorded, from the audit files loaded in the app
  const lastOf = k => { const f = S.reg.modules.find(m => m.key === k)?.dateField; if (!f) return null; let m = ''; for (const r of (k === 'day3_recounts' ? S.data[k] : S.kpiDates?.[k]?.rows) || S.data[k] || []) { const d = String(r[f] || '').slice(0, 10); if (d.length === 10 && d > m) m = d; } return m || null; };
  const refresh = btn => async () => { btn.disabled = true; btn.textContent = 'Reading audit files…'; try { S.kpiDates = {}; ['day3_recounts', 'transfer_to_lake', 'weekly_report', 'salt_bath'].forEach(k => S.loaded.delete(k)); await loadAll(cfg); } catch { } draw(); };
  const seven = () => {
    const M = model(cfg, T), days = sixDays(T), c = sumDays(M, days), q = sumDays(M, sixDays(add(days[0], -1))), p = { s: days[0], e: days.at(-1) }, used = [...c.plan];
    const rows = used.map(k => ({ k, pe: c.pe[k], dn: c.per[k], last: lastOf(k), assumed: c.assumed.has(k), pct: c.pe[k] ? c.per[k] / c.pe[k] * 100 : null })).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
    const say = c.pct == null ? 'No planned audits fall in these 6 working days.' : `Audit completion over the last 6 working days is ${c.pct.toFixed(1)}% (${+c.done.toFixed(1)} audit days recorded against ${c.exp} planned)` + (q.pct != null ? `; the 6 working days before were ${q.pct.toFixed(1)}%.` : '.') + (rows.filter(r => r.pct < 100).length ? ` Behind plan: ${rows.filter(r => r.pct < 100).slice(0, 4).map(r => M.label(r.k)).join(', ')}.` : ' Every planned audit is on or above plan.');
    const text = [`BP Master audit completion, last 6 working days, ${lab(p.s)} to ${lab(p.e)}`, ...rows.map(r => `${M.label(r.k)}: ${r.dn} of ${r.pe} planned days (${r.pct == null ? '–' : r.pct.toFixed(0) + '%'})`), say].join('\n');
    const copy = h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { prompt('Copy this update', text); } } }, 'Copy as text');
    const rf = h('button', { class: 'btn' }, 'Refresh from audit files'); rf.onclick = refresh(rf);
    out.replaceChildren(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:6px 0' }, tab('day', 'Daily'), tab('week', 'Weekly'), tab('seven', 'Last 6 working days'), h('span', { class: 'sp' }), rf, copy),
      h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, c.pct == null ? '–' : c.pct.toFixed(1) + '%'), h('div', { class: 'l' }, 'Audit completion, ' + lab(p.s).slice(0, -5) + ' to ' + lab(p.e).slice(0, -5))), h('div', { class: 'kpi' }, h('div', { class: 'v' }, `${+c.done.toFixed(1)} / ${c.exp}`), h('div', { class: 'l' }, 'Audit days recorded / planned'))),
      h('div', { class: 'plain' }, say),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ...['Audit', 'Planned days', 'Recorded days', 'Completion', 'Last recorded'].map(x => h('th', {}, x)))), h('tbody', {}, ...rows.map(r => h('tr', {}, h('td', {}, M.label(r.k)), h('td', {}, String(r.pe)), h('td', {}, r.assumed ? 'None in the files' : String(r.dn)), h('td', { class: r.pct != null && r.pct < 100 ? 'bad' : 'good' }, r.pct == null ? '–' : r.pct.toFixed(0) + '%' + (r.assumed ? ' (4 stars assumed)' : '')), h('td', { class: 'muted' }, r.last ? lab(r.last).slice(0, -5) : 'No record')))))));
  };
  const draw0 = () => {
    if (mode === 'seven') return seven();
    const M = model(cfg, T), WK = weekly(), p = mode === 'day' ? { s: day, e: day } : { s: week, e: add(week, 6), week: true }, q = mode === 'day' ? { s: add(day, -1), e: add(day, -1) } : { s: add(week, -7), e: add(week, -1), week: true };
    const A = values(cfg, M, p, WK), B = values(cfg, M, q, WK), RA = rate(cfg, A), RB = rate(cfg, B), title = mode === 'day' ? lab(day) : `Week ${isoWeek(week)}, ${lab(week)} to ${lab(add(week, 6))}`, prev = mode === 'day' ? 'previous day' : 'previous week';
    const wkOnly = k => mode === 'day' && (k === 'hatch' || k === 'eff');
    const rows = Object.keys(WEIGHTS).map(k => h('tr', {}, h('td', {}, h('b', {}, NAMES[k]), wkOnly(k) ? h('div', { class: 'muted small' }, 'Weekly figure (the week this day falls in)') : k === 'audit' && mode === 'day' ? h('div', { class: 'muted small' }, `${A.c.done} of ${A.c.exp} planned audits recorded`) : null),
      h('td', {}, A.v[k] == null ? h('span', { class: 'muted' }, k === 'hatch' && mode === 'week' ? 'Ongoing / no data' : 'No data') : fv(k, A.v[k])), h('td', {}, k === 'eff' ? RA.tg[k].toFixed(2) : RA.tg[k].toFixed(1) + '%'),
      h('td', {}, RA.pct[k] == null ? '–' : RA.pct[k].toFixed(0) + '%'), h('td', { style: 'white-space:nowrap' }, starText(RA.st[k])), h('td', {}, wkOnly(k) ? h('span', { class: 'muted' }, '–') : arrow(k, A.v[k], B.v[k]))));
    const have = Object.keys(WEIGHTS).filter(k => A.v[k] != null), miss = Object.keys(WEIGHTS).filter(k => A.v[k] == null).map(k => NAMES[k].toLowerCase());
    const say = RA.total == null ? 'No KPI data is recorded for this period yet.' : `${mode === 'day' ? 'The day' : 'The week'} rates ${RA.total.toFixed(1)} of 5` + (RB.total != null ? ` (${RB.total.toFixed(1)} the ${prev})` : '') + `, on ${have.length} of 4 KPIs` + (miss.length ? `; waiting for ${miss.join(', ')}.` : '.');
    const text = [`BP Master KPI update, ${title}`, ...Object.keys(WEIGHTS).map(k => `${NAMES[k]}: ${fv(k, A.v[k])} (target ${k === 'eff' ? RA.tg[k].toFixed(2) : RA.tg[k].toFixed(1) + '%'}${RA.st[k] ? ', ' + RA.st[k] + ' stars' : ''})`), say].join('\n');
    const copy = h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { prompt('Copy this update', text); } } }, 'Copy as text');
    const WS = []; for (let i = 0; i < 12; i++) WS.push(add(mondayOf(T), -7 * i));
    const pick = mode === 'day' ? h('input', { type: 'date', max: T, value: day, 'aria-label': 'Day', onchange: e => { if (e.target.value) { day = e.target.value; draw(); } } })
      : h('select', { 'aria-label': 'Week', onchange: e => { week = e.target.value; draw(); } }, ...WS.map(m => h('option', { value: m, selected: m === week }, `Week ${isoWeek(m)}: ${lab(m).slice(5)} to ${lab(add(m, 6)).slice(5)}`)));
    out.replaceChildren(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:6px 0' }, tab('day', 'Daily'), tab('week', 'Weekly'), tab('seven', 'Last 6 working days'), pick, h('span', { class: 'sp' }), copy),
      h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, RA.total == null ? '–' : RA.total.toFixed(1) + ' / 5'), h('div', { class: 'l' }, mode === 'day' ? 'Day rating' : 'Week rating')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, starText(RA.total)), h('div', { class: 'l' }, title))),
      h('div', { class: 'plain' }, say),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ...['KPI', 'Result', 'Target', '% of target', 'Rating', 'Change on ' + prev].map(x => h('th', {}, x)))), h('tbody', {}, ...rows))));
  };
  let _n = 0; const draw = () => { draw0(); if (_n++) document.dispatchEvent(new CustomEvent('bpm:redrawn', { detail: { root: out } })); };
  box.append(h('h2', {}, 'Daily and weekly update'), h('p', { class: 'muted' }, 'The four Best Practice KPIs for one day or one week, against target, with the change on the previous period. Hatch rate and egg efficiency are weekly measures, so a day shows its week’s figure.'), out);
  draw(); return box;
}
