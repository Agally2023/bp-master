// Best Practice KPIs, calculated monthly for departmental scorecards.
// Audit compliance 40% | Pond survival 20% | Hatch rate 20% | Pond/egg efficiency 20%. Each KPI is turned into 1 to 5 stars with the bands below.
import { db } from './db.js?v=202612080846';
import { S, ensure } from './state.js?v=202612080846';
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const WEIGHTS = { audit: 40, survival: 20, hatch: 20, eff: 20 };
// band tables, shown on the page as well as used for the stars (lower bound inclusive, highest first)
export const BANDS = {
  audit: { unit: '%', rows: [[105.0001, 5, 'Above 105%'], [101, 4, '101% to 105%'], [100, 3, 'All audits done (100%)'], [80, 2, '80% to 99%'], [-Infinity, 1, 'Below 80%']] },
  survival: { unit: '%', rows: [[86, 5, '86% to 105%'], [75, 4, '75% to 85%'], [70, 3, '70% to 74%'], [65, 2, '65% to 69%'], [-Infinity, 1, 'Below 65%']] },
  hatch: { unit: '%', rows: [[81, 5, '81% to 100%'], [75, 4, '75% to 80%'], [70, 3, '70% to 74%'], [65, 2, '65% to 69%'], [-Infinity, 1, 'Below 65%']] },
  eff: { unit: '', rows: [[1.6, 5, '1.6 and above'], [1.5, 4, '1.5 to 1.59'], [1.4, 3, '1.4 to 1.49'], [1.3, 2, '1.3 to 1.39'], [-Infinity, 1, 'Below 1.3']] },
};
export const stars = (kpi, v) => v == null ? null : BANDS[kpi].rows.find(r => v >= r[0])[1];
export const starText = n => n == null ? '–' : '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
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
export const plannedOn = (k, weekday) => (AUDITS.find(a => a[0] === k)?.[2] || []).includes(weekday);
const KEY = 'bpm_kpi_cfg';
export function loadCfg() { let c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { } return { active: Object.fromEntries(AUDITS.map(([k, d]) => [k, c.v >= 2 ? (c.active?.[k] ?? d) : d])), expected: Object.fromEntries(AUDITS.map(([k]) => [k, c.v >= 2 ? c.expected?.[k] : undefined])), basis: c.basis || 'd3', v: 2 }; }
export function saveCfg(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { } }
const mon = v => v ? String(v).slice(0, 7) : null;
const dfield = k => S.reg.modules.find(m => m.key === k)?.dateField;

export async function load(cfg) {
  await ensure(['day3_recounts', 'transfer_to_lake'], -Infinity, true);
  // the other audits only need their date column for the last 14 months, so they are not downloaded in full
  const from = new Date(Date.now() - 430 * 864e5).toISOString().slice(0, 10); S.kpiDates ||= {};
  await Promise.all(AUDITS.filter(([k]) => cfg.active[k] && k !== 'day3_recounts' && dfield(k)).map(async ([k]) => {
    if (S.kpiDates[k] && Date.now() - S.kpiDates[k].t < 120000) return; const f = dfield(k);
    try { S.kpiDates[k] = { t: Date.now(), rows: await db.load(k, `&${f}=gte.${from}`, f) }; } catch { S.kpiDates[k] = { t: Date.now(), rows: S.data[k] || [] }; }
  }));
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
  else for (const r of S.data.transfer_to_lake || []) { const m = mon(r.date_stocked_to_lake), a = num(r.pcs_to_lake), b = num(r.pcs_stocked), s = num(r.survival); if (!m) continue; const o = sv[m] ||= { a: 0, b: 0, l: [] }; if (a > 0 && b > 0 && a <= b * 1.05) { o.a += a; o.b += b; } else if (s != null && s > 0 && s <= 1.05) o.l.push(s * 100); }
  for (const [m, o] of Object.entries(sv)) { const v = o.b > 0 ? o.a / o.b * 100 : o.l.length ? mean(o.l) : null; if (v != null) { surv[m] = v; months.add(m); } }
  const hr = {}; for (const r of S.data.transfer_to_lake || []) { const m = mon(r.date_stocked_to_lake), h = num(r.hatch_rate); if (m && h != null && h > 0) (hr[m] ||= []).push(h <= 1.5 ? h * 100 : h); }
  for (const [m, l] of Object.entries(hr)) { hatch[m] = mean(l); months.add(m); }
  return { months: [...months].sort(), aud, surv, hatch, eff };
}
export function auditDetail(cfg, c, m) {
  // expected days = planned weekdays in the month (the running month only up to today), unless a number was typed in
  const now = new Date(Date.now() + 3 * 36e5), cur = m === now.toISOString().slice(0, 7), last = cur ? now.getUTCDate() : new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
  const planned = k => { let n = 0; for (let d = 1; d <= last; d++) if (plannedOn(k, new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, d)).getUTCDay() || 7)) n++; return n; };
  const rows = AUDITS.map(([k]) => { const f = S.reg.modules.find(x => x.key === k); return { key: k, label: f?.label || k, active: cfg.active[k], expected: cfg.expected[k] ?? planned(k), done: c.aud[k]?.[m] || 0 }; });
  const act = rows.filter(r => r.active && r.expected > 0), exp = act.reduce((s, r) => s + r.expected, 0), done = act.reduce((s, r) => s + r.done, 0);
  return { rows, pct: exp ? done / exp * 100 : null, exp, done };
}
export function scoreMonth(cfg, c, m) {
  const a = auditDetail(cfg, c, m), v = { audit: a.pct, survival: c.surv[m] ?? null, hatch: c.hatch[m] ?? null, eff: c.eff[m] ?? null }, st = Object.fromEntries(Object.keys(v).map(k => [k, stars(k, v[k])]));
  const avail = Object.keys(v).filter(k => st[k] != null), wsum = avail.reduce((s, k) => s + WEIGHTS[k], 0), total = wsum ? avail.reduce((s, k) => s + WEIGHTS[k] * st[k], 0) / wsum : null;
  return { v, st, total, wsum, a };
}
