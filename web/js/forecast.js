// Forecasting and process control on weekly KPIs: Holt linear-trend forecast with an 80% band, OLS trend (slope, R², t-test),
// individuals control chart (centre ± 3σ from the average moving range) and the two standard alarm rules (point beyond 3σ, run of 8 on one side).
import { S, ensure } from './state.js?v=202612251244';
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => a.length < 2 ? 0 : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1));
const isoKey = (y, w) => y * 100 + w;

// weekly series: key = ISO year*100+week. agg: 'mean' | 'sum'
// A record keeps its ISO year and week when it has them; a record without (older files, rows saved before the week columns existed) gets them from its own date.
const DATES = ['recount_date', 'date_stocked_to_lake', 'transfer_date', 'date', 'stocking_date', 'date_stocked'];
function isoOf(r) {
  if (r.iso_year && r.iso_week) return [r.iso_year, r.iso_week];
  for (const f of DATES) { const t = Date.parse(String(r[f] || '').slice(0, 10)); if (Number.isFinite(t)) { const d = new Date(t), dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow + 3); const y = d.getUTCFullYear(); return [y, Math.floor((d - Date.UTC(y, 0, 1)) / 864e5 / 7) + 1]; } }
  return null;
}
// survival as a fraction: the stored value, or pieces counted over pieces put in when the stored value is blank
const ratio = (a, b) => { const x = num(a), y = num(b); return x != null && y != null && x > 0 && y > 0 ? x / y : null; };
function weekly(rows, f, agg = 'mean') {
  const m = new Map();
  for (const r of rows || []) { const v = f(r), iw = isoOf(r); if (v == null || !iw) continue; const k = isoKey(iw[0], iw[1]); (m.get(k) || m.set(k, []).get(k)).push(v); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => ({ k, y: Math.floor(k / 100), w: k % 100, v: agg === 'sum' ? a.reduce((s, x) => s + x, 0) : mean(a), n: a.length }));
}
export const METRICS = [
  { id: 'd3', label: 'Day-3 survival', table: 'day3_recounts', pct: true, good: 'high', get: rows => weekly(rows, r => { const v = num(r.survival) ?? ratio(r.recount_pcs, r.in_fish_no); return v != null && v > 0 && v < 1.5 ? v : null; }) },
  { id: 'washed', label: 'Hapas washed per week', table: 'hapa_wash_dispatch', good: 'high', get: rows => weekly(rows, r => num(r.washed), 'sum') },
  { id: 'dispatched', label: 'Hapas dispatched per week', table: 'hapa_wash_dispatch', good: 'high', get: rows => weekly(rows, r => num(r.dispatched), 'sum') },
  { id: 'cost', label: 'Wash cost per week (KES)', table: 'hapa_wash_dispatch', good: 'low', get: rows => weekly(rows, r => num(r.cost), 'sum') },
  { id: 'lake', label: 'Terminal survival: transfer to lake', table: 'transfer_to_lake', pct: true, good: 'high', get: rows => weekly(rows, r => { const v = num(r.survival) ?? ratio(r.pcs_to_lake, r.pcs_stocked); return v != null && v > 0 && v <= 1.5 ? v : null; }) },
  { id: 'term', label: 'Terminal survival: salt-bath hapas', table: 'salt_bath', pct: true, good: 'high', get: rows => weekly(rows, r => { const v = num(r.terminal_survival); return v != null && v > 0 && v <= 1.5 ? v : null; }) },
  { id: 'gpd', label: 'Growth per day in nursery (g/day)', table: 'transfer_to_lake', good: 'high', get: rows => weekly(rows, r => num(r.gpd)) },
  { id: 'pm', label: 'Sex reversal: % males', table: 'sr_efficiency', pct: true, good: 'high', get: rows => weekly(rows, r => num(r.pct_males)) },
  { id: 'dens', label: 'Broodstock density (kg/m², target 1.5)', table: 'broodstock_density', good: null, get: rows => weekly(rows, r => { const t = (num(r.female_biomass) || 0) + (num(r.male_biomass) || 0); return t > 0 ? t / 80 : null; }) },
  { id: 'fm', label: 'Broodstock sex ratio (females per male, target 3)', table: 'broodstock_density', good: null, get: rows => { const m = new Map(); for (const r of rows || []) { if (!r.iso_year || !r.iso_week) continue; const k = isoKey(r.iso_year, r.iso_week), o = m.get(k) || m.set(k, { f: 0, m: 0 }).get(k); o.f += num(r.female_count) || 0; o.m += num(r.male_count) || 0; } return [...m.entries()].filter(([, o]) => o.m > 0).sort((a, b) => a[0] - b[0]).map(([k, o]) => ({ k, y: Math.floor(k / 100), w: k % 100, v: o.f / o.m, n: 1 })); } },
  { id: 'egg', label: 'Egg jar overall score (0 to 10)', table: 'egg_volumetric_jars', good: 'high', get: rows => weekly(rows, r => num(r.overall)) },
  { id: 'tvar', label: 'Fry transfer: bucket minus pond temperature (°C)', table: 'fry_transfers', good: null, get: rows => weekly(rows, r => num(r.temp_var)) },
  { id: 'stkv', label: 'Stocking audit: estimate vs target variance', table: 'stocking_audits', pct: true, good: null, get: rows => weekly(rows, r => num(r.variance)) },
  { id: 'delay', label: 'Hapa exchange: average days delayed', table: 'hapa_exchanges', good: 'low', get: rows => weekly(rows, r => { const v = num(r.days_delayed); return v != null && Math.abs(v) <= 60 ? v : null; }) },
  { id: 'exch', label: 'Hapas exchanged per week', table: 'hapa_exchanges', good: null, get: rows => weekly(rows, r => num(r.exchanged), 'sum') },
  { id: 'inst', label: 'Hapas installed per week', table: 'hapa_stocked', good: null, get: rows => weekly(rows, r => num(r.number_installed), 'sum') },
];
// Student t two-sided p (series approximation through the regularised incomplete beta is overkill here: use the normal tail for df>=30, a conservative lookup otherwise)
function pTwo(t, df) {
  const a = Math.abs(t), z = a * (1 - 1 / (4 * df)) / Math.sqrt(1 + a * a / (2 * df));
  const q = 0.5 * erfc(z / Math.SQRT2); return Math.min(1, 2 * q);
}
function erfc(x) { const z = Math.abs(x), t = 1 / (1 + 0.5 * z), r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? r : 2 - r; }
export const phi = z => 1 - 0.5 * erfc(z / Math.SQRT2);
export function ols(v) {
  const n = v.length, xs = v.map((_, i) => i), mx = mean(xs), my = mean(v);
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), sxy = xs.reduce((s, x, i) => s + (x - mx) * (v[i] - my), 0), b = sxx ? sxy / sxx : 0, a = my - b * mx;
  const res = v.map((y, i) => y - (a + b * i)), sse = res.reduce((s, e) => s + e * e, 0), sst = v.reduce((s, y) => s + (y - my) ** 2, 0);
  const se = n > 2 && sxx ? Math.sqrt(sse / (n - 2) / sxx) : 0, t = se ? b / se : 0;
  const p = n > 2 && se ? pTwo(t, n - 2) : 1;
  return { slope: b, r2: sst ? 1 - sse / sst : 0, p, up: b > 0 ? 1 - p / 2 : p / 2 };   // up = chance the underlying trend is upward
}
// Holt's linear exponential smoothing; α, β picked by a small grid search on one-step squared error
export function holt(v, h = 4) {
  let best = null;
  for (const al of [0.2, 0.3, 0.4, 0.5, 0.6, 0.8]) for (const be of [0.05, 0.1, 0.2, 0.3]) {
    let l = v[0], b = v.length > 1 ? v[1] - v[0] : 0, sse = 0; const err = [];
    for (let i = 1; i < v.length; i++) { const f = l + b, e = v[i] - f; err.push(e); sse += e * e; const l2 = al * v[i] + (1 - al) * (l + b); b = be * (l2 - l) + (1 - be) * b; l = l2; }
    if (!best || sse < best.sse) best = { sse, l, b, err, al, be };
  }
  const sig = sd(best.err), out = [];
  for (let k = 1; k <= h; k++) { const f = best.l + k * best.b, w = 1.2816 * sig * Math.sqrt(k); out.push({ f, lo: f - w, hi: f + w }); }
  return { fc: out, sigma: sig, alpha: best.al, beta: best.be };
}
export function control(v) {
  const mr = v.slice(1).map((x, i) => Math.abs(x - v[i])), cl = mean(v), s = mr.length ? mean(mr) / 1.128 : 0, ucl = cl + 3 * s, lcl = cl - 3 * s, flags = [];
  v.forEach((x, i) => { if (s && (x > ucl || x < lcl)) flags.push({ i, rule: 'Beyond 3σ limit' }); });
  let run = 0, side = 0;
  v.forEach((x, i) => { const sg = x > cl ? 1 : x < cl ? -1 : 0; if (sg && sg === side) run++; else { side = sg; run = sg ? 1 : 0; } if (run === 8) flags.push({ i, rule: `Run of 8 ${sg > 0 ? 'above' : 'below'} the average` }); });
  return { cl, ucl, lcl, sigma: s, flags };
}
export async function analyse(metric, last = 40, horizon = 4) {
  await ensure([metric.table], -Infinity, true);
  const all = metric.get(S.data[metric.table] || []), s = all.slice(-last);
  if (s.length < 8) return { metric, n: s.length, short: true, s };
  const v = s.map(x => x.v), tr = ols(v), hl = holt(v, horizon), cc = control(v);
  let y = s.at(-1).y, w = s.at(-1).w; const fl = [];
  for (let k = 0; k < horizon; k++) { w++; if (w > 52) { w = 1; y++; } fl.push(String(w)); }
  const lastV = v.at(-1), chance = hl.fc.map((x, i) => hl.sigma ? phi((x.f - lastV) / (hl.sigma * Math.sqrt(i + 1))) : (x.f > lastV ? 1 : 0));   // chance each forecast week ends above the latest value
  return { metric, n: s.length, s, v, chance, labels: s.map(x => String(x.w)), flabels: fl, tr, hl, cc };
}
