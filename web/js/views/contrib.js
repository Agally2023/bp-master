// Contribution tab: how much the weekly Best Practice audits add to the company targets, for a day, week, month or year.
import { h, clear, loader } from '../util.js?v=202612251247';
import { barChart } from '../charts.js?v=202612251247';
import { weekly } from '../weekly.js?v=202612251247';
import { WEIGHTS, AUDITS, stars, loadCfg, saveCfg, monthAudit, FORCED } from '../kpi.js?v=202612251247';
import { S } from '../state.js?v=202612251247';
import { periods, loadAll, model, mondayOf, today } from '../contrib.js?v=202612251247';
import { SOP_TARGETS, TNAME, PCS } from '../targets-data.js?v=202612251247';
import { SOPS } from '../sops-data.js?v=202612251247';
const N = v => v == null ? '–' : Math.round(v).toLocaleString('en-GB'), P = (v, d = 0) => v == null ? '–' : v.toFixed(d) + '%';
// Audits that have no SOP in the SOPs list yet but are on the weekly plan: the target each one protects (set from what the audit checks; edit here if the team sees it differently).
const EXTRA = { workstation_audits: ['hatch'], bottom_rope_audits: ['eggs', 'pond'], hapa_exchanges: ['eggs'], hapa_cov_unaerated: ['eggs'], hapa_cov_aerated: ['eggs'], hapa_stocked: ['eggs'], salt_bath: ['lake', 'nursery'], pond_feeding: ['nursery', 'lake'], egg_separation_ratings: ['hatch'], egg_volumetric_jars: ['hatch', 'eggs'], day3_recounts: ['pond', 'nursery'], hapa_wash_dispatch: ['eggs'], dirty_hapas: ['hatch'] };
const tgOf = k => { const set = new Set(EXTRA[k] || []); for (const s0 of SOPS) if (s0.audits.includes(k)) for (const [t] of SOP_TARGETS[s0.id] || []) set.add(t); if (set.has('lake')) set.add('nursery'); return [...set]; };
const MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const tile = (v, l, sub, cls = '') => h('div', { class: 'kpi' }, h('div', { class: 'v ' + cls }, v), h('div', { class: 'l' }, l), sub ? h('div', { class: 'muted small' }, sub) : null);
const bar = (pct, ok) => h('div', { class: 'cbar' }, h('i', { style: `width:${Math.max(0, Math.min(100, pct || 0))}%;background:${ok ? '#1b9a4a' : (pct || 0) >= 80 ? '#e8a317' : '#d7263d'}` }));
export async function render({ view }) {
  const cfg = loadCfg();
  // compliance entered by management (KPIs tab): a month uses its own figure, a week uses the figure of its month, a year averages its months (entered where given, from the records otherwise)
  const manualFor = (M, p) => {
    if (p.s === p.e) { const k = p.s.slice(0, 7); return FORCED[k] != null ? (cfg.manual?.[k] ?? FORCED[k]) : null; } const g = k => monthAudit(k) ?? cfg.manual?.[k] ?? null;   // rates in the weekly files first, then the manual entry
    if (p.key.length === 7) return g(p.key);
    if (p.key.length === 10) { const wk = weekly().find(w => w.end === p.e); if (wk?.comp != null && FORCED[new Date(Date.parse(p.s) + 3 * 864e5).toISOString().slice(0, 7)] == null) return wk.comp; } if (p.key.length === 10) return g(new Date(Date.parse(p.s) + 3 * 864e5).toISOString().slice(0, 7));
    const y = p.key, vals = []; let any = false;
    for (let m = 1; m <= 12; m++) { const k = `${y}-${String(m).padStart(2, '0')}`, mp = { key: k, s: k + '-01', e: k + '-31' }; if (mp.s > today()) break; const v = g(k); if (v != null) { vals.push(v); any = true; } else { const c = M.compliance(mp); if (c.pct != null) vals.push(c.pct); } }
    return any && vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }; let mode = 'year', idx = null; const body = h('div', {}), T = today();
  const pick = h('details', { class: 'card' }, h('summary', {}, h('b', {}, 'Active audits'), h('span', { class: 'muted' }, ' (tap to choose which audits count)')),
    h('div', { class: 'chips', style: 'margin-top:8px' }, ...AUDITS.map(([k, , pl]) => { const lab = (S.reg?.modules || []).find(x => x.key === k)?.label || k, days = pl.length === 7 ? 'daily' : pl.length ? pl.length + ' d/wk' : 'not planned';
      const cb = h('input', { type: 'checkbox', checked: !!cfg.active[k], onchange: () => { cfg.active[k] = cb.checked; saveCfg(cfg); draw(); } }); return h('label', { class: 'chip', style: 'cursor:pointer;display:inline-flex;gap:6px;align-items:center' }, cb, lab, h('span', { class: 'muted small' }, days)); })),
    h('p', { class: 'muted small' }, 'Planned days come from the Aqua Best Practice weekly activity plan (Week 50). The same list drives the KPIs tab.'));
  const draw0 = async () => {
    clear(body); body.append(loader('Calculating'));
    try { await loadAll(cfg); } catch (e) { clear(body); body.append(h('p', { class: 'muted' }, 'Could not load the data: ' + e.message)); return; }
    const M = model(cfg, T), ps = periods(mode, T); idx = idx == null || idx >= ps.length ? (mode === 'week' ? ps.length - 2 : ps.length - 1) : idx; const p = ps[idx];
    clear(body);
    body.append(pick); if (!M.act.length) { body.append(h('div', { class: 'note' }, 'No audits are marked active. Tick them above.')); return; }
    const man = manualFor(M, p), c0 = M.compliance(p), c = man != null ? { ...c0, pct: man, manual: true } : c0, a = M.actual(p), tl = a.lakeT ?? M.target(p, 'lake'), lp = tl && a.lake != null ? a.lake / tl * 100 : null, pts = c.pct == null ? null : man != null ? stars('audit', man) / 5 * WEIGHTS.audit : c.pct / 100 * WEIGHTS.audit;   // a manual month is scored by its stars, as on the KPIs tab

    const sr = M.rate(p, 'nursery'), sp = M.rate(p, 'pond'), hr = M.rate(p, 'hatch');
    const nav = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...MODES.map(([k, l]) => h('button', { class: 'btn ' + (k === mode ? '' : 'sec'), type: 'button', onclick: () => { mode = k; idx = null; draw(); } }, l)), h('span', { class: 'sp' }),
      h('button', { class: 'btn sec', type: 'button', disabled: idx === 0, 'aria-label': 'Earlier', onclick: () => { idx--; draw(); } }, '‹'), h('b', {}, p.label + (p.e >= T && p.s < T && mode !== 'day' ? ' (still running)' : '')), h('button', { class: 'btn sec', type: 'button', disabled: idx === ps.length - 1, 'aria-label': 'Later', onclick: () => { idx++; draw(); } }, '›'));
    body.append(h('div', { class: 'card' }, h('h2', {}, 'How the audits contribute to the company targets'), nav,
      h('div', { class: 'plain' }, h('b', {}, 'In one line: '), `each active audit is planned on certain days of the week. Audit compliance = days done ÷ days planned, averaged over the ${M.act.length} active audits. At 100% the audit part of the KPI scorecard (${WEIGHTS.audit} of 100 points) is fully earned; each audit is worth ${M.share.toFixed(1)} points.`)));
    // tiles
    body.append(h('div', { class: 'card' }, h('div', { class: 'kpis' },
      tile(P(c.pct, man != null ? 1 : 0), 'Audit compliance' + (man != null ? ' (entered by management)' : ''), man != null ? `${stars('audit', man)} stars · records show ${P(c0.pct)}` : `${c.done} of ${c.exp} planned audit-days done`, c.pct == null ? '' : c.pct >= 100 ? 'good' : c.pct >= 80 ? '' : 'bad'),
      tile(pts == null ? '–' : pts.toFixed(1) + ' / ' + WEIGHTS.audit, 'Scorecard points earned', pts == null ? '' : `${pts.toFixed(1)}% of the whole KPI score`),
      tile(P(lp), 'Stock to lake target reached', a.lakeT ? `${N(a.lake)} of ${N(tl)} pcs (Weekly report data)` : tl ? `${N(a.lake)} of ${N(tl)} pcs (daily target ${N(M.dayTarget(p.e <= T ? p.e : T))} × ${Math.round(tl / (M.dayTarget(p.e <= T ? p.e : T) || 1))} day${Math.round(tl / (M.dayTarget(p.e <= T ? p.e : T) || 1)) === 1 ? '' : 's'})` : 'no target set for this period '),
      tile(a.pond == null ? '–' : P(a.pond / a.pondT * 100), 'Stocked to ponds, target reached', a.pond == null ? 'from the Weekly report data (no week in this period)' : `${N(a.pond)} of ${N(a.pondT)} pcs`),
      tile(a.d3 == null ? '–' : P(a.d3 * 100, 1), 'Pond survival (3-day)', sp ? (a.d3 == null ? `target ${P(sp * 100, 1)}` : `target ${P(sp * 100, 1)} · ${(a.d3 * 100 - sp * 100 >= 0 ? '+' : '') + (a.d3 * 100 - sp * 100).toFixed(1)} pts`) : ''),
      tile(a.surv == null ? '–' : P(a.surv * 100, 1), 'Nursery survival (22-day, terminal, to the lake)', sr ? `target ${P(sr * 100, 1)} · ${(a.surv * 100 - sr * 100 >= 0 ? '+' : '') + (a.surv * 100 - sr * 100).toFixed(1)} pts` : ''),
      tile(a.hatch == null ? '–' : P(a.hatch * 100, 1), 'Hatch rate', hr ? `target ${P(hr * 100, 1)}${a.hatch == null ? '' : ' · ' + (a.hatch / hr * 100).toFixed(0) + '% of target'}` : ''),
      tile(a.eff == null ? '–' : a.eff.toFixed(2), 'Egg efficiency (g eggs/m²)', a.eff == null ? 'from the Weekly report data (no week in this period)' : `target ${a.effT.toFixed(2)} · ${(a.eff / a.effT * 100).toFixed(0)}% of target`),
      tile(a.eggs == null ? '–' : N(a.eggs) + ' kg', 'Eggs collected', a.eggs == null ? '' : `target ${N(a.eggsT)} kg · ${(a.eggs / a.eggsT * 100).toFixed(0)}%`))));
    // stock to lake: the target is a daily target, so show it day by day
    const last14 = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.parse(T + 'T00:00:00Z') - (13 - i) * 864e5).toISOString().slice(0, 10); return d; });
    const dt = M.dayTarget(p.e <= T ? p.e : T), ach = last14.map(d => { const t = M.dayTarget(d); return t ? Math.round(M.dayLake(d) / t * 100) : null; });
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Stock to lake: daily target'), h('p', { class: 'muted' }, dt ? `The target is a daily one: ${N(dt)} pcs a day${M.hasOwn((p.e <= T ? p.e : T).slice(0, 7)) ? '' : ' (December has no target in the Monthly targets sheet yet, so the latest month\'s daily target is used)'}. Each bar is the share of that day's target reached.` : 'No stock-to-lake target for this month in the Monthly targets sheet.'),
      barChart({ title: 'Stock to lake: share of the daily target reached (%), last 14 days', labels: last14.map(d => d.slice(5)), series: [{ name: 'Target reached %', values: ach }], target: 100, min: 0, valueLabels: true, unit: '%' })));
    // each audit's contribution
    body.append(h('div', { class: 'card' }, h('h3', {}, 'What each audit adds'), h('p', { class: 'muted' }, 'Done = days in this period when the audit was recorded, out of the days it is planned (up to today). Points earned = compliance × the audit\'s share of the 40 points.'),
      h('div', { class: 'tw', style: 'max-height:none' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Audit', 'Planned days a week', 'Done', 'Compliance', 'Points earned', 'Company targets it supports'].map(x => h('th', {}, x)))),
        h('tbody', {}, ...M.act.map(k => { const d = c.per[k] || 0, ex = c.pe[k] || 0, sh = c.n ? WEIGHTS.audit / c.n : 0, rt = ex ? d / ex : null, pl = AUDITS.find(x => x[0] === k)?.[2].length || 0, tg = tgOf(k).map(t => TNAME[t]);
          return h('tr', { style: ex ? '' : 'opacity:.55' }, h('th', {}, M.label(k)), h('td', {}, pl === 7 ? 'daily' : pl || '–'), h('td', {}, ex ? `${d} of ${ex}` : 'not planned'), h('td', {}, rt == null ? '–' : P(rt * 100)), h('td', {}, ex ? (rt * sh).toFixed(1) + ' / ' + sh.toFixed(1) : '–'), h('td', { class: 'small' }, tg.join(', ') || '–')); }),
          h('tr', {}, h('th', {}, 'All active audits'), h('td', {}), h('td', {}, `${c.done} of ${c.exp}`), h('td', {}, h('b', {}, P(c.pct))), h('td', {}, pts == null ? '–' : pts.toFixed(1) + ' / ' + WEIGHTS.audit), h('td', {})))))));
    // audits against each company target, in percentages
    const tk = ['eggs', 'ponds', 'lake', 'hatch', 'pond', 'nursery', 'prod'], sup = {};
    for (const k of M.act) for (const t of tgOf(k)) (sup[t] ||= new Set()).add(k);
    const mo = p.e.slice(0, 7), reach = { ponds: a.pond != null ? a.pond / a.pondT * 100 : null, eggs: a.eggs != null && a.eggsT ? a.eggs / a.eggsT * 100 : null, lake: lp, hatch: hr && a.hatch != null ? a.hatch / hr * 100 : null, pond: sp && a.d3 != null ? a.d3 / sp * 100 : null, nursery: sr && a.surv != null ? a.surv / sr * 100 : null };
    const rows = tk.filter(t => sup[t]).map(t => { const ks = [...sup[t]].filter(k => c.pe[k] > 0), cp = ks.length ? ks.reduce((x, k) => x + c.per[k] / c.pe[k], 0) / ks.length * 100 : null, tg = PCS[mo]?.[t];
      return h('tr', {}, h('th', {}, TNAME[t]), h('td', {}, P(cp)), h('td', {}, reach[t] == null ? (['hatch', 'pond', 'nursery', 'lake'].includes(t) ? '–' : 'not in the app yet') : P(reach[t])), h('td', {}, ((sup[t].size / (M.act.length || 1)) * WEIGHTS.audit).toFixed(1) + ' pts'), h('td', { class: 'small', style: 'white-space:normal;min-width:260px' }, [...sup[t]].map(M.label).join(', '))); });
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Audits against each company target (' + p.label + ')'), h('p', { class: 'muted' }, 'Targets are from the Monthly targets sheet of the KPI Pull file. "Audit compliance" is the average compliance of the audits that support that target; "Target reached" is the app\'s actual ÷ the target (rates compare the actual with the target rate: pond survival = 3-day recount, nursery survival = 22-day terminal survival to the lake). "Audit points" is how much of the 40 audit points those audits carry.'),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Company target', 'Audit compliance', 'Target reached', 'Audit points', 'Audits that support it'].map(x => h('th', {}, x)))), h('tbody', {}, ...rows)))));
    // audit factor: how much of the targets is reached for the audit effort put in
    const reachOf = q => { const A = M.actual(q), tq = A.lakeT ?? M.target(q, 'lake'), r = { lake: tq && A.lake != null ? A.lake / tq * 100 : null, eff: A.eff != null ? A.eff / A.effT * 100 : null }, e = q.e <= T ? q.e : T, rr = k => M.rate(q, k);
      r.hatch = rr('hatch') && A.hatch != null ? A.hatch / rr('hatch') * 100 : null; r.pond = rr('pond') && A.d3 != null ? A.d3 / rr('pond') * 100 : null; r.nursery = rr('nursery') && A.surv != null ? A.surv / rr('nursery') * 100 : null;
      const v = Object.values(r).filter(x => x != null).map(x => Math.min(x, 150)); return { ...r, all: v.length ? v.reduce((x, y) => x + y, 0) / v.length : null, n: v.length }; };
    const compOf = q => manualFor(M, q) ?? M.compliance(q).pct, factorOf = q => { const R = reachOf(q), cp = compOf(q); return R.all != null && cp ? R.all / cp : null; };
    const R0 = reachOf(p), cp0 = man ?? c0.pct, fac = R0.all != null && cp0 ? R0.all / cp0 : null, fcls = fac == null ? '' : fac >= 1 ? 'good' : fac >= 0.8 ? '' : 'bad';
    const fl = { lake: 'Stock to lake (pcs)', pond: 'Pond survival (3-day)', nursery: 'Nursery survival (22-day)', hatch: 'Hatch rate', eff: 'Egg efficiency (g/m²)' };
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Audit factor: results for the audit effort'),
      h('div', { class: 'plain' }, h('b', {}, 'Audit factor = targets reached (%) ÷ audit compliance (%). '), 'Above 1.0: the targets are reached at or beyond the audit effort put in. Around 1.0: results match the audits done. Below 1.0: the audits were done but the targets were not reached, so the audits are not yet turning into results (look at what is being missed, not only at how many audits are done).'),
      h('div', { class: 'kpis' }, tile(fac == null ? '–' : fac.toFixed(2), 'Audit factor, ' + p.label, fac == null ? 'needs audits and results in this period' : fac >= 1 ? 'results at or above the audit effort' : 'results below the audit effort', fcls),
        tile(P(R0.all, 0), 'Targets reached (average)', `${R0.n} target${R0.n === 1 ? '' : 's'} with data`), tile(P(cp0, man != null ? 1 : 0), 'Audit compliance', man != null ? 'entered by management' : '')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Target', 'Reached', 'Audit compliance', 'Factor'].map(x => h('th', {}, x)))), h('tbody', {}, ...Object.keys(fl).map(k => { const r = R0[k], f = r != null && cp0 ? r / cp0 : null; return h('tr', {}, h('th', {}, fl[k]), h('td', {}, P(r, 0)), h('td', {}, P(cp0, 0)), h('td', { class: f == null ? '' : f >= 1 ? 'good' : f >= 0.8 ? '' : 'poor' }, f == null ? '–' : f.toFixed(2))); })))),
      barChart({ title: 'Audit factor by period (1.0 = results match audit effort)', labels: ps.map(x => x.short || x.label), labelStep: mode === 'week' ? 2 : undefined, dashSkipped: mode === 'week', series: [{ name: 'Audit factor', values: ps.map(x => { const f = factorOf(x); return f == null ? null : +f.toFixed(2); }) }], target: 1, targetLabel: '1.0', min: 0, valueLabels: true }),
      h('p', { class: 'muted' }, 'Targets reached = the average of: stock to lake (pieces ÷ target), pond survival, nursery survival, hatch rate and egg efficiency (these last two from the Weekly report data) (each result ÷ its target rate), using the targets that have data in the period (each capped at 150% so one target cannot dominate). Rates in a period with no records are left out. Audit compliance includes the figures entered by management.')));
    // week grid heatmap of the last 12 weeks
    const wks = periods('week', T), cell = (r, fut) => h('td', { class: fut || r == null ? '' : r >= 1 ? 'good' : 'poor', style: 'text-align:center;min-width:2.2em;font-size:11px' }, fut || r == null ? '' : r >= 1 ? '✔' : Math.round(r * 100) + '%');
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Planned audit days done each week (last 12 weeks)'), h('p', { class: 'muted' }, '✔ = every planned day done. A percentage = share of the planned days that were done. A column that is all ✔ is a week of 100% compliance.'),
      h('div', { class: 'tw', style: 'max-height:none' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Audit'), ...wks.map(w => h('th', { style: 'font-size:11px' }, w.short)))),
        h('tbody', {}, ...M.act.map(k => h('tr', {}, h('th', {}, M.label(k)), ...wks.map(w => { const cc = M.compliance(w); return cell(cc.pe[k] ? cc.per[k] / cc.pe[k] : null, w.s > T); }))), h('tr', {}, h('th', {}, 'Compliance'), ...wks.map(w => { const cc = M.compliance(w); return h('td', { style: 'text-align:center;font-weight:700' }, cc.pct == null ? '' : cc.pct.toFixed(0) + '%'); })))))));
    // trend charts for the selected mode
    const cs = ps.map(x => M.compliance(x)), ts = ps.map(x => { const t = M.target(x, 'lake'), ac = M.actual(x).lake; return t && ac != null ? ac / t * 100 : null; });
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Trend'), h('div', { class: 'grid2' },
      barChart({ title: 'Audit compliance (%), 100% earns the full KPI part', labels: ps.map(x => x.short || x.label), labelStep: mode === 'week' ? 2 : undefined, dashSkipped: mode === 'week', series: [{ name: 'Compliance %', values: cs.map((x, i) => { const m = manualFor(M, ps[i]); return m != null ? Math.round(m) : x.pct == null ? null : Math.round(x.pct); }) }], target: 100, max: 110, min: 0, valueLabels: true, unit: '%' }),
      barChart({ title: 'Stock to lake: share of the target reached (%)', labels: ps.map(x => x.short || x.label), labelStep: mode === 'week' ? 2 : undefined, dashSkipped: mode === 'week', series: [{ name: 'Target reached %', values: ts.map(v => v == null ? null : Math.round(v)) }], target: 100, min: 0, valueLabels: true, unit: '%' }))));
    // relationship
    const R = M.rel, d = R.fAvg != null && R.pAvg != null ? R.fAvg - R.pAvg : null, enough = R.full.length >= 3 && R.part.length >= 3;
    body.append(h('div', { class: 'card' }, h('h3', {}, 'Do weeks with every audit done do better?'),
      enough ? [h('div', { class: 'kpis' }, tile(P(R.fAvg, 1), `Survival in weeks with all audits done (${R.full.length} weeks)`), tile(P(R.pAvg, 1), `Survival in weeks with audits missed (${R.part.length} weeks)`), tile((d >= 0 ? '+' : '') + d.toFixed(1) + ' pts', 'Difference', R.avgStocked ? `≈ ${N(Math.abs(d) / 100 * R.avgStocked)} fry a week on an average ${N(R.avgStocked)} stocked` : ''), tile(R.r == null ? '–' : R.r.toFixed(2), 'Correlation (−1 to +1)', 'compliance vs survival, by week')),
        barChart({ title: 'Average survival to the lake (%)', labels: ['All audits done', 'Audits missed'], series: [{ name: 'Survival %', values: [R.fAvg, R.pAvg].map(v => Math.round(v * 10) / 10) }], min: 0, valueLabels: true, unit: '%' }),
        h('div', { class: 'plain' }, `Weeks when every active audit was done had ${Math.abs(d).toFixed(1)} points ${d >= 0 ? 'higher' : 'lower'} survival than weeks when some were missed. This shows that the two move together; it does not prove that the audits caused the difference, because other things change from week to week.`)]
        : h('p', { class: 'muted' }, `Not enough weeks yet to compare (needs at least 3 weeks with all audits done and 3 with some missed; now ${R.full.length} and ${R.part.length}). It fills in as weeks of data are added.`)));
    body.append(h('div', { class: 'card' }, h('h3', {}, 'How to read this page'), h('ul', { class: 'small' },
      h('li', {}, 'Audit compliance = days an audit was recorded ÷ days it is planned in the Week 50 activity plan, up to today, averaged over the active audits. Extra days can push it above 100%.'),
      h('li', {}, `Points: audit compliance is ${WEIGHTS.audit}% of the KPI scorecard; with ${M.act.length} audits, each is worth ${M.share.toFixed(1)} points. `),
      h('li', {}, 'Target reached = pieces counted at the lake ÷ the monthly target spread evenly over the days (target to date). Rates (survival, hatch) are compared with the month\'s target rate.'),
      h('li', {}, 'Choose which audits are active under "Active audits" at the top; the KPIs tab follows the same list.'))));
  };
  let _n = 0; const draw = async () => { await draw0(); if (_n++) document.dispatchEvent(new CustomEvent('bpm:redrawn', { detail: { root: body } })); };
  view.append(body); draw();
}
