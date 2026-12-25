// KPIs tab: Daily update and Weekly update. Same KPIs, targets and star bands as the monthly scorecard, taken for one day or one Monday-to-Sunday week.
import { h, clear } from '../util.js?v=202612251234';
import { S } from '../state.js?v=202612251234';
import { mondayOf, today } from '../contrib.js?v=202612251234';
import { lineChart } from '../charts.js?v=202612251234';
import { AUDITS, plannedOn, targetFor, stars, starText, terminalItems } from '../kpi.js?v=202612251234';
const iso = d => d.toISOString().slice(0, 10), add = (s, n) => iso(new Date(Date.parse(s) + n * 864e5)), wd = s => new Date(s + 'T00:00:00Z').getUTCDay() || 7;
const dfield = k => S.reg.modules.find(m => m.key === k)?.dateField, lab = k => S.reg.modules.find(m => m.key === k)?.label || k;
const fnum = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const DN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dl = s => `${DN[wd(s)]} ${+s.slice(8)} ${MN[+s.slice(5, 7) - 1]}`;
const NAMES = { audit: 'Audit compliance', survival: 'Pond survival (terminal, 22-day)', d3: 'Day-3 survival', hatch: 'Hatch rate', eff: 'Pond / egg efficiency (g/m²)' };

function index(cfg, WEEKLY) {
  const au = {}; for (const [k] of AUDITS) { if (!cfg.active[k]) continue; const f = dfield(k); if (!f) continue; const rows = (k === 'day3_recounts' ? S.data[k] : S.kpiDates?.[k]?.rows) || S.data[k] || [], st = new Set(); for (const r of rows) if (r[f]) st.add(String(r[f]).slice(0, 10)); au[k] = st; }
  const TI = terminalItems().map(x => ({ d: x.d, v: x.v * 100 })), d3 = [], hr = [];
  for (const r of S.data.day3_recounts || []) { const d = String(r.recount_date || '').slice(0, 10), a = fnum(r.recount_pcs), b = fnum(r.in_fish_no); if (d.length === 10 && a > 0 && b > 0) d3.push({ d, a, b }); }
  for (const r of S.data.transfer_to_lake || []) { const d = String(r.date_stocked_to_lake || '').slice(0, 10), v = fnum(r.hatch_rate); if (d.length === 10 && v > 0) hr.push({ d, v: v <= 1.5 ? v * 100 : v }); }
  const wk = Object.fromEntries(WEEKLY.map(w => [mondayOf(w.end), w])), T = today();
  // figures for [s, e] (inclusive); weekly = true uses the Weekly report data for hatch rate and egg efficiency
  const stats = (s, e, weekly) => {
    const last = e < T ? e : T, inR = d => d >= s && d <= e, rows = [];
    for (const [k] of AUDITS) { if (!au[k]) continue; let exp = 0; for (let d = s; d <= last; d = add(d, 1)) if (plannedOn(k, wd(d), d)) exp++; let done = 0; for (const d of au[k]) if (inR(d) && d <= T) done++; if (exp || done) rows.push({ k, exp, done }); }
    const act = rows.filter(r => r.exp > 0), ex = act.reduce((a, r) => a + r.exp, 0), dn = act.reduce((a, r) => a + r.done, 0);
    const t = TI.filter(x => inR(x.d)), a3 = d3.filter(x => inR(x.d)), h1 = hr.filter(x => inR(x.d)), w = weekly ? wk[s] : null;
    let hatch = null, hn = h1.length, hsrc = 'transfers to the lake'; if (w?.hatch != null) { hatch = w.hatch * 100; hn = null; hsrc = 'Weekly report (FIFO)'; } else if (h1.length) hatch = mean(h1.map(x => x.v));
    return { rows, audit: ex ? dn / ex * 100 : null, ex, dn, surv: t.length ? mean(t.map(x => x.v)) : null, sn: t.length, d3: a3.length ? a3.reduce((x, y) => x + y.a, 0) / a3.reduce((x, y) => x + y.b, 0) * 100 : null, d3n: a3.length, hatch, hn, hsrc, eff: w?.yield ?? null, effT: w?.yieldT ?? null };
  };
  return { stats, au };
}
const fm = (k, v) => v == null ? '–' : k === 'eff' ? v.toFixed(2) : v.toFixed(1) + '%';
function kpiTable(x, p, month, weekly) {
  const defs = [['audit', x.audit, p.audit, `${x.dn} of ${x.ex} planned audits recorded`, 'audit'], ['survival', x.surv, p.surv, x.sn ? `${x.sn} hapa${x.sn > 1 ? 's' : ''} transferred to the lake` : 'no hapas transferred', 'survival'], ['d3', x.d3, p.d3, x.d3n ? `${x.d3n} day-3 recount${x.d3n > 1 ? 's' : ''}` : 'no recounts', 'survival'],
    ['hatch', x.hatch, p.hatch, x.hn ? `${x.hn} transfer${x.hn > 1 ? 's' : ''}` : x.hsrc, 'hatch']];
  if (weekly) defs.push(['eff', x.eff, p.eff, 'Weekly report data', 'eff']);
  const rows = defs.map(([k, v, pv, note, band]) => {
    const tg = k === 'eff' ? (x.effT ?? targetFor('eff', month)) : targetFor(band, month), pct = v == null ? null : v / tg * 100, dlt = v != null && pv != null ? v - pv : null;
    return h('tr', {}, h('td', {}, h('b', {}, NAMES[k]), h('div', { class: 'muted small' }, note)), h('td', {}, v == null ? h('span', { class: 'muted' }, 'No data') : fm(k, v)), h('td', {}, k === 'eff' ? tg.toFixed(2) : tg.toFixed(1) + '%'), h('td', {}, pct == null ? '–' : pct.toFixed(0) + '%'),
      h('td', { style: 'white-space:nowrap' }, starText(pct == null ? null : stars(band, pct))), h('td', { class: dlt == null ? '' : dlt >= 0 ? 'up' : 'down' }, dlt == null ? '–' : (dlt >= 0 ? '▲ +' : '▼ ') + (k === 'eff' ? dlt.toFixed(2) : dlt.toFixed(1))));
  });
  return h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['KPI', 'Result', 'Target', '% of target', 'Rating', weekly ? 'vs last week' : 'vs previous day'].map(c => h('th', {}, c)))), h('tbody', {}, ...rows)));
}
export function updates(cfg, WEEKLY) {
  const I = index(cfg, WEEKLY), T = today(), wrap = h('div', {});
  let day = T, ws = mondayOf(T);
  // ---- daily
  const dBox = h('div', {}), dIn = h('input', { type: 'date', max: T, 'aria-label': 'Day', style: 'width:auto' });
  const drawDay = () => {
    dIn.value = day; clear(dBox); const x = I.stats(day, day), p = I.stats(add(day, -1), add(day, -1)), m = day.slice(0, 7), future = day > T;
    const missed = x.rows.filter(r => r.exp > 0 && r.done === 0).map(r => lab(r.k));
    const days = Array.from({ length: 14 }, (_, i) => add(day, i - 13)), st = days.map(d => I.stats(d, d)), r1 = v => v == null ? null : +v.toFixed(1);
    dBox.append(future ? h('p', { class: 'muted' }, 'This day has not happened yet.') : h('div', {},
      h('div', { class: 'plain' }, x.audit == null ? `No audits were planned for ${dl(day)}.` : `${dl(day)}: ${x.dn} of ${x.ex} planned audits recorded (${x.audit.toFixed(0)}%).` + (day === T ? ' Today is still running, so this updates as records come in.' : ''), missed.length ? ` Not recorded: ${missed.join(', ')}.` : x.ex ? ' Every planned audit has a record.' : ''),
      kpiTable(x, p, m, false),
      h('div', { class: 'grid2' }, lineChart({ title: 'Audit compliance, last 14 days (%)', labels: days.map(d => d.slice(5)), series: [{ name: 'Audit compliance', values: st.map(s => r1(s.audit)) }, { name: 'Target', values: days.map(() => 100) }], yTitle: '%' }),
        lineChart({ title: 'Survival, last 14 days (%)', labels: days.map(d => d.slice(5)), series: [{ name: 'Terminal (22-day)', values: st.map(s => r1(s.surv)) }, { name: 'Day-3', values: st.map(s => r1(s.d3)) }, { name: 'Target', values: days.map(() => +targetFor('survival', m).toFixed(1)) }], yTitle: '%' }))));
  };
  const step = n => { const d = add(day, n); if (d <= T) { day = d; drawDay(); } };
  dIn.onchange = () => { if (dIn.value) { day = dIn.value > T ? T : dIn.value; drawDay(); } };
  wrap.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'Daily update'), h('span', { class: 'sp' }), h('button', { class: 'btn sec', onclick: () => step(-1), 'aria-label': 'Previous day' }, '◀'), dIn, h('button', { class: 'btn sec', onclick: () => step(1), 'aria-label': 'Next day' }, '▶'), h('button', { class: 'btn sec', onclick: () => { day = T; drawDay(); } }, 'Today'), h('button', { class: 'btn sec', onclick: () => { day = add(T, -1); drawDay(); } }, 'Yesterday')),
    h('p', { class: 'muted' }, 'Audits recorded that day against the audits planned for that weekday, survival of the hapas transferred to the lake and recounted that day, and the hatch rate of that day\'s transfers. Egg efficiency is reported weekly.'), dBox));
  // ---- weekly
  const wBox = h('div', {}), wSel = h('select', { 'aria-label': 'Week', style: 'width:auto;max-width:100%' });
  const weeks = Array.from({ length: 16 }, (_, i) => add(mondayOf(T), -7 * i)); weeks.forEach(s => wSel.append(h('option', { value: s }, `${dl(s)} to ${dl(add(s, 6))}${s === mondayOf(T) ? ' (this week)' : ''}`))); 
  const drawWeek = () => {
    wSel.value = ws; clear(wBox); const e = add(ws, 6), x = I.stats(ws, e, true), p = I.stats(add(ws, -7), add(ws, -1), true), m = add(ws, 3).slice(0, 7);
    const gaps = x.rows.filter(r => r.exp > 0 && r.done < r.exp).sort((a, b) => (b.exp - b.done) - (a.exp - a.done));
    const hist = weeks.slice(0, 8).map(s => ({ s, x: I.stats(s, add(s, 6), true) })), f = (v, d = 1) => v == null ? '–' : v.toFixed(d);
    wBox.append(h('div', { class: 'plain' }, x.audit == null ? 'No audits planned yet for this week.' : `Week ${dl(ws)} to ${dl(e)}: ${x.dn} of ${x.ex} planned audits recorded (${x.audit.toFixed(0)}%)` + (e >= T ? ', the week is still running.' : '.') + (gaps.length ? ` Furthest behind: ${gaps.slice(0, 3).map(r => `${lab(r.k)} (${r.done}/${r.exp})`).join(', ')}.` : ' Every planned audit has been recorded.')),
      kpiTable(x, p, m, true),
      h('details', {}, h('summary', {}, `Audits behind plan this week (${gaps.length})`), gaps.length ? h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Audit', 'Planned', 'Recorded', 'Compliance'].map(c => h('th', {}, c)))), h('tbody', {}, ...gaps.map(r => h('tr', {}, h('td', {}, lab(r.k)), h('td', {}, r.exp), h('td', {}, r.done), h('td', {}, (r.done / r.exp * 100).toFixed(0) + '%')))))) : h('p', { class: 'muted' }, 'None.')),
      h('h4', {}, 'Last 8 weeks'), h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Week starting', 'Audit compliance', 'Terminal survival', 'Day-3 survival', 'Hatch rate', 'Egg efficiency (g/m²)'].map(c => h('th', {}, c)))),
        h('tbody', {}, ...hist.map(({ s, x: y }) => h('tr', { style: 'cursor:pointer', onclick: () => { ws = s; drawWeek(); } }, h('td', {}, dl(s)), h('td', {}, f(y.audit, 0) + (y.audit == null ? '' : '%')), h('td', {}, f(y.surv) + (y.surv == null ? '' : '%')), h('td', {}, f(y.d3) + (y.d3 == null ? '' : '%')), h('td', {}, f(y.hatch) + (y.hatch == null ? '' : '%')), h('td', {}, f(y.eff, 2))))))));
  };
  wSel.onchange = () => { ws = wSel.value; drawWeek(); };
  wrap.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'Weekly update'), h('span', { class: 'sp' }), wSel),
    h('p', { class: 'muted' }, 'Monday to Sunday. Audit compliance is audits recorded ÷ audits planned in the Week 50 activity plan (up to today in the running week). Hatch rate and egg efficiency come from the Weekly report data; click a week below to open it.'), wBox));
  drawDay(); drawWeek(); return wrap;
}
