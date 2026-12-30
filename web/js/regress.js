// Regression predictor. Production outcomes (hatch rate, survivals, pieces stocked to ponds and to the lake) are modelled on the audit
// metrics and upstream production figures that biologically drive them, with a lag between cause and effect. Every driver has an expected
// direction; a driver whose fitted sign contradicts biology is dropped, and the rest are pruned by leave-one-out error (cross-validation).
// The method actually used for a projection (drivers, time trend, or the plain average) is the one with the smallest leave-one-out error,
// so a weak model is never presented as a good one. Projection bands are 80% prediction intervals.
import { S, ensure } from './state.js?v=202612301030';
import { weekly } from './weekly.js?v=202612301030';
import { METRICS, holt } from './forecast.js?v=202612301030';
import { tP, tInv, fP } from './stats.js?v=202612301030';

const DAY = 864e5, WEEK = 7 * DAY;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => a.length < 2 ? 0 : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1));
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
// ISO week <-> a running week index, so lags work across the new year
const thursdayMs = (y, w) => { const j4 = Date.UTC(y, 0, 4), dow = (new Date(j4).getUTCDay() + 6) % 7; return j4 - dow * DAY + ((w - 1) * 7 + 3) * DAY; };
export const idxOf = (y, w) => Math.round(thursdayMs(y, w) / WEEK);
const idxOfEnd = end => Math.round((Date.parse(end) - 3 * DAY) / WEEK);
export const weekOf = idx => { const t = new Date(idx * WEEK + 0), th = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())), y = th.getUTCFullYear(), w = Math.round((th - thursdayMs(y, 1)) / WEEK) + 1; return { y, w }; };
export const labelOf = idx => String(weekOf(idx).w);

// ---- linear algebra and least squares
function inverse(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}
// ordinary least squares on standardised columns (cols: k arrays of n values). Returns coefficients, tests and leave-one-out error.
export function fit(cols, y) {
  const n = y.length, k = cols.length; if (n < k + 4) return null;
  const mu = cols.map(mean), sdv = cols.map(sd); if (sdv.some(s => !s)) return null;
  const Z = y.map((_, i) => [1, ...cols.map((c, j) => (c[i] - mu[j]) / sdv[j])]);
  const A = Array.from({ length: k + 1 }, (_, a) => Array.from({ length: k + 1 }, (_, b) => Z.reduce((s, z) => s + z[a] * z[b], 0) + (a === b && a ? 1e-8 : 0)));
  const Ai = inverse(A); if (!Ai) return null;
  const Zy = Array.from({ length: k + 1 }, (_, a) => Z.reduce((s, z, i) => s + z[a] * y[i], 0)), beta = Ai.map(r => r.reduce((s, v, j) => s + v * Zy[j], 0));
  const fitted = Z.map(z => z.reduce((s, v, j) => s + v * beta[j], 0)), res = y.map((v, i) => v - fitted[i]), sse = res.reduce((s, e) => s + e * e, 0), my = mean(y), sst = y.reduce((s, v) => s + (v - my) ** 2, 0), df = n - k - 1;
  if (df < 3) return null;
  const s2 = sse / df, se = beta.map((_, j) => Math.sqrt(Math.max(0, Ai[j][j]) * s2)), t = beta.map((b, j) => se[j] ? b / se[j] : 0), p = t.map(x => tP(x, df));
  const hat = Z.map(z => z.reduce((s, v, a) => s + v * Ai[a].reduce((q, w, b) => q + w * z[b], 0), 0));
  const loo = Math.sqrt(mean(res.map((e, i) => (e / Math.max(1e-6, 1 - hat[i])) ** 2)));
  const r2 = sst ? 1 - sse / sst : 0, F = k && sse ? ((sst - sse) / k) / s2 : 0;
  return { n, k, df, mu, sdv, Ai, beta, fitted, res, looRes: res.map((e, i) => e / Math.max(1e-6, 1 - hat[i])), sigma: Math.sqrt(s2), r2, adj: 1 - (1 - r2) * (n - 1) / df, F, pF: k ? fP(F, k, df) : 1, se, t, p, loo, t90: tInv(0.9, df),
    // coefficient of driver j in the driver's own units
    b: j => beta[j + 1] / sdv[j],
    lev: x => { const z = [1, ...x.map((v, j) => (v - mu[j]) / sdv[j])]; return { z, lev: z.reduce((s, v, a) => s + v * Ai[a].reduce((q, w, b) => q + w * z[b], 0), 0) }; },
    predict(x, extra = 0) { const { z, lev } = this.lev(x), f = z.reduce((s, v, j) => s + v * beta[j], 0), w = this.t90 * Math.sqrt(s2 * (1 + lev) + extra); return { f, lo: f - w, hi: f + w }; } };
}
const meanLoo = y => sd(y) * Math.sqrt(y.length / (y.length - 1));
const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0; a.forEach((x, i) => { sab += (x - ma) * (b[i] - mb); saa += (x - ma) ** 2; sbb += (b[i] - mb) ** 2; }); return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0; };

// ---- weekly series, all keyed by the running week index
const wk = (rows, f, agg = 'mean') => { const m = new Map(); for (const r of rows || []) { const v = f(r); if (v == null || !r.iso_year || !r.iso_week) continue; const k = idxOf(r.iso_year, r.iso_week); (m.get(k) || m.set(k, []).get(k)).push(v); } return new Map([...m].map(([k, a]) => [k, agg === 'sum' ? a.reduce((s, x) => s + x, 0) : mean(a)])); };
const fromMetric = (id, tf = x => x) => () => { const m = METRICS.find(x => x.id === id); return new Map(m.get(S.data[m.table] || []).map(o => [idxOf(o.y, o.w), tf(o.v)])); };
// terminal survival = transfers to the lake and salt-bath hapas together (the weekly mean of both, weighted by the number of records), as in the KPIs
const terminal = () => { const m = new Map(); for (const id of ['lake', 'term']) { const me = METRICS.find(x => x.id === id); for (const o of me.get(S.data[me.table] || [])) { const k = idxOf(o.y, o.w), a = m.get(k) || [0, 0]; a[0] += o.v * o.n; a[1] += o.n; m.set(k, a); } } return new Map([...m].map(([k, a]) => [k, a[0] / a[1]])); };
const fromWeekly = f => () => new Map(weekly().filter(r => r[f] != null).map(r => [idxOfEnd(r.end), r[f]]));
const targetOf = f => { const r = weekly().filter(x => x[f] != null).at(-1); return r ? r[f] : null; };
const para = () => { const a = new Map(), b = new Map(); for (const r of S.data.parasitology_samples || []) { const i = num(r.infected_samples), s = num(r.samples_collected); if (i == null || !(s > 0) || !r.iso_year || !r.iso_week) continue; const k = idxOf(r.iso_year, r.iso_week); a.set(k, (a.get(k) || 0) + i); b.set(k, (b.get(k) || 0) + s); } return new Map([...b].map(([k, s]) => [k, a.get(k) / s])); };
const ws = () => wk(S.data.workstation_audits, r => num(r.score));
export const TABLES = ['weekly_report', 'day3_recounts', 'transfer_to_lake', 'salt_bath', 'hapa_exchanges', 'stocking_audits', 'workstation_audits', 'parasitology_samples', 'egg_volumetric_jars', 'fry_transfers', 'egg_viability', 'egg_disinfection', 'do_temp_drone', 'do_temp_mis_truck'];

// Hapa exchange (nursery or broodstock) is deliberately NOT a driver of fingerling survival: broodstock exchange does not touch it, and nursery exchange
// compliance has stayed at 96-100% with no significant effect on survival.
// ---- what drives what. sign = expected direction of the effect; lags are the plausible delays (weeks) between cause and effect.
// ---- more hatch-rate drivers, from the egg and transport files
const viab = r => { const f = num(r.fertilized_egg_before_disinfection) ?? 0, u = num(r.unfertilized_eggs_before_disinfection) ?? 0, d = num(r.fertilized_but_dead_eggs_before_disinfec) ?? 0; return { f, u, d, t: f + u + d }; };
const fert = () => wk(S.data.egg_viability, r => { const v = viab(r); return v.t > 0 ? v.f / v.t : null; });          // egg fertility
const nonv = () => wk(S.data.egg_viability, r => { const v = viab(r); return v.t > 0 ? (v.u + v.d) / v.t : null; });  // non-viable count: unfertilised + fertilised-but-dead
const doEgg = () => { const a = new Map(); for (const t of ['do_temp_drone', 'do_temp_mis_truck']) for (const r of S.data[t] || []) { if (!r.iso_year || !r.iso_week) continue; const k = idxOf(r.iso_year, r.iso_week); for (const f of ['do_before_first_use', 'do_first_use', 'do_before_second_use', 'do_second_use']) { const v = num(r[f]); if (v != null && v > 0 && v < 25) (a.get(k) || a.set(k, []).get(k)).push(v); } } return new Map([...a].map(([k, l]) => [k, mean(l)])); };   // DO of the water the eggs travel in
const disf = () => wk(S.data.egg_disinfection, r => num(r.parasite_count_after));                                       // parasites still on the eggs after the disinfection SOP
const mins = t => { if (t == null || t === '') return null; const n = Number(t); if (Number.isFinite(n)) return n < 1 ? n * 1440 : null; const m = String(t).match(/(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const tlag = () => wk(S.data.fry_transfers, r => { const a = mins(r.load_time), b = mins(r.stock_time); return a != null && b != null && b >= a && b - a < 600 ? b - a : null; });   // minutes from loading to stocking
export const SERIES = {
  hatch: { label: 'Hatch rate', unit: '%', pct: true, get: fromWeekly('hatch'), target: 'hatchT' },
  d3: { label: 'Day-3 survival', unit: '%', pct: true, get: fromMetric('d3') },
  term: { label: 'Terminal survival (22-day)', unit: '%', pct: true, get: terminal },
  surv: { label: 'Fingerling survival (weekly report)', unit: '%', pct: true, get: fromWeekly('surv'), target: 'survT' },
  pond: { label: 'Stocked to ponds', unit: 'pcs', get: fromWeekly('pond'), target: 'pondT' },
  lake: { label: 'Stocked to lake', unit: 'pcs', get: fromWeekly('lake'), target: 'lakeT' },
  kg: { label: 'Eggs per week (kg)', unit: 'kg', get: fromWeekly('kg'), target: 'kgT' },
  egg: { label: 'Egg jar overall score', unit: 'pts', get: fromMetric('egg') },
  ws: { label: 'Workstation audit score', unit: 'pts', get: ws },
  para: { label: 'Parasite prevalence', unit: '%', pct: true, get: para },
  delay: { label: 'Hapa exchange days delayed', unit: 'days', get: fromMetric('delay') },
  stk: { label: 'Stocking audit variance (absolute)', unit: '%', pct: true, get: fromMetric('stkv', Math.abs) },
  tv: { label: 'Fry transfer temperature gap (absolute °C)', unit: '°C', get: fromMetric('tvar', Math.abs) },
  gpd: { label: 'Nursery growth per day (g)', unit: 'g/day', get: fromMetric('gpd') },
  fert: { label: 'Egg fertility (fertilised eggs before disinfection)', unit: '%', pct: true, get: fert },
  nonv: { label: 'Non-viable eggs (unfertilised + dead)', unit: '%', pct: true, get: nonv },
  doe: { label: 'DO during egg transport to the RAS (mg/L)', unit: 'mg/L', get: doEgg },
  disf: { label: 'Parasites left on eggs after disinfection', unit: 'count', get: disf },
  tlag: { label: 'Loading-to-stocking time of fry (min)', unit: 'min', get: tlag },
};
export const MODELS = {
  hatch: [{ id: 'egg', sign: 1, lags: [0, 1, 2], why: 'Cleaner, better-managed egg jars give eggs that hatch.' }, { id: 'ws', sign: 1, lags: [0, 1, 2], why: 'A compliant workstation means less handling damage and contamination.' }, { id: 'para', sign: -1, lags: [0, 1, 2], why: 'Parasites on the broodstock and eggs lower hatch.' },
    { id: 'fert', sign: 1, lags: [0, 1], why: 'Only fertilised eggs can hatch.' }, { id: 'nonv', sign: -1, lags: [0, 1], why: 'A high count of unfertilised or dead eggs lowers the hatch rate.' },
    { id: 'doe', sign: 1, lags: [0, 1], why: 'Low oxygen while eggs travel to the RAS stresses and kills eggs.' }, { id: 'disf', sign: -1, lags: [0, 1], why: 'Parasites left after the disinfection SOP keep damaging the eggs.' }],
  d3: [{ id: 'hatch', sign: 1, lags: [0, 1], why: 'Eggs that hatch well produce stronger fry.' }, { id: 'egg', sign: 1, lags: [0, 1, 2], why: 'Egg quality at the jars carries through to fry.' }, { id: 'tv', sign: -1, lags: [0, 1], why: 'A big bucket-to-pond temperature gap shocks the fry.' }, { id: 'stk', sign: -1, lags: [0, 1], why: 'A stocking count far from target means rough handling or miscounts.' }, { id: 'para', sign: -1, lags: [0, 1, 2], why: 'Parasites lower early survival.' }, { id: 'tlag', sign: -1, lags: [0, 1], why: 'The longer fry wait between loading and stocking, the more are lost (real-time pond stocking).' }],
  term: [{ id: 'd3', sign: 1, lags: [3, 4], why: 'Fry that survive the first 3 days are the cohort that is counted 22 days later.' }, { id: 'gpd', sign: 1, lags: [0, 1], why: 'Faster growing fingerlings are healthier.' }, { id: 'para', sign: -1, lags: [0, 1, 2], why: 'Parasites lower survival in the nursery.' }],
  surv: [{ id: 'd3', sign: 1, lags: [2, 3, 4], why: 'The 3-day survival of the cohort stocked about 3 weeks earlier.' }, { id: 'stk', sign: -1, lags: [2, 3, 4], why: 'Stocking counts far from target.' }, { id: 'para', sign: -1, lags: [0, 1, 2], why: 'Parasites lower survival.' }],
  pond: [{ id: 'kg', sign: 1, lags: [0, 1, 2], why: 'More eggs incubated means more fry to stock.' }, { id: 'hatch', sign: 1, lags: [0, 1, 2], why: 'A higher hatch rate gives more fry from the same eggs.' }],
  lake: [{ id: 'pond', sign: 1, lags: [2, 3, 4], why: 'Fish stocked to ponds are moved to the lake after the 22-day nursery.' }, { id: 'surv', sign: 1, lags: [0, 1], why: 'Higher fingerling survival leaves more fish to stock.' }],
  kg: [{ id: 'ws', sign: 1, lags: [0, 1], why: 'Well-run broodstock stations give more eggs.' }, { id: 'para', sign: -1, lags: [0, 1, 2], why: 'Parasites reduce spawning.' }],
};
export const OUTCOMES = Object.keys(MODELS);

export async function load() { await ensure(TABLES, -Infinity, true); }
const sorted = m => [...m].sort((a, b) => a[0] - b[0]);

// build the model for one outcome and project it `H` weeks ahead
// Percentages are modelled two ways: linear (the outcome moves in a straight line with its drivers) and logistic (S-curve: logit(y) is linear in the drivers, so the outcome
// can never leave 0 to 100% and gains flatten near the ceiling). Both are scored by leave-one-out error on the percentage scale and the logistic fit is used only when it
// is clearly better (2% margin), because the straight line is simpler to read. Logistic is not tried when the series has values outside 0 to 100% (terminal survival can pass 100%).
export function project(id, H = 8, last = 52) {
  const a = projectLink(id, H, last, 'linear'); if (!SERIES[id].pct || a.short) return a;
  const b = projectLink(id, H, last, 'logit'); a.cmpLink = { linear: a.score, logit: b.na ? null : b.score, na: b.na ? 'the series has values outside 0 to 100%' : null };
  if (b.na || !(b.score < a.score * 0.98)) return a;
  b.cmpLink = a.cmpLink; return b;
}
function projectLink(id, H, last, link) {
  const meta = SERIES[id], all = SERIES[id].get(), ks = sorted(all).map(x => x[0]).slice(-last);
  if (ks.length < 10) return { id, meta, short: true, n: ks.length };
  const logit = link === 'logit', cl = v => Math.min(0.999, Math.max(0.001, v)), tf = v => logit ? Math.log(cl(v) / (1 - cl(v))) : v, bk = z => logit ? 1 / (1 + Math.exp(-z)) : z;
  if (logit) { const v = ks.map(k => all.get(k)); if (v.some(x => x < 0 || x > 1) || v.filter(x => x <= 0.001 || x >= 0.999).length > 2) return { id, meta, na: true }; }
  const y = new Map(ks.map(k => [k, tf(all.get(k))])), L = ks.at(-1), first = ks[0];
  // driver candidates: pick the lag that agrees best with the expected sign; need 20 overlapping weeks
  let ds = [], tried = [];
  for (const d of MODELS[id]) {
    const x = SERIES[d.id].get(); let best = null;
    for (const lag of d.lags) { const a = [], b = []; for (const k of ks) if (x.has(k - lag)) { a.push(y.get(k)); b.push(x.get(k - lag)); } if (a.length < 20) continue; const r = corr(a, b) * d.sign; if (!best || r > best.r) best = { lag, r, n: a.length }; }
    if (!best) tried.push({ d, reason: 'not enough weeks of data (needs 20)' }); else ds.push({ ...d, x, lag: best.lag, cov: best.n });
  }
  const rowsFor = list => ks.filter(k => list.every(d => d.x.has(k - d.lag)));
  while (ds.length && rowsFor(ds).length < 18 + 2 * ds.length) { const w = ds.reduce((a, b) => a.cov <= b.cov ? a : b); ds = ds.filter(d => d !== w); tried.push({ d: w, reason: 'too few weeks overlap with the other drivers' }); }
  const build = list => { const R = rowsFor(list); return { R, yy: R.map(k => y.get(k)), cols: list.map(d => R.map(k => d.x.get(k - d.lag))) }; };
  let drv = null, list = ds.slice();
  const tryFit = l => { if (!l.length) return null; const b = build(l), m = fit(b.cols, b.yy); return m ? { m, b, l } : null; };
  drv = tryFit(list);
  // physical sense first: drop the wrong-signed driver with the weakest evidence; then prune by cross-validated error
  while (drv) { const bad = drv.l.map((d, j) => ({ d, j, p: drv.m.p[j + 1], ok: drv.m.b(j) * d.sign > 0 })).filter(o => !o.ok).sort((a, b) => a.p - b.p).at(-1); if (!bad) break; tried.push({ d: bad.d, reason: 'its fitted effect points the wrong way for biology, so it is not used' }); list = list.filter(d => d !== bad.d); drv = tryFit(list); }
  while (drv && drv.l.length > 1) { let best = null; drv.l.forEach(d => { const c = tryFit(drv.l.filter(q => q !== d)); if (c && c.m.loo < (best ? best.m.loo : drv.m.loo * 0.999)) best = { ...c, drop: d }; }); if (!best) break; tried.push({ d: best.drop, reason: 'adds no accuracy when tested on weeks it was not fitted to' }); drv = best; }
  // reference methods on the same weeks
  const cc = drv ? drv.b : { R: ks, yy: ks.map(k => y.get(k)) }, tcols = [cc.R.map(k => k - first)], tfit = fit(tcols, cc.yy), mLoo = meanLoo(cc.yy);
  const cmp = { drivers: drv ? drv.m.loo : null, trend: tfit ? tfit.loo : null, mean: mLoo };
  let method = 'mean';
  if (drv && drv.m.pF < 0.05 && drv.m.loo < Math.min(cmp.trend ?? Infinity, mLoo) * 0.98) method = 'drivers';
  else if (tfit && tfit.pF < 0.05 && tfit.loo < mLoo * 0.98) method = 'trend';
  const yv = ks.map(k => y.get(k)), tAll = fit([ks.map(k => k - first)], yv);
  const labels = [...ks.map(labelOf)], flabels = [], fc = [], lo = [], hi = [], fitted = ks.map(() => null);
  for (let h = 1; h <= H; h++) flabels.push(labelOf(L + h));
  const out = { id, meta, n: ks.length, labels: [...labels, ...flabels], actual: [...ks.map(k => all.get(k)), ...Array(H).fill(null)], link, method, cmp, tried, target: meta.target ? targetOf(meta.target) : null, first, last: L, H, ds: drv ? drv.l : [] };
  if (method === 'drivers') {
    const m = drv.m, l = drv.l;
    ks.forEach((k, i) => { const j = drv.b.R.indexOf(k); if (j >= 0) fitted[i] = m.fitted[j]; });
    // each driver's own forecast (Holt), used for the weeks whose lagged value is not yet known
    const hf = l.map(d => { const ks2 = sorted(d.x), v = ks2.map(q => q[1]); return { v, last: ks2.at(-1)[0], hl: v.length >= 6 ? holt(v, H + d.lag + 1) : null }; });
    const at = (d, i, step) => { const T = L + step - d.lag, z = hf[i]; if (d.x.has(T)) return { v: d.x.get(T), ex: 0 }; const s = T - z.last; if (s <= 0) return { v: z.v.at(-1), ex: 0 }; if (!z.hl) return { v: z.v.at(-1), ex: sd(z.v) ** 2 }; const f = z.hl.fc[Math.min(s, z.hl.fc.length) - 1]; return { v: f.f, ex: (z.hl.sigma ** 2) * s }; };
    out.fitted = [...fitted, ...Array(H).fill(null)];
    for (let h = 1; h <= H; h++) { let ex = 0; const x = l.map((d, i) => { const a = at(d, i, h); ex += (m.b(i) ** 2) * a.ex; return a.v; }), p = m.predict(x, ex); fc.push(p.f); lo.push(p.lo); hi.push(p.hi); }
    out.model = { n: m.n, r2: m.r2, adj: m.adj, pF: m.pF, sigma: m.sigma, loo: m.loo, intercept: m.beta[0] - m.beta.slice(1).reduce((s, b, j) => s + b * m.mu[j] / m.sdv[j], 0),
      drivers: l.map((d, j) => ({ id: d.id, label: SERIES[d.id].label, unit: SERIES[d.id].unit, pct: SERIES[d.id].pct, lag: d.lag, b: m.b(j), p: m.p[j + 1], sign: d.sign, why: d.why, sd: m.sdv[j], std: m.beta[j + 1] / (sd(cc.yy) || 1) * 1, effectSd: m.beta[j + 1] })) };
  } else if (method === 'trend' && tAll) {
    out.fitted = ks.map((k, i) => tAll.fitted[i]);
    for (let h = 1; h <= H; h++) { const p = tAll.predict([L + h - first]); fc.push(p.f); lo.push(p.lo); hi.push(p.hi); }
    out.model = { n: tAll.n, r2: tAll.r2, adj: tAll.adj, pF: tAll.pF, sigma: tAll.sigma, loo: tAll.loo, slope: tAll.b(0), drivers: [] };
  } else {
    const mu = mean(yv), w = tInv(0.9, yv.length - 1) * sd(yv) * Math.sqrt(1 + 1 / yv.length);
    out.fitted = ks.map(() => mu); for (let h = 1; h <= H; h++) { fc.push(mu); lo.push(mu - w); hi.push(mu + w); }
    out.model = { n: yv.length, r2: 0, adj: 0, pF: 1, sigma: sd(yv), loo: mLoo, drivers: [] };
  }
  // leave-one-out error of the method that is used, on the percentage (or natural) scale, so the two links can be compared
  { const sc = (keys, zs, rs) => Math.sqrt(mean(keys.map((k, i) => (all.get(k) - bk(zs[i] - rs[i])) ** 2)));
    out.score = method === 'drivers' ? sc(drv.b.R, drv.b.yy, drv.m.looRes) : method === 'trend' && tAll ? sc(ks, yv, tAll.looRes) : sc(ks, yv, yv.map(v => (v - mean(yv)) * yv.length / (yv.length - 1))); }
  if (logit) {
    const conv = a => a.map(v => v == null ? null : bk(v)); out.fitted = conv(out.fitted); const nf = out.fitted.map(v => v == null ? null : v), ids = ks.map((k, i) => i).filter(i => nf[i] != null);
    const fac = ids.length ? mean(ids.map(i => nf[i] * (1 - nf[i]))) : 0.2;           // slope of the S-curve at the typical level: logit effect -> effect in percentage points
    fc.forEach((v, i) => { fc[i] = bk(v); lo[i] = bk(lo[i]); hi[i] = bk(hi[i]); });
    const act = ids.map(i => all.get(ks[i])), my = mean(act), sse = ids.reduce((q, i) => q + (all.get(ks[i]) - nf[i]) ** 2, 0), sst = act.reduce((q, v) => q + (v - my) ** 2, 0);
    out.model = { ...out.model, sigma: Math.sqrt(sse / Math.max(1, ids.length - 1 - (out.model.drivers.length || 0))), r2: sst ? 1 - sse / sst : 0, loo: out.score, drivers: out.model.drivers.map(d => ({ ...d, b: d.b * fac, effectSd: d.effectSd * fac })) };
    if (out.model.slope != null) out.model.slope *= fac; out.model.adj = 1 - (1 - out.model.r2) * (ids.length - 1) / Math.max(1, ids.length - 1 - (out.model.drivers.length || 1));
  }
  // a percentage that has never passed 100% is not projected past it
  if (meta.pct) { const cap = ks.every(k => all.get(k) <= 1) ? 1 : Infinity, c = v => Math.min(cap, Math.max(0, v));
    fc.forEach((v, i) => { fc[i] = c(v); lo[i] = c(lo[i]); hi[i] = c(hi[i]); }); } else { const c = v => Math.max(0, v); fc.forEach((v, i) => { fc[i] = c(v); lo[i] = c(lo[i]); hi[i] = c(hi[i]); }); }
  out.fc = fc; out.lo = lo; out.hi = hi;
  return out;
}
export const LINK = { linear: 'Straight-line regression', logit: 'Logistic regression (S-curve)' };
export const METHOD = { drivers: 'Regression on its drivers', trend: 'Regression on time (trend)', mean: 'Average (no reliable pattern)' };
export const fmtOf = meta => meta.pct ? v => (v * 100).toFixed(1) + '%' : v => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? Math.round(v / 1e3) + 'k' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2);
