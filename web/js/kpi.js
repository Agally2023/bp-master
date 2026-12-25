// Best Practice KPIs, calculated monthly for departmental scorecards.
// Audit compliance 40% | Pond survival 20% | Hatch rate 20% | Pond/egg efficiency 20%. Each KPI is turned into 1 to 5 stars with the bands below.
import { db } from './db.js?v=202612251247';
import { weekly } from './weekly.js?v=202612251247';
import { RATE } from './targets-data.js?v=202612251247';
import { S, ensure } from './state.js?v=202612251247';
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const WEIGHTS = { audit: 40, survival: 20, hatch: 20, eff: 20 };
// Scoring references (Aqua Best Practice scorecard). Audit compliance, hatch rate, pond survival and egg efficiency are all rated on the result as a percentage of its target.
// Lower bound inclusive, highest first. Rates are compared with the month's target from the Monthly targets sheet (targets-data.js).
export const BANDS = {
  audit: { unit: '% of plan', rows: [[110.0001, 5, 'Above 110%'], [105, 4, '105% to 110%'], [100, 3, '100% to 105%'], [95, 2, '95% to 100%'], [-Infinity, 1, 'Below 95%']] },
  hatch: { unit: '% of target', rows: [[105, 5, '105% of target and above'], [103, 4, '103% to 105%'], [100, 3, '100% to 103%'], [98, 2, '98% to 100%'], [-Infinity, 1, 'Below 98% (95% is the lowest listed)']] },
  survival: { unit: '% of target', rows: [[120, 5, '120% of target and above'], [110, 4, '110% to 120%'], [100, 3, '100% to 110%'], [90, 2, '90% to 100%'], [-Infinity, 1, 'Below 90% (80% is the lowest listed)']] },
  eff: { unit: '% of g/m² target', rows: [[110, 5, '110% of target and above'], [105, 4, '105% to 110%'], [100, 3, '100% to 105%'], [90, 2, '90% to 100%'], [-Infinity, 1, 'Below 90% (80% is the lowest listed)']] },
};
// M1 Safety, compliance, integrity: multiplier on the overall rating
export const SAFETY = [['none', 'No incidents', 1], ['minor', 'Minor incident(s)', 0.5], ['major', 'Major incident(s)', 0]];
export const EGG_YIELD_TARGET = 1.7;   // g/m², Constant targets sheet
export const stars = (kpi, pct) => pct == null ? null : BANDS[kpi].rows.find(r => pct >= r[0])[1];
// target of the month for a rate KPI (the latest month with a target is used for months after the sheet)
export function targetFor(kpi, m) {
  if (kpi === 'audit') return 100; if (kpi === 'eff') return EGG_YIELD_TARGET;
  const key = kpi === 'survival' ? 'pond' : 'hatch', ks = Object.keys(RATE).sort(), r = RATE[m] || RATE[ks.filter(k => k <= m).at(-1) || ks[0]]; return r[key] * 100;
}
// gold stars: filled gold for the rating, pale for the rest (returns an element)
export const starText = n => { const e = document.createElement('span'); e.className = 'stars'; if (n == null) { e.textContent = '–'; return e; } const r = Math.round(n); e.setAttribute('aria-label', r + ' of 5 stars'); e.innerHTML = '★'.repeat(r) + '<i>' + '★'.repeat(5 - r) + '</i>'; return e; };
// Audits that count towards compliance, from the Aqua Best Practice weekly activity plan (Week 50, 2026): [form, counts by default, planned weekdays 1=Mon..7=Sun].
const ALLD = [1, 2, 3, 4, 5, 6, 7], MWF = [1, 3, 5];
export const AUDITS = [
  ['workstation_audits', true, ALLD], ['biosecurity_audits', true, ALLD], ['stocking_audits', true, ALLD], ['fry_transfers', true, ALLD], ['day3_recounts', true, ALLD],
  ['bottom_rope_audits', true, ALLD], ['hapa_exchanges', true, ALLD], ['pond_flips', true, ALLD], ['salt_bath', true, ALLD], ['parasitology_samples', true, ALLD],
  ['egg_disinfection', true, ALLD], ['egg_viability', true, ALLD], ['egg_volumetric_jars', true, ALLD], ['egg_separation_ratings', true, ALLD],
  ['do_temp_drone', true, [1, 3, 4, 6]], ['do_temp_mis_truck', true, [1, 3, 4, 6]], ['hapa_cov_unaerated', true, MWF], ['hapa_cov_aerated', true, MWF],
  ['pond_feeding', true, MWF], ['sex_reversal_feed', true, MWF], ['sr_efficiency', true, [4]],
  ['fry_culling', false, []], ['broodstock_density', false, []], ['hapa_wash_dispatch', false, []], ['hapa_stocked', false, []], ['dirty_hapas', false, []],
];
// Audits put on hold: not planned on those dates, so they are neither counted as missed nor counted in compliance. Records entered for them anyway still count as conducted.
// RAS was not operating in weeks 51 and 52 of 2026 (14 to 27 Dec), so the audits that depend on it were paused. Delete the entry (or end the 'to' date) when they restart.
export const HOLDS = [{ from: '2026-12-14', to: '2026-12-27', why: 'RAS not operating (weeks 51 and 52)',
  audits: ['biosecurity_audits', 'egg_separation_ratings', 'workstation_audits', 'egg_viability', 'parasitology_samples', 'fry_transfers', 'stocking_audits', 'day3_recounts'] }];
export const heldOn = (k, date) => !!date && HOLDS.some(h => h.audits.includes(k) && date >= h.from && date <= h.to);
export const holdNote = (k, from, to) => HOLDS.find(h => h.audits.includes(k) && h.from <= to && h.to >= from)?.why || null;
export const plannedOn = (k, weekday, date) => !heldOn(k, date) && (AUDITS.find(a => a[0] === k)?.[2] || []).includes(weekday);
// Audit compliance entered by management where the audit records do not show it: Jan to Nov 2026 were rated 4 stars (the 105% to 110% band, entered as its middle, 107.5%).
// An entry replaces the figure calculated from the audit records for that month and is labelled as manual on the pages; clear it on the KPIs tab to go back to the records.
// FORCED months: management keeps the rating at 4 stars even where the weekly files carry rates; the figure is spread equally over every week and day of the month.
export const FORCED = { '2026-12': 107.5 };
export const MANUAL = { ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['2026-' + String(i + 1).padStart(2, '0'), 107.5])), ...FORCED };
const KEY = 'bpm_kpi_cfg';
export function loadCfg() { let c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { } return { active: Object.fromEntries(AUDITS.map(([k, d]) => [k, c.v >= 2 ? (c.active?.[k] ?? d) : d])), expected: Object.fromEntries(AUDITS.map(([k]) => [k, c.v >= 2 ? c.expected?.[k] : undefined])), basis: c.basis || 'd3', safety: c.safety || {}, manual: { ...MANUAL, ...(c.manual || {}) }, v: 2 }; }
export function saveCfg(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { } }
const mon = v => v ? String(v).slice(0, 7) : null;
const dfield = k => S.reg.modules.find(m => m.key === k)?.dateField;

export async function load(cfg) {
  await ensure(['day3_recounts', 'transfer_to_lake', 'weekly_report', 'salt_bath'], -Infinity, true);
  // the other audits only need their date column for the last 14 months, so they are not downloaded in full
  const from = new Date(Date.now() - 430 * 864e5).toISOString().slice(0, 10); S.kpiDates ||= {};
  await Promise.all(AUDITS.filter(([k]) => cfg.active[k] && k !== 'day3_recounts' && dfield(k)).map(async ([k]) => {
    if (S.kpiDates[k] && Date.now() - S.kpiDates[k].t < 120000) return; const f = dfield(k);
    try { S.kpiDates[k] = { t: Date.now(), rows: await db.load(k, `&${f}=gte.${from}`, f) }; } catch { S.kpiDates[k] = { t: Date.now(), rows: S.data[k] || [] }; }
  }));
}
// Terminal (22-day) survival exactly as the Dashboard records it: one value per pond-hapa transferred to the lake, taken as stored (values above 100% are kept, never rescaled),
// from the Masterfile transfer records, with the salt-bath file filling hapas that are not there. KPIs, Contribution and SOPs average these same values.
export function terminalItems() {
  const items = [], seen = new Set(), fr = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null, K = (r, d) => `${String(r.pond || '').toUpperCase()}|${r.hapa_no}|${d}`;
  for (const r of S.data.transfer_to_lake || []) { const v = fr(r.survival), d = String(r.date_stocked_to_lake || '').slice(0, 10); seen.add(K(r, r.date_stocked_to_lake)); if (v != null && v >= 0 && d.length === 10) items.push({ d, v }); }
  for (const r of S.data.salt_bath || []) { const v = fr(r.terminal_survival), d = String(r.transfer_date || '').slice(0, 10); if (v == null || v < 0 || d.length !== 10 || seen.has(K(r, r.transfer_date))) continue; items.push({ d, v }); }
  return items;
}
// per-month figures from the loaded tables
export function compute(cfg) {
  const months = new Set(), aud = {}, surv = {}, hatch = {}, eff = {};
  for (const [k] of AUDITS) {
    const f = dfield(k); if (!f) continue; const byM = {};
    for (const r of (k === 'day3_recounts' ? S.data[k] : S.kpiDates?.[k]?.rows) || S.data[k] || []) { const m = mon(r[f]); if (m) (byM[m] ||= new Set()).add(String(r[f]).slice(0, 10)); }
    aud[k] = Object.fromEntries(Object.entries(byM).map(([m, s]) => [m, s.size]));
    if (cfg.active[k]) Object.keys(byM).forEach(m => months.add(m));
  }
  const sv = {};   // pond survival: day-3 recounts (recounted fish / stocked fish) or terminal survival at transfer to the lake
  if (cfg.basis === 'd3') for (const r of S.data.day3_recounts || []) { const m = mon(r.recount_date), a = num(r.recount_pcs), b = num(r.in_fish_no), s = num(r.survival); if (!m) continue; const o = sv[m] ||= { a: 0, b: 0, l: [] }; if (a > 0 && b > 0) { o.a += a; o.b += b; } else if (s != null && s > 0 && s < 1.5) o.l.push(s * 100); }
  else for (const t of terminalItems()) (sv[mon(t.d)] ||= { a: 0, b: 0, l: [] }).l.push(t.v * 100);
  for (const [m, o] of Object.entries(sv)) { const v = o.b > 0 ? o.a / o.b * 100 : o.l.length ? mean(o.l) : null; if (v != null) { surv[m] = v; months.add(m); } }
  const hr = {}; for (const r of S.data.transfer_to_lake || []) { const m = mon(r.date_stocked_to_lake), h = num(r.hatch_rate); if (m && h != null && h > 0) (hr[m] ||= []).push(h <= 1.5 ? h * 100 : h); }
  for (const [m, l] of Object.entries(hr)) { hatch[m] = mean(l); months.add(m); }
  // Egg efficiency and the FIFO hatch rate come from the weekly report data (VF KPI Pull workbook); a week belongs to the month of its Thursday
  const wh = {}, we = {}, src = { hatch: {}, eff: {} };
  for (const w of weekly()) { const m = new Date(Date.parse(w.end) - 3 * 864e5).toISOString().slice(0, 7); if (w.hatch != null) (wh[m] ||= []).push(w.hatch * 100); if (w.yield != null) (we[m] ||= []).push(w.yield); }
  for (const [m, l] of Object.entries(wh)) { hatch[m] = mean(l); src.hatch[m] = 'weekly'; months.add(m); }
  for (const [m, l] of Object.entries(we)) { eff[m] = mean(l); src.eff[m] = 'weekly'; months.add(m); }
  return { months: [...months].sort(), aud, surv, hatch, eff, src };
}
// Audit compliance from the weekly files: mean of the weekly compliance (a week belongs to the month of its Thursday). null when no week of the month has rates,
// and then the manual entry or the audit records are used as before.
export function monthAudit(m) { if (FORCED[m] != null) return null; const l = weekly().filter(w => w.comp != null && new Date(Date.parse(w.end) - 3 * 864e5).toISOString().slice(0, 7) === m).map(w => w.comp); return l.length ? mean(l) : null; }
export function auditDetail(cfg, c, m) {
  // expected days = planned weekdays in the month (the running month only up to today), unless a number was typed in
  const now = new Date(Date.now() + 3 * 36e5), cur = m === now.toISOString().slice(0, 7), last = cur ? now.getUTCDate() : new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
  const planned = k => { let n = 0; for (let d = 1; d <= last; d++) { const dt = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, d)); if (plannedOn(k, dt.getUTCDay() || 7, dt.toISOString().slice(0, 10))) n++; } return n; };
  const rows = AUDITS.map(([k]) => { const f = S.reg.modules.find(x => x.key === k); return { key: k, label: f?.label || k, active: cfg.active[k], expected: cfg.expected[k] ?? planned(k), done: c.aud[k]?.[m] || 0, hold: holdNote(k, m + '-01', m + '-31'), reported: (c.aud[k]?.[m] || 0) > 0 }; });
  const act = rows.filter(r => r.active && r.expected > 0), exp = act.reduce((s, r) => s + r.expected, 0), done = act.reduce((s, r) => s + r.done, 0);
  return { rows, pct: exp ? done / exp * 100 : null, exp, done };
}
export function scoreMonth(cfg, c, m) {
  const a = auditDetail(cfg, c, m), wk = monthAudit(m), man = wk != null ? null : cfg.manual?.[m] ?? null, v = { audit: wk ?? man ?? a.pct, survival: c.surv[m] ?? null, hatch: c.hatch[m] ?? null, eff: c.eff[m] ?? null };
  const tg = Object.fromEntries(Object.keys(v).map(k => [k, targetFor(k, m)])), pct = Object.fromEntries(Object.keys(v).map(k => [k, v[k] == null ? null : v[k] / tg[k] * 100]));
  const st = Object.fromEntries(Object.keys(v).map(k => [k, stars(k, pct[k])]));
  const avail = Object.keys(v).filter(k => st[k] != null), wsum = avail.reduce((s, k) => s + WEIGHTS[k], 0), base = wsum ? avail.reduce((s, k) => s + WEIGHTS[k] * st[k], 0) / wsum : null;
  const mult = SAFETY.find(x => x[0] === (cfg.safety?.[m] || 'none'))[2], total = base == null ? null : base * mult;
  return { v, pct, tg, st, total, base, mult, wsum, a, manual: man != null, fromWeekly: wk != null };
}
