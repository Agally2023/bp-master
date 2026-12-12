// AQUALAB: practical actions for the company, worked out live from the regression models (drivers, lags, effects, projections) and the recent weekly data.
import { h, clear, loader } from '../util.js?v=202612121357';
import { S } from '../state.js?v=202612121357';
import { load, project, SERIES, fmtOf, labelOf } from '../regress.js?v=202612121357';
import { targetFor } from '../kpi.js?v=202612121357';
const avg = a => a.reduce((s, x) => s + x, 0) / (a.length || 1), sdv = a => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); };
const GOOD = { stk: -1, tv: -1, para: -1, delay: -1, ws: 1, d3: 1, hatch: 1, egg: 1, surv: 1, term: 1 };
const LEVEL = { act: ['Act now', '#b3261e'], watch: ['Watch', '#b26a00'], ok: ['On track', '#0b7a2a'], plan: ['Plan with it', '#1f5fbf'], info: ['Record more', '#6b4aa5'] }, ORDER = { act: 0, watch: 1, info: 2, plan: 3, ok: 4 };
// last 4 weeks against the weeks before; z is signed so that negative = moving the wrong way
function state(id) {
  const m = [...SERIES[id].get()].sort((a, b) => a[0] - b[0]).slice(-52), v = m.map(x => x[1]); if (v.length < 10) return null;
  const rec = v.slice(-4), base = v.slice(0, -4), z = (avg(rec) - avg(base)) / (sdv(base) || 1e-9) * GOOD[id];
  return { recent: avg(rec), base: avg(base), z, wk: labelOf(m.at(-1)[0]), level: z <= -1 ? 'act' : z < -0.4 ? 'watch' : 'ok' };
}
const fv = id => SERIES[id].pct ? v => (v * 100).toFixed(1) + '%' : fmtOf(SERIES[id]);
const sline = id => { const s = state(id); return s ? `${SERIES[id].label}: last 4 weeks ${fv(id)(s.recent)} against ${fv(id)(s.base)} in the earlier weeks (to ${s.wk}). ${s.level === 'act' ? 'Moving the wrong way.' : s.level === 'watch' ? 'Slightly worse.' : 'Steady or better.'}` : null; };
// what one unit of a driver does to an outcome, from the fitted model (null when the driver was not kept in the model)
const STEP = { ws: 0.01 }, UN = { pcs: 'pieces', days: 'days', pts: 'points' }, lc = t => t.replace(/^./, c => c.toLowerCase());
const evidence = p => p < 0.01 ? 'strong evidence' : p < 0.05 ? 'good evidence' : 'weak evidence';
function effect(p, id) {
  const d = p?.model?.drivers?.find(q => q.id === id); if (!d) return null; const st = d.pct ? 0.01 : STEP[id] ?? (d.unit === 'pcs' ? 1000 : 1), dy = d.b * st, o = p.meta, mag = o.pct ? Math.abs(dy * 100).toFixed(1) + ' points' : fmtOf(o)(Math.abs(dy)) + (o.unit === 'pcs' ? ' pieces' : '');
  const what = d.pct ? '1 point' : id === 'ws' ? '0.01 (about 1 point)' : d.unit === 'pcs' ? '1,000 pieces' : '1 ' + (d.unit === 'days' ? 'day' : d.unit);
  return `When ${lc(d.label)} is higher by ${what}, ${lc(o.label)} is ${dy >= 0 ? 'higher' : 'lower'} by ${mag}, ${d.lag === 0 ? 'in the same week' : d.lag + ' week' + (d.lag > 1 ? 's' : '') + ' later'} (${evidence(d.p)}).`;
}
const notKept = (p, id) => p?.model?.drivers && !p.model.drivers.some(q => q.id === id) ? `${SERIES[id].label} is not a measured driver of ${lc(p.meta.label)} at the moment, so the action below is good practice, not a measured effect.` : null;
const worst = l => l.filter(Boolean).sort((a, b) => ORDER[a] - ORDER[b])[0] || 'ok';
const fcLine = (p, n, f) => p && !p.short ? p.fc.slice(0, n).map((v, i) => `${p.labels[p.actual.length - p.H + i]} ${f(v)}`).join(', ') : null;
const nowMonth = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7);

function dataQuality() {
  const cut = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10), n = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null;
  const d3 = (S.data.day3_recounts || []).filter(r => String(r.recount_date || '') >= cut && n(r.survival) != null), tl = (S.data.transfer_to_lake || []).filter(r => String(r.date_stocked_to_lake || '') >= cut && n(r.survival) != null);
  const a = d3.filter(r => +r.survival > 1.0), b = tl.filter(r => +r.survival > 1.0);
  return { d3: d3.length, d3o: a.length, tl: tl.length, tlo: b.length, max: Math.max(0, ...d3.map(r => +r.survival)) };
}
function build() {
  const P = Object.fromEntries(['hatch', 'd3', 'term', 'surv', 'pond', 'lake', 'kg'].map(id => [id, project(id, 6)])), ok = id => P[id] && !P[id].short;
  const C = [], add = (n, title, level, facts, acts, why, groups = [], measure = '') => C.push({ n, title, level, facts: facts.filter(Boolean), acts, why, groups, measure });
  // 1. stocking accuracy and fry transfer temperature (day-3 survival)
  add(1, 'Make stocking counts and transfer temperature accurate', worst([state('stk')?.level, state('tv')?.level, state('d3')?.level]),
    [sline('stk'), effect(P.d3, 'stk') || notKept(P.d3, 'stk'), sline('tv'), effect(P.d3, 'tv') || notKept(P.d3, 'tv'), sline('d3')],
    ['Set a limit on stocking count variance of 5%, the same limit the weekly report uses. When a batch goes over it, recount before stocking.', 'Check bucket and pond temperature before every transfer and acclimate until the gap is within 1 °C.', 'Review the stocking audits with the largest variance each week with the stocking team.'],
    'Day-3 survival is the first link: nursery and fingerling survival follow it about 3 weeks later.');
  // 2. cohort early warning
  const tg = targetFor('survival', nowMonth) / 100, bad = ['term', 'surv'].filter(id => ok(id) && Math.min(...P[id].fc.slice(0, 3)) < tg * 0.97), warn = ['term', 'surv'].filter(id => ok(id) && Math.min(...P[id].fc.slice(0, 3)) < tg);
  add(2, 'Protect each day-3 cohort for the next three weeks', worst([bad.length ? 'act' : warn.length ? 'watch' : 'ok', state('delay')?.level]),
    [ok('term') ? 'Expected terminal (22-day) survival over the next 3 weeks: ' + fcLine(P.term, 3, fv('term')) + ` (target ${(tg * 100).toFixed(0)}%).` : null, ok('surv') ? 'Expected fingerling survival over the next 3 weeks: ' + fcLine(P.surv, 3, fv('surv')) + '.' : null,
      effect(P.term, 'd3'), effect(P.surv, 'delay') || notKept(P.surv, 'delay'), sline('delay')],
    ['Use this 3-week projection as the early warning: when a cohort\'s day-3 survival is weak, put it first on the hapa exchange list and sample it for parasites.', 'Do not let hapa exchanges slip past their due day; late exchange lowers fingerling survival.', 'At the weekly meeting, compare the projection with the target and agree who acts on cohorts that are heading below it.'],
    'The cohort is already decided by its first 3 days; the next 3 weeks decide how much of it is kept.');
  // 3. parasites
  add(3, 'Control parasites on a fixed cycle', state('para')?.level || 'ok',
    [sline('para'), ...['kg', 'd3', 'term', 'surv'].map(id => effect(P[id], 'para'))],
    ['Sample on a fixed weekly cycle and set a trigger level; start salt baths or treatment before the cohort moves, not after.', 'Record the treatment and the result in the same week so the next projection learns from it.', 'Include broodstock and egg-handling stations in the sampling, not only the ponds.'],
    'Parasite prevalence shows up in the egg output, day-3, nursery and fingerling models, always in the harmful direction.');
  // 4. broodstock workstations
  add(4, 'Keep the egg and fry workstations attended and compliant (egg output)', state('ws')?.level || 'ok',
    [sline('ws'), effect(P.kg, 'ws') || notKept(P.kg, 'ws'), ok('kg') ? 'Expected eggs per week over the next 3 weeks: ' + fcLine(P.kg, 3, fmtOf(SERIES.kg)) + ' kg.' : null],
    ['Attend the egg and fry stations every time. The sole reasons are to prevent egg and fry losses and to monitor the egg to larvae to fry transition.', 'Help with egg reception, weighing, cleaning and disinfection in real time.', 'Separate the larvae from the eggs, and make sure all larvae transition to fry.', 'Treat a failed workstation audit as an alert for egg output the following week and close the findings within days.'],
    'Egg output follows the workstation audit score by about a week. These are the workstation compliance points for the RAS personnel.',
    [['Give the larvae and fry the right conditions', ['Monitor the water flow rate and pressure.', 'Monitor water quality: temperature, DO, ammonia, nitrate, nitrite, calcium hardness, pH, alkalinity, turbidity and the like.']],
      ['Keep the water circulating in the RAS in proper condition', ['Adjust the parameters at the sump.', 'Culture nitrifying bacteria to eliminate the organic components of the water.', 'Adjust the water levels at the tank.', 'Flush the system.']],
      ['Document every operation', ['Capture the non-viable egg weight or volume.', 'Record egg biosecurity.', 'Record the egg weight or volume.']]]);
  // 5. planning
  const lk = ok('lake') ? P.lake : null, pd = ok('pond') ? P.pond : null;
  add(5, 'Plan pond and lake stocking from the projection', 'plan',
    [pd ? 'Expected stocking to ponds over the next 4 weeks: ' + fcLine(pd, 4, fmtOf(SERIES.pond)) + ' pieces.' : null, effect(P.pond, 'hatch') || notKept(P.pond, 'hatch'), lk ? 'Expected stocking to the lake over the next 4 weeks: ' + fcLine(lk, 4, fmtOf(SERIES.lake)) + ' pieces.' : null, effect(P.lake, 'pond'), effect(P.lake, 'surv')],
    ['Plan hapa and pond capacity, feed and lake transfers from the projection and its likely range, not from last week\'s actual.', 'Keep a buffer equal to the gap between the projection and its likely low line.', 'Re-plan every week when the new data is in; the model re-fits itself.'],
    'The lake numbers follow pond stocking about 4 weeks earlier and rise with fingerling survival.');
  // 6. hatch
  const hp = P.hatch, hasD = ok('hatch') && hp.method === 'drivers';
  add(6, 'Hatch rate: find what drives it', hasD ? 'ok' : 'info',
    [ok('hatch') ? (hasD ? 'The model found drivers of hatch rate: ' + hp.model.drivers.map(d => d.label.toLowerCase()).join(', ') + '.' : 'No reliable driver of hatch rate was found, so the forecast is ' + (hp.method === 'trend' ? 'the trend line.' : 'close to the recent average.')) : null,
      ...(ok('hatch') ? hp.tried.map(t => `${t.d.id ? SERIES[t.d.id].label : t.d}: ${t.reason}.`) : [])],
    ['Do not try to raise hatch rate through the audits that failed to show an effect.', 'Start recording what is likely to drive it: incubation water temperature and quality, broodstock age and batch, egg handling time.', 'Re-run after 8 to 12 weeks of the new records; the model will keep any that matter.'],
    'A driver that cannot be measured cannot be managed.');
  // 7. data quality
  const q = dataQuality(), share = q.d3 ? q.d3o / q.d3 : 0;
  add(7, 'Fix survival counts above 100%', share > 0.05 ? 'act' : 'ok',
    [q.d3 ? `Day-3 recounts in the last 120 days: ${q.d3o} of ${q.d3} (${(share * 100).toFixed(0)}%) show survival above 100% (highest ${(q.max * 100).toFixed(0)}%).` : 'No day-3 recounts in the last 120 days.', q.tl ? `Terminal survival: ${q.tlo} of ${q.tl} hapas above 100%.` : null],
    ['Check the count at stocking and the recount method; fish cannot survive at more than 100%.', 'Flag these rows at entry so they are corrected, not averaged in.'],
    'Wrong counts weaken every survival model and the KPI scorecard.');
  const M = { 1: 'Stocking count variance within 5% on every audit, the bucket to pond temperature gap within 1 °C, and day-3 survival at or above 97%.', 2: `Terminal survival at or above the ${(tg * 100).toFixed(0)}% target in each of the next 3 weeks.`, 3: 'Parasite prevalence at or below the earlier-weeks average, and falling week on week.',
    4: 'Workstation audit score of 100%, with no audit finding an unattended station.', 5: 'Actual weekly stocking within 10% of the projection.', 6: 'Eight to twelve weeks of the new records, then check whether the model keeps any of them as a driver.', 7: 'No recount and no hapa with survival above 100%.' };
  C.forEach(c => { c.measure = M[c.n]; });
  return C.sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.n - b.n);
}
export function actionsSection() {
  const box = h('div', {}), out = h('div', {});
  const draw = async () => {
    clear(out); out.append(loader('Working out the actions'));
    try { await load(); const C = build(); clear(out);
      const nAct = C.filter(c => c.level === 'act').length, nW = C.filter(c => c.level === 'watch').length;
      out.append(h('div', { class: 'plain' }, nAct || nW ? `${nAct} ${nAct === 1 ? 'action needs' : 'actions need'} attention now and ${nW} ${nW === 1 ? 'is' : 'are'} to watch. Start at the top.` : 'Nothing is moving the wrong way at the moment. Keep the routines below.'),
        ...C.map((c, i) => { const [t, col] = LEVEL[c.level]; return h('div', { class: 'card', style: 'margin:10px 0' }, h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, (i + 1) + '. ' + c.title), h('span', { class: 'sp' }), h('b', { style: 'color:' + col }, t)),
          h('p', { class: 'muted small' }, c.why), c.facts.length ? h('div', {}, h('b', {}, 'What the data shows'), h('ul', {}, ...c.facts.map(f => h('li', {}, f)))) : null, h('b', {}, 'Do this'), h('ul', {}, ...c.acts.map(a => h('li', {}, a))), ...c.groups.flatMap(([t, l]) => [h('b', {}, t), h('ul', {}, ...l.map(a => h('li', {}, a)))]), h('p', { class: 'small' }, h('b', {}, 'How we will know it is working: '), c.measure)); }),
        h('p', { class: 'muted small' }, 'The effects shown are patterns that held up when the model was tested on weeks it had not seen. They show where to look first and are not proof of cause. Everything is recalculated from the data each time this page opens.'));
    } catch (e) { clear(out); out.append(h('p', { class: 'muted' }, 'Could not work out the actions: ' + e.message)); }
  };
  box.append(h('div', { class: 'card' }, h('h2', {}, '1. What to do now'), h('p', { class: 'muted' }, 'Practical actions for the hatchery, with the most urgent first. Each action shows what the data says, what to do, and how we will know it is working.')), out); draw(); return box;
}
