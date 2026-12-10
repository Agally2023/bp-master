// Forecasting and process control on weekly KPIs: regression forecast with an 80% prediction band, OLS trend (slope, R², t-test),
// individuals control chart (centre ± 3σ from the average moving range) and the two standard alarm rules (point beyond 3σ, run of 8 on one side).
import { S, ensure } from './state.js?v=202612101243';
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => a.length < 2 ? 0 : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1));
const isoKey = (y, w) => y * 100 + w;

// weekly series: key = ISO year*100+week. agg: 'mean' | 'sum'
function weekly(rows, f, agg = 'mean') {
  const m = new Map();
  for (const r of rows || []) { const v = f(r); if (v == null || !r.iso_year || !r.iso_week) continue; const k = isoKey(r.iso_year, r.iso_week); (m.get(k) || m.set(k, []).get(k)).push(v); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => ({ k, y: Math.floor(k / 100), w: k % 100, v: agg === 'sum' ? a.reduce((s, x) => s + x, 0) : mean(a), n: a.length }));
}
export const METRICS = [
  { id: 'd3', label: 'Day-3 survival', table: 'day3_recounts', pct: true, good: 'high', get: rows => weekly(rows, r => { const v = num(r.survival); return v != null && v > 0 && v < 1.5 ? v : null; }) },
  { id: 'washed', label: 'Hapas washed per week', table: 'hapa_wash_dispatch', good: 'high', get: rows => weekly(rows, r => num(r.washed), 'sum') },
  { id: 'dispatched', label: 'Hapas dispatched per week', table: 'hapa_wash_dispatch', good: 'high', get: rows => weekly(rows, r => num(r.dispatched), 'sum') },
  { id: 'cost', label: 'Wash cost per week (KES)', table: 'hapa_wash_dispatch', good: 'low', get: rows => weekly(rows, r => num(r.cost), 'sum') },
  { id: 'lake', label: 'Terminal survival: transfer to lake', table: 'transfer_to_lake', pct: true, good: 'high', get: rows => weekly(rows, r => { const v = num(r.survival); return v != null && v > 0 && v <= 1.5 ? v : null; }) },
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
// Regression forecast: a least-squares line through the weekly values, projected h weeks ahead, with a prediction band (default 80%) that widens the further out it goes.
// (Kept under the name holt() so existing callers keep working: the result has the same shape, { fc: [{ f, lo, hi }], sigma }.)
export function regForecast(v, h = 4, level = 0.8) {
  const n = v.length, xs = v.map((_, i) => i), mx = mean(xs), my = mean(v), sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), b = sxx ? xs.reduce((s, x, i) => s + (x - mx) * (v[i] - my), 0) / sxx : 0, a = my - b * mx;
  const sse = v.reduce((s, y, i) => s + (y - a - b * i) ** 2, 0), s = n > 2 ? Math.sqrt(sse / (n - 2)) : 0, tq = n > 2 ? tInv(1 - (1 - level) / 2, n - 2) : 1.2816, out = [];
  for (let k = 1; k <= h; k++) { const x = n - 1 + k, f = a + b * x, w = tq * s * Math.sqrt(1 + 1 / n + (sxx ? (x - mx) ** 2 / sxx : 0)); out.push({ f, lo: f - w, hi: f + w }); }
  return { fc: out, sigma: s, slope: b, intercept: a, level };
}
export const holt = regForecast;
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
  for (let k = 0; k < horizon; k++) { w++; if (w > 52) { w = 1; y++; } fl.push(`W${w}`); }
  const lastV = v.at(-1), chance = hl.fc.map((x, i) => hl.sigma ? phi((x.f - lastV) / (hl.sigma * Math.sqrt(i + 1))) : (x.f > lastV ? 1 : 0));   // chance each forecast week ends above the latest value
  return { metric, n: s.length, s, v, chance, labels: s.map(x => `W${x.w}`), flabels: fl, tr, hl, cc };
}
