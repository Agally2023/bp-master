// 3D analyses in the style of MATLAB: quadratic response surfaces (fitlm 'quadratic'), a two-way mesh with ANOVA shares, and descriptive meshes.
// Pure maths + the .m script writer; the drawing is in views/matlab.js.
import { holt } from './forecast.js?v=202612090905';
import { weekly } from './weekly.js?v=202612090905';
import { S, ensure } from './state.js?v=202612090905';
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sdv = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const pct = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.max(0, Math.round(p * (b.length - 1))))]; };
export const fmt = v => v == null || !Number.isFinite(v) ? '–' : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : Math.abs(v) >= 100 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : Math.abs(v) >= 0.01 ? v.toFixed(3) : v.toPrecision(2);

function solve(A, b) {   // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i] || 1e-12; for (let r = i + 1; r < n; r++) { const f = M[r][i] / d; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; } }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / (M[i][i] || 1e-12); } return x;
}
function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-7) break; } return h; }
function betai(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
export const pF = (F, d1, d2) => F > 0 && d2 > 0 ? betai(d2 / 2, d1 / 2, d2 / (d2 + d1 * F)) : 1;   // upper-tail p-value of the F test

// z = c0 + c1 x + c2 y + c3 x² + c4 y² + c5 x y   (MATLAB: fitlm(tbl, 'quadratic'))
export function quadFit(X, Y, Z) {
  const n = X.length, mx = mean(X), my = mean(Y), sx = sdv(X) || 1, sy = sdv(Y) || 1, u = X.map(v => (v - mx) / sx), v = Y.map(w => (w - my) / sy);
  const row = i => [1, u[i], v[i], u[i] * u[i], v[i] * v[i], u[i] * v[i]], AtA = Array.from({ length: 6 }, () => Array(6).fill(0)), Atz = Array(6).fill(0);
  for (let i = 0; i < n; i++) { const r = row(i); for (let a = 0; a < 6; a++) { Atz[a] += r[a] * Z[i]; for (let b = 0; b < 6; b++) AtA[a][b] += r[a] * r[b]; } }
  for (let a = 0; a < 6; a++) AtA[a][a] += 1e-9;
  const b = solve(AtA, Atz);
  const c = [b[0] - b[1] * mx / sx - b[2] * my / sy + b[3] * mx * mx / (sx * sx) + b[4] * my * my / (sy * sy) + b[5] * mx * my / (sx * sy),
    b[1] / sx - 2 * b[3] * mx / (sx * sx) - b[5] * my / (sx * sy), b[2] / sy - 2 * b[4] * my / (sy * sy) - b[5] * mx / (sx * sy), b[3] / (sx * sx), b[4] / (sy * sy), b[5] / (sx * sy)];
  const pred = (x, y) => c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * y * y + c[5] * x * y;
  const mz = mean(Z); let sse = 0, sst = 0; for (let i = 0; i < n; i++) { sse += (Z[i] - pred(X[i], Y[i])) ** 2; sst += (Z[i] - mz) ** 2; }
  const r2 = sst ? 1 - sse / sst : 0, df = n - 6, adj = df > 0 ? 1 - (1 - r2) * (n - 1) / df : r2, F = r2 < 1 && df > 0 ? (r2 / 5) / ((1 - r2) / df) : 0;
  const det = 4 * c[3] * c[4] - c[5] * c[5]; let stat = null;
  if (Math.abs(det) > 1e-14) { const x0 = (-c[1] * 2 * c[4] + c[2] * c[5]) / det, y0 = (-c[2] * 2 * c[3] + c[1] * c[5]) / det; stat = { x: x0, y: y0, z: pred(x0, y0), kind: det < 0 ? 'saddle' : c[3] < 0 ? 'maximum' : 'minimum' }; }
  return { c, pred, n, r2, adj, rmse: Math.sqrt(sse / Math.max(1, df)), F, p: pF(F, 5, df), stat, mx, my, sx, sy, mz, sz: sdv(Z) };
}
export function gridOf(fit, X, Y, N = 30, cap = Infinity) {
  const x0 = pct(X, 0.05), x1 = pct(X, 0.95), y0 = pct(Y, 0.05), y1 = pct(Y, 0.95), gx = Array.from({ length: N }, (_, i) => x0 + (x1 - x0) * i / (N - 1)), gy = Array.from({ length: N }, (_, i) => y0 + (y1 - y0) * i / (N - 1));
  const gz = gy.map(y => gx.map(x => Math.min(cap, fit.pred(x, y)))); let best = { z: -Infinity }, low = { z: Infinity };
  gy.forEach((y, j) => gx.forEach((x, i) => { const z = gz[j][i]; if (z > best.z) best = { x, y, z }; if (z < low.z) low = { x, y, z }; }));
  return { gx, gy, gz, best, low, x0, x1, y0, y1 };
}
const sample = (X, Y, Z, cap = 600) => { const k = Math.max(1, Math.ceil(X.length / cap)), o = { x: [], y: [], z: [] }; for (let i = 0; i < X.length; i += k) { o.x.push(X[i]); o.y.push(Y[i]); o.z.push(Z[i]); } return o; };

// ---------- the analyses ----------
const surv = v => { v = num(v); return v != null && v > 0.05 && v <= 1.05 ? v * 100 : null; };
const RSM = (o) => ({ type: 'rsm', ...o });
export const ANALYSES = [
  RSM({ id: 'lake', title: 'Terminal survival: days in pond and stocking number', short: 'Terminal survival surface', tables: ['transfer_to_lake'], xl: 'Days in pond (DOC)', yl: 'Fish stocked (pieces)', zl: 'Survival to lake transfer (%)', goal: 'max', unit: '%',
    objective: 'Find how long fry should stay in the pond, and at what stocking number, to reach the highest survival at transfer to the lake.',
    use: 'Plan stocking numbers and pond days around the peak of the surface. Where the surface falls away, survival is being lost either by overstocking or by keeping fish too long.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const r of d.transfer_to_lake || []) { const x = num(r.pond_stage_doc), y = num(r.pcs_stocked), z = surv(r.survival); if (x > 0 && x < 80 && y > 0 && z != null) { o.x.push(x); o.y.push(y); o.z.push(z); o.t.push(r.iso_year * 100 + r.iso_week); } } return o; } }),
  RSM({ id: 'day3', title: 'Day-3 survival: stocking weight and number', short: 'Day-3 survival surface', tables: ['day3_recounts'], xl: 'Stocking ABW (g)', yl: 'Fish stocked in hapa', zl: 'Day-3 survival (%)', goal: 'max', unit: '%',
    objective: 'Find the stocking size and stocking number that give the best survival on day 3 after stocking.',
    use: 'Use the peak as the target range for fry size and hapa loading. A flat surface means the two factors are not what decides day-3 survival; look at handling, water and temperature instead.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const r of d.day3_recounts || []) { const x = num(r.in_abw), y = num(r.in_fish_no), z = surv(r.survival); if (x > 0 && y > 0 && z != null && z >= 20) { o.x.push(x); o.y.push(y); o.z.push(z); o.t.push(r.iso_year * 100 + r.iso_week); } } return o; } }),
  RSM({ id: 'salt', title: 'Salt bath: salinity and bath time against terminal survival', short: 'Salt bath surface', tables: ['salt_bath'], xl: 'Bath salinity', yl: 'Bath time (min)', zl: 'Terminal survival (%)', goal: 'max', unit: '%',
    objective: 'Check whether stronger or longer salt baths are linked to better terminal survival, and where the best combination lies.',
    use: 'A clear peak gives a salinity and time to standardise. A flat or weak fit means the bath settings used so far are too similar, or other factors dominate, so vary them in a controlled trial before changing the protocol.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const r of d.salt_bath || []) { const x = num(r.bath_salinity), y = num(r.bath_time_min), z = surv(r.terminal_survival); if (x > 0 && y > 0 && z != null) { o.x.push(x); o.y.push(y); o.z.push(z); o.t.push(r.iso_year * 100 + r.iso_week); } } return o; } }),
  RSM({ id: 'audit', title: 'Stocking count error: fish size and required number', short: 'Stocking error surface', tables: ['stocking_audits'], xl: 'ABW (g)', yl: 'Required fish number', zl: 'Estimate vs target variance (%)', goal: 'zero', unit: '%',
    objective: 'Find the fish sizes and batch sizes where the stocking count estimate drifts furthest from the target, so those batches get a recount.',
    use: 'Flat near zero is good. Raised or sunken parts of the surface are the size and number combinations where counts are over or under the target: focus audits and recounts there.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const r of d.stocking_audits || []) { const x = num(r.abw), y = num(r.req), v = num(r.variance); if (x > 0 && y > 0 && v != null && Math.abs(v) < 1) { o.x.push(x); o.y.push(y); o.z.push(v * 100); o.t.push(r.iso_year * 100 + r.iso_week); } } return o; } }),
  RSM({ id: 'prodchain', title: 'Production chain: hatch rate and egg efficiency against pieces stocked to ponds', short: 'Hatch, eggs and stocking', tables: ['weekly_report'], xl: 'Hatch rate (%)', yl: 'Egg efficiency (g eggs/m²)', zl: 'Pieces stocked to ponds (millions a week)', goal: 'max', unit: 'M pcs',
    objective: 'Show how the hatch rate and the egg efficiency together decide how many pieces reach the ponds each week, which is what the stock-to-ponds target is built on.',
    use: 'Read the surface along both axes. If it rises mainly with hatch rate, protect incubation (biosecurity, parasites, oxygen). If it rises mainly with egg efficiency, protect the broodstock side (hapa exchange, bottom rope, egg collection). A flat surface means other things (sorting, culling) decide the weekly stocking.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const w of weekly()) { const x = w.hatch * 100, y = w.yield, z = w.pond / 1e6; if (x > 0 && y > 0 && z > 0) { o.x.push(x); o.y.push(y); o.z.push(z); o.t.push(yrwk(w)); } } return o; } }),
  RSM({ id: 'lakechain', title: 'Nursery output: pieces stocked and fingerling survival against pieces stocked to the lake', short: 'Stocking, survival and lake', tables: ['weekly_report'], xl: 'Pieces stocked to ponds (millions a week)', yl: 'Fingerling survival (%)', zl: 'Pieces stocked to lake (millions a week)', goal: 'max', unit: 'M pcs',
    objective: 'Show how the number stocked and the survival of the fingerlings together decide the pieces that reach the lake, which is the stock-to-lake target.',
    use: 'Where the surface rises with survival, each extra survival point is worth the pieces shown on the vertical axis; where it rises with stocking only, extra fry are being stocked to make up for losses. The target lines on the Contribution tab show what the lake needs.',
    get: d => { const o = { x: [], y: [], z: [], t: [] }; for (const w of weekly()) { const x = w.pond / 1e6, y = w.surv * 100, z = w.lake / 1e6; if (x > 0 && y > 5 && z > 0) { o.x.push(x); o.y.push(y); o.z.push(z); o.t.push(yrwk(w)); } } return o; } }),
  { id: 'pondweek', type: 'anova', title: 'Terminal survival by pond and week (mesh)', short: 'Pond by week mesh', tables: ['transfer_to_lake'], xl: 'ISO week (year-week)', yl: 'Pond', zl: 'Mean survival (%)', unit: '%',
    objective: 'Separate how much of the variation in terminal survival comes from which pond the fish were in, and how much from the week they were transferred.',
    use: 'If pond explains most of the variation, fix or study the weak ponds. If week explains most, look for farm-wide causes such as weather, feed or water in the weak weeks.',
    get: d => (d.transfer_to_lake || []).map(r => ({ p: r.pond, y: r.iso_year, w: r.iso_week, z: surv(r.survival), k: num(r.pcs_stocked) || 0 })).filter(r => r.p && r.y && r.w && r.z != null) },
  { id: 'hapas', type: 'grid', title: 'Hapas washed by week and size (mesh)', short: 'Hapa washing mesh', tables: ['hapa_wash_dispatch'], xl: 'ISO week (year-week)', yl: 'Hapa size', zl: 'Hapas washed', unit: '',
    objective: 'See the washing workload for every week and hapa size at once, to spot peaks, gaps and the sizes that drive the work and the cost.',
    use: 'Peaks show the weeks to staff and budget for. A size that is high every week is the standing workload; a size with isolated spikes follows batch cycles.',
    get: d => (d.hapa_wash_dispatch || []).map(r => ({ y: r.iso_year, w: r.iso_week, s: canon(r.hapa_size), z: num(r.washed), c: num(r.cost) })).filter(r => r.y && r.w && r.s && r.z > 0) },
];
const yrwk = w => Number(w.end.slice(0, 4)) * 100 + (w.week || 0);
const canon = v => { const s = String(v ?? '').toLowerCase().replace(/\s+/g, ''); const m = /(\d{1,3})/.exec(s); return m ? m[1] + 's' : ''; };
export const byId = id => ANALYSES.find(a => a.id === id);

// ---------- run ----------
export async function run(a) {
  await ensure(a.tables, -Infinity, true);
  if (a.type === 'rsm') {
    const d = a.get(S.data), n = d.x.length; if (n < 12) return { a, n, short: true };
    const fit = quadFit(d.x, d.y, d.z), g = gridOf(fit, d.x, d.y, 30, a.goal === 'max' && a.unit === '%' ? 100 : Infinity), s = sample(d.x, d.y, d.z);
    return { a, n, fit, g, pts: s, d, results: rsmText(a, fit, g, d) };
  }
  if (a.type === 'anova') {
    const rows = a.get(S.data); if (rows.length < 30) return { a, n: rows.length, short: true };
    const cnt = new Map(); for (const r of rows) { const k = r.p + '|' + (r.y * 100 + r.w); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const ponds = [...new Set(rows.map(r => r.p))].map(p => [p, rows.filter(r => r.p === p).length]).filter(x => x[1] >= 20).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(x => x[0]);
    const weeks = [...new Set(rows.map(r => r.y * 100 + r.w))].sort((a, b) => a - b).slice(-40);
    const R = rows.filter(r => ponds.includes(r.p) && weeks.includes(r.y * 100 + r.w)); if (R.length < 30) return { a, n: R.length, short: true };
    const gz = ponds.map(p => weeks.map(w => { const c = R.filter(r => r.p === p && r.y * 100 + r.w === w); return c.length >= 3 ? mean(c.map(r => r.z)) : null; }));
    const z = R.map(r => r.z), mz = mean(z), sst = z.reduce((s, v) => s + (v - mz) ** 2, 0);
    const grpR2 = key => { const m = new Map(); R.forEach(r => { const k = key(r); (m.get(k) || m.set(k, []).get(k)).push(r.z); }); let sse = 0; m.forEach(arr => { const mm = mean(arr); arr.forEach(v => sse += (v - mm) ** 2); }); return 1 - sse / sst; };
    const rp = grpR2(r => r.p), rw = grpR2(r => r.y * 100 + r.w);
    let mu = mz, A = Object.fromEntries(ponds.map(p => [p, 0])), B = Object.fromEntries(weeks.map(w => [w, 0]));   // additive model by back-fitting
    for (let it = 0; it < 25; it++) { for (const p of ponds) { const c = R.filter(r => r.p === p); A[p] = mean(c.map(r => r.z - mu - B[r.y * 100 + r.w])); } for (const w of weeks) { const c = R.filter(r => r.y * 100 + r.w === w); B[w] = mean(c.map(r => r.z - mu - A[r.p])); } }
    let sse = 0; R.forEach(r => { sse += (r.z - mu - A[r.p] - B[r.y * 100 + r.w]) ** 2; }); const rt = 1 - sse / sst;
    const pm = ponds.map(p => [p, mean(R.filter(r => r.p === p).map(r => r.z))]).sort((x, y) => y[1] - x[1]), wm = weeks.map(w => [w, mean(R.filter(r => r.y * 100 + r.w === w).map(r => r.z))]).sort((x, y) => y[1] - x[1]);
    const lab = w => `${Math.floor(w / 100)}-W${w % 100}`, out = [], gzFill = gz.map((row, j) => row.map((v, i) => v ?? Math.max(0, Math.min(100, mu + A[ponds[j]] + B[weeks[i]])))), pts = { x: [], y: [], z: [] };
    gz.forEach((row, j) => row.forEach((v, i) => { if (v != null) { pts.x.push(i); pts.y.push(j); pts.z.push(v); } }));
    out.push(`${R.length.toLocaleString()} transfers, ${ponds.length} ponds, ${weeks.length} weeks. Average survival ${fmt(mz)}%.`);
    out.push(`Pond alone explains ${(rp * 100).toFixed(0)}% of the variation, week alone ${(rw * 100).toFixed(0)}%, and pond plus week together ${(rt * 100).toFixed(0)}%.`);
    out.push(`Best pond: ${pm[0][0]} (${fmt(pm[0][1])}%). Weakest pond: ${pm.at(-1)[0]} (${fmt(pm.at(-1)[1])}%). Best week: ${lab(wm[0][0])} (${fmt(wm[0][1])}%). Weakest week: ${lab(wm.at(-1)[0])} (${fmt(wm.at(-1)[1])}%).`);
    out.push(rp > rw * 1.5 ? 'Pond is the bigger driver: the differences are mostly between ponds, so the weak ponds are the place to act.' : rw > rp * 1.5 ? 'Week is the bigger driver: survival moves together across ponds, so look for farm-wide causes in the weak weeks.' : 'Pond and week matter about equally.');
    out.push(`Empty pond-weeks (fewer than 3 transfers) are filled on the mesh with the additive model estimate; dots mark the cells that were really measured.`);
    return { a, n: R.length, ponds, weeks, gz, gzFill, pts, xlab: weeks.map(lab), results: out, R, mu, pm, extra: { rp, rw, rt } };
  }
  const rows = a.get(S.data); if (rows.length < 5) return { a, n: rows.length, short: true };
  const weeks = [...new Set(rows.map(r => r.y * 100 + r.w))].sort((x, y) => x - y).slice(-40), W = rows.filter(r => weeks.includes(r.y * 100 + r.w));
  const sizes = [...new Set(W.map(r => r.s))].sort((x, y) => parseInt(x) - parseInt(y)), gz = sizes.map(s => weeks.map(w => W.filter(r => r.s === s && r.y * 100 + r.w === w).reduce((t, r) => t + r.z, 0)));
  const tot = gz.map(r => r.reduce((x, y) => x + y, 0)), all = tot.reduce((x, y) => x + y, 0), wk = weeks.map((w, i) => [w, gz.reduce((t, r) => t + r[i], 0)]), pk = [...wk].sort((x, y) => y[1] - x[1])[0], lab = w => `${Math.floor(w / 100)}-W${w % 100}`, cost = W.reduce((t, r) => t + (r.c || 0), 0), top = sizes.map((s, i) => [s, tot[i]]).sort((x, y) => y[1] - x[1])[0];
  const out = [`${all.toLocaleString()} hapas washed over ${weeks.length} weeks, about ${fmt(all / weeks.length)} per week.`, `Busiest week: ${lab(pk[0])} with ${pk[1].toLocaleString()} hapas.`, `Largest workload by size: ${top[0]} (${top[1].toLocaleString()} hapas, ${(top[1] / all * 100).toFixed(0)}% of all washed).`, `Amount paid for washing in this period: KES ${Math.round(cost).toLocaleString()}.`];
  return { a, n: W.length, sizes, weeks, gz, xlab: weeks.map(lab), results: out, W, tot, all, wk, cost, top };
}
function rsmText(a, f, g, d) {
  const u = a.unit, sig = f.p < 0.001 ? 'p < 0.001' : 'p = ' + f.p.toFixed(3), out = [];
  out.push(`Fit: ${f.n.toLocaleString()} records, R² = ${f.r2.toFixed(2)} (the surface explains ${(f.r2 * 100).toFixed(0)}% of the variation), ${f.p < 0.05 ? 'significant' : 'not significant'} (${sig}).`);
  out.push(a.goal === 'max' ? `Best point in the data range: ${fmt(g.best.x)} and ${fmt(g.best.y)}, predicted ${fmt(g.best.z)}${u}. Worst: ${fmt(g.low.z)}${u}.` : `Surface runs from ${fmt(g.low.z)}${u} to ${fmt(g.best.z)}${u}.`);
  out.push(f.r2 < 0.05 ? 'Verdict: weak. These two factors explain very little; use the scorecard as a description, not a target.' : f.r2 < 0.25 ? 'Verdict: modest. A guide only; confirm with a controlled trial.' : 'Verdict: useful. A sound target to test.');
  return out;
}
// ---------- business scorecard: the same result seen as input, output, profitability, production, decision, management and projection ----------
const KES = v => 'KES ' + Math.round(v).toLocaleString();
const spanWeeks = t => { const k = v => Math.floor(v / 100) * 52 + v % 100, a = (t || []).filter(Number.isFinite).map(k); return a.length ? Math.max(1, Math.max(...a) - Math.min(...a) + 1) : 0; };
const yr = (sw, n) => sw ? n / sw * 52 : 0;   // records per year at the current pace; 0 when the records have no dates
export const LENSES = ['Input', 'Output', 'Profitability', 'Production', 'Decision', 'Management', 'Projection'];
// Decision figures can be shown per day, week, month or year: f = share of a year, w = weeks, a = wording
export const PERIODS = { day: { f: 1 / 365, w: 1 / 7, a: 'a day', t: 'Day' }, week: { f: 7 / 365, w: 1, a: 'a week', t: 'Week' }, month: { f: 1 / 12, w: 52 / 12, a: 'a month', t: 'Month' }, year: { f: 1, w: 52, a: 'a year', t: 'Year' } };
export function business(r, as = {}, period = 'year') {
  const PP = PERIODS[period] || PERIODS.year, Pf = PP.f, Pw = PP.w, Pa = PP.a, num0 = x => Math.round(x * 100) / 100;
  const a = r.a, v = Number(as.v) > 0 ? Number(as.v) : 0, c = Number(as.c) > 0 ? Number(as.c) : 0, need = 'Enter a value per fry above to see KES.';
  const money = (x, per) => v ? `${KES(x)}${per || ''}` : need;
  const lowConf = r.fit && r.fit.r2 < 0.05 ? ' Low confidence: the model is weak.' : '';
  const row = (lens, text) => ({ lens, text });
  if (a.id === 'lake' || a.id === 'day3') {
    const d = r.d, g = r.g, n = d.x.length, sw = spanWeeks(d.t), bpy = yr(sw, n), stock = mean(d.y), s0 = mean(d.z), lake = a.id === 'lake', unit = lake ? 'batch' : 'hapa';
    let best = { out: -1 }; g.gy.forEach((y, j) => g.gx.forEach((x, i) => { const o = y * g.gz[j][i] / 100; if (o > best.out) best = { x, y, z: g.gz[j][i], out: o }; }));   // the point that gives the most surviving fish, not just the highest percentage
    const now = stock * s0 / 100, atBest = best.y * best.z / 100, dSurv = atBest - now, dStock = best.y - stock, below = d.z.filter(z => z < s0 - 10).length / n * 100, margin = dSurv * v - dStock * c;
    const edge = [best.x <= g.x0 * 1.001 || best.x >= g.x1 * 0.999, best.y <= g.y0 * 1.001 || best.y >= g.y1 * 0.999].some(Boolean), sg = x => (x >= 0 ? '+' : '−') + Math.abs(Math.round(x)).toLocaleString();
    return [
      row('Input', `Average ${unit}: ${Math.round(stock).toLocaleString()} fish stocked at ${fmt(mean(d.x))}${lake ? ' days in pond' : ' g'}.`),
      row('Output', `${fmt(s0)}% survive${lake ? ' to the lake' : ' to day 3'}: about ${Math.round(now).toLocaleString()} fish per ${unit}.`),
      row('Profitability', v || c ? `Each survival point = ${KES(stock * 0.01 * v)} per ${unit}. At the most-fish point the margin changes by ${KES(margin)} per ${unit}${c ? '' : ' (add a fry cost to include stocking savings)'}.` : need),
      row('Production', `Survivors per ${unit}: ${Math.round(now).toLocaleString()} now, ${Math.round(atBest).toLocaleString()} at the most-fish point (${sg(dSurv)}), stocking ${sg(dStock)} fish.${lowConf}`),
      row('Decision', `For the most surviving fish, target ${fmt(best.x)}${lake ? ' days in pond' : ' g stocking weight'} and about ${Math.round(best.y).toLocaleString()} fish per ${unit} (predicted ${fmt(best.z)}% survival).${edge ? ' This is at the edge of what has been tried: test a step towards it before going all the way.' : ''}`),
      row('Management', `${below.toFixed(0)}% of ${unit}s ended more than 10 points below average (under ${fmt(s0 - 10)}%). Review those first.`),
      row('Projection', bpy ? `At ${num0(bpy * Pf).toLocaleString()} ${lake ? 'batches' : 'hapas'} ${Pa}, moving all to the most-fish point: ${sg(dSurv * bpy * Pf)} surviving fish ${Pa}${v || c ? ', margin ' + KES(margin * bpy * Pf) : ''}.${lowConf}` : 'Needs dated records to project.')];
  }
  if (a.id === 'prodchain' || a.id === 'lakechain') {
    const d = r.d, g = r.g, n = d.x.length, mx = mean(d.x), my = mean(d.y), mz = mean(d.z), best = g.best, gain = Math.max(0, best.z - mz), chain = a.id === 'prodchain', zu = chain ? 'pieces to ponds' : 'pieces to the lake';
    const below = d.z.filter(z => z < mz * 0.9).length / n * 100, sgn = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2), edge = [best.x <= g.x0 * 1.001 || best.x >= g.x1 * 0.999, best.y <= g.y0 * 1.001 || best.y >= g.y1 * 0.999].some(Boolean);
    return [
      row('Input', `${n} weeks: average ${fmt(mx)}${chain ? '% hatch rate' : ' million stocked to ponds'} and ${fmt(my)}${chain ? ' g eggs/m²' : '% fingerling survival'}.`),
      row('Output', `Average ${fmt(mz * Pw)} million ${zu} ${Pa}.`),
      row('Profitability', v ? `Each extra million ${zu} is worth ${KES(1e6 * v)} at your value per fry.` : need),
      row('Production', `The fitted surface peaks at ${fmt(best.z * Pw)} million ${Pa} (${sgn(gain * Pw)} million against the average ${Pa})${edge ? ', at the edge of the data, so treat it as a direction, not a target' : ''}.${lowConf}`),
      row('Decision', `For the most ${zu}, aim for about ${fmt(best.x)}${chain ? '% hatch rate' : ' million stocked'} and ${fmt(best.y)}${chain ? ' g eggs/m²' : '% survival'}.`),
      row('Management', `${below.toFixed(0)}% of weeks were more than 10% below the average (${fmt(mz * 0.9 * Pw)} million ${Pa}). Review those weeks first.`),
      row('Projection', `Moving every week to the peak: about ${sgn(gain * Pw)} million ${zu} ${Pa}.`)];
  }
  if (a.id === 'salt') {
    const d = r.d, g = r.g, n = d.x.length, sw = spanWeeks(d.t), s0 = mean(d.z), best = g.best, gainPts = Math.max(0, best.z - s0);
    return [
      row('Input', `Average bath: salinity ${fmt(mean(d.x))} for ${fmt(mean(d.y))} minutes (${n} baths recorded).`),
      row('Output', `${fmt(s0)}% terminal survival on average.`),
      row('Profitability', v ? `Every 1,000 fry bathed: each point of survival = ${KES(10 * v)}.` : need),
      row('Production', `Best bath in the data range: salinity ${fmt(best.x)}, ${fmt(best.y)} min, predicted ${fmt(best.z)}%: +${fmt(gainPts)} points per fry bathed.${lowConf}`),
      row('Decision', `Standardise the bath near salinity ${fmt(best.x)} and ${fmt(best.y)} minutes, then confirm with a trial.`),
      row('Management', `${(d.z.filter(z => z < s0 - 10).length / n * 100).toFixed(0)}% of baths ended 10+ points under average. Check who ran them and the bath settings.`),
      row('Projection', `Per 100,000 fry bathed: +${Math.round(gainPts * 1000).toLocaleString()} fish${v ? ', about ' + KES(gainPts * 1000 * v) : ''}. ${sw ? `At the current pace (${num0(n / sw * Pw)} baths ${Pa}): +${Math.round(gainPts * 1000 * n / sw * Pw).toLocaleString()} fish ${Pa}${v ? ', about ' + KES(gainPts * 1000 * n / sw * Pw * v) : ''}.` : ''}${lowConf}`)];
  }
  if (a.id === 'audit') {
    const d = r.d, g = r.g, n = d.x.length, sw = spanWeeks(d.t), req = mean(d.y), absv = mean(d.z.map(Math.abs)), outside = d.z.filter(z => Math.abs(z) > 5).length / n * 100, miss = absv / 100 * req, apy = yr(sw, n);
    return [
      row('Input', `Average audit: ${Math.round(req).toLocaleString()} fish required at ${fmt(mean(d.x))} g.`),
      row('Output', `Count estimate is off by ${fmt(absv)}% on average.`),
      row('Profitability', c ? `A miscount of ${Math.round(miss).toLocaleString()} fish per audit is worth ${KES(miss * c)} of fry cost.` : 'Enter a cost per stocked fry above to see KES.'),
      row('Production', `About ${Math.round(miss).toLocaleString()} fish per audit are over or under counted.`),
      row('Decision', `Recount batches near ${fmt(g.best.x)} g with ~${fmt(g.best.y)} fish (counts run high) and near ${fmt(g.low.x)} g with ~${fmt(g.low.y)} fish (counts run low).${lowConf}`),
      row('Management', `${outside.toFixed(0)}% of audits are outside ±5%. Make this the audit pass mark.`),
      row('Projection', apy ? `At the current pace (${num0(apy * Pf)} audits ${Pa}): ${Math.round(miss * apy * Pf).toLocaleString()} fish miscounted${c ? ', about ' + KES(miss * apy * Pf * c) : ''}.` : 'Needs dated records to project.')];
  }
  if (a.id === 'pondweek') {
    const R = r.R, n = R.length, mz = mean(R.map(x => x.z)), sw = spanWeeks(R.map(x => x.y * 100 + x.w)), pm = r.pm, st = mean(R.map(x => x.k).filter(k => k > 0)) || 0;
    const weak = pm.filter(x => x[1] < mz - 2).slice(-3).reverse(), lostFish = pm.reduce((t, [p, m]) => m < mz ? t + (mz - m) / 100 * R.filter(x => x.p === p).reduce((q, x) => q + x.k, 0) : t, 0);
    return [
      row('Input', `${n.toLocaleString()} transfers from ${pm.length} ponds, about ${Math.round(st).toLocaleString()} fish stocked each.`),
      row('Output', `${fmt(mz)}% average survival. Best pond ${pm[0][0]} (${fmt(pm[0][1])}%), weakest ${pm.at(-1)[0]} (${fmt(pm.at(-1)[1])}%).`),
      row('Profitability', v ? `Ponds below average lose ${Math.round(lostFish).toLocaleString()} fish: ${KES(lostFish * v)} over ${sw} weeks.` : need),
      row('Production', `If weak ponds reached the average: +${Math.round(lostFish).toLocaleString()} fish over ${sw} weeks.`),
      row('Decision', r.extra.rp > r.extra.rw * 1.5 ? `Act on the ponds: ${weak.map(x => x[0]).join(', ') || 'none clearly weak'}.` : r.extra.rw > r.extra.rp * 1.5 ? 'Act on the weeks: survival moves together across ponds, so look for farm-wide causes.' : `Both matter: fix ${weak.map(x => x[0]).join(', ') || 'weak ponds'} and check the weak weeks.`),
      row('Management', `Pond explains ${(r.extra.rp * 100).toFixed(0)}% of the variation, week ${(r.extra.rw * 100).toFixed(0)}%. Review ${weak.map(x => x[0]).join(', ') || 'no pond'} monthly.`),
      row('Projection', sw ? `Closing the gap in weak ponds: about +${Math.round(lostFish * 52 / sw * Pf).toLocaleString()} fish ${Pa}${v ? ', ' + KES(lostFish * 52 / sw * Pf * v) : ''}.` : 'Needs dated records to project.')];
  }
  if (a.id === 'hapas') {
    const per = r.all / r.weeks.length, hap = r.cost && r.all ? r.cost / r.all : 0, wk = r.wk.map(x => x[1]), h = holt(wk.length >= 8 ? wk : [...wk, ...wk, ...wk], 4), next = h.fc.map(x => Math.max(0, x.f)), nsum = next.reduce((x, y) => x + y, 0), pk = Math.max(...wk);
    return [
      row('Input', `${r.all.toLocaleString()} hapas washed in ${r.weeks.length} weeks (${Math.round(per).toLocaleString()} a week).`),
      row('Output', `Busiest week ${pk.toLocaleString()} hapas; quietest ${Math.min(...wk).toLocaleString()}.`),
      row('Profitability', `Wash cost ${KES(r.cost)} in the period${hap ? `, ${KES(hap)} per hapa` : ''}; about ${KES(r.cost / r.weeks.length)} a week.`),
      row('Production', `${r.top[0]} is the biggest workload: ${(r.top[1] / r.all * 100).toFixed(0)}% of all hapas washed.`),
      row('Decision', `Staff and budget the wash line for ${pk.toLocaleString()} hapas in a peak week, not the ${Math.round(per).toLocaleString()} average.`),
      row('Management', `Peak weeks run ${(pk / per).toFixed(1)}× the average. Plan washing ahead of batch cycles.`),
      row('Projection', `Trend forecast: about ${Math.round(nsum / 4 * Pw).toLocaleString()} hapas ${Pa}${hap ? ', ' + KES(nsum / 4 * Pw * hap) : ''} (from the next 4 forecast weeks).`)];
  }
  return [];
}
// ---------- MATLAB script ----------
const arr = (a, d = 4) => '[' + a.map(v => v == null ? 'NaN' : +v.toFixed(d)).join(' ') + ']';
export function matlabScript(r) {
  const a = r.a, today = new Date().toISOString().slice(0, 10), head = `% BP Master: ${a.title}\n% Generated ${today}. Run in MATLAB (Statistics and Machine Learning Toolbox for fitlm).\n`;
  if (a.type === 'rsm') {
    const all = a.get(S.data), s = sample(all.x, all.y, all.z, 3000), g = r.g;
    return head + `x = ${arr(s.x)}';\ny = ${arr(s.y)}';\nz = ${arr(s.z)}';\ntbl = table(x, y, z);\nmdl = fitlm(tbl, 'z ~ x + y + x^2 + y^2 + x:y')   % z = c0 + c1*x + c2*y + c3*x^2 + c4*y^2 + c5*x*y\n[gx, gy] = meshgrid(linspace(${+g.x0.toFixed(4)}, ${+g.x1.toFixed(4)}, 30), linspace(${+g.y0.toFixed(4)}, ${+g.y1.toFixed(4)}, 30));\ngz = reshape(predict(mdl, table(gx(:), gy(:), 'VariableNames', {'x', 'y'})), size(gx));\nfigure; surf(gx, gy, gz); shading interp; colormap(turbo); colorbar; hold on;\nscatter3(x, y, z, 6, 'k', 'filled');\nxlabel('${a.xl}'); ylabel('${a.yl}'); zlabel('${a.zl}'); title('${a.title}');\n% mesh(gx, gy, gz) draws the same surface as a wire mesh\n`;
  }
  const Z = r.gz.map(row => '[' + row.map(v => v == null ? 'NaN' : +v.toFixed(2)).join(' ') + ']').join(';\n     ');
  const yl = a.type === 'anova' ? r.ponds : r.sizes;
  return head + `Z = [${Z}];   % rows: ${a.yl}, columns: ${a.xl}\nxlab = ${'{' + r.xlab.map(s => `'${s}'`).join(', ') + '}'};\nylab = ${'{' + yl.map(s => `'${s}'`).join(', ') + '}'};\nfigure; surf(Z); shading interp; colormap(turbo); colorbar;\nxticks(1:numel(xlab)); xticklabels(xlab); xtickangle(45); yticks(1:numel(ylab)); yticklabels(ylab);\nxlabel('${a.xl}'); ylabel('${a.yl}'); zlabel('${a.zl}'); title('${a.title}');\n% mesh(Z) draws the same data as a wire mesh\n`;
}
// the fitted equation with real numbers, for display
export function equation(f, a) { const t = (v, s) => `${v < 0 ? '− ' : '+ '}${fmt(Math.abs(v))}${s}`; return `${a.zl.split(' (')[0]} = ${fmt(f.c[0])} ${t(f.c[1], '·x')} ${t(f.c[2], '·y')} ${t(f.c[3], '·x²')} ${t(f.c[4], '·y²')} ${t(f.c[5], '·x·y')}`; }
