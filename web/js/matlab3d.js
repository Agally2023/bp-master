// 3D analyses in the style of MATLAB: quadratic response surfaces (fitlm 'quadratic'), a two-way mesh with ANOVA shares, and descriptive meshes.
// Pure maths + the .m script writer; the drawing is in views/matlab.js.
import { S, ensure } from './state.js?v=202612071905';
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
export function gridOf(fit, X, Y, N = 30) {
  const x0 = pct(X, 0.05), x1 = pct(X, 0.95), y0 = pct(Y, 0.05), y1 = pct(Y, 0.95), gx = Array.from({ length: N }, (_, i) => x0 + (x1 - x0) * i / (N - 1)), gy = Array.from({ length: N }, (_, i) => y0 + (y1 - y0) * i / (N - 1));
  const gz = gy.map(y => gx.map(x => fit.pred(x, y))); let best = { z: -Infinity }, low = { z: Infinity };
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
    get: d => { const o = { x: [], y: [], z: [] }; for (const r of d.transfer_to_lake || []) { const x = num(r.pond_stage_doc), y = num(r.pcs_stocked), z = surv(r.survival); if (x > 0 && x < 80 && y > 0 && z != null) { o.x.push(x); o.y.push(y); o.z.push(z); } } return o; } }),
  RSM({ id: 'day3', title: 'Day-3 survival: stocking weight and number', short: 'Day-3 survival surface', tables: ['day3_recounts'], xl: 'Stocking ABW (g)', yl: 'Fish stocked in hapa', zl: 'Day-3 survival (%)', goal: 'max', unit: '%',
    objective: 'Find the stocking size and stocking number that give the best survival on day 3 after stocking.',
    use: 'Use the peak as the target range for fry size and hapa loading. A flat surface means the two factors are not what decides day-3 survival; look at handling, water and temperature instead.',
    get: d => { const o = { x: [], y: [], z: [] }; for (const r of d.day3_recounts || []) { const x = num(r.in_abw), y = num(r.in_fish_no), z = surv(r.survival); if (x > 0 && y > 0 && z != null && z >= 20) { o.x.push(x); o.y.push(y); o.z.push(z); } } return o; } }),
  RSM({ id: 'salt', title: 'Salt bath: salinity and bath time against terminal survival', short: 'Salt bath surface', tables: ['salt_bath'], xl: 'Bath salinity', yl: 'Bath time (min)', zl: 'Terminal survival (%)', goal: 'max', unit: '%',
    objective: 'Check whether stronger or longer salt baths are linked to better terminal survival, and where the best combination lies.',
    use: 'A clear peak gives a salinity and time to standardise. A flat or weak fit means the bath settings used so far are too similar, or other factors dominate, so vary them in a controlled trial before changing the protocol.',
    get: d => { const o = { x: [], y: [], z: [] }; for (const r of d.salt_bath || []) { const x = num(r.bath_salinity), y = num(r.bath_time_min), z = surv(r.terminal_survival); if (x > 0 && y > 0 && z != null) { o.x.push(x); o.y.push(y); o.z.push(z); } } return o; } }),
  RSM({ id: 'audit', title: 'Stocking count error: fish size and required number', short: 'Stocking error surface', tables: ['stocking_audits'], xl: 'ABW (g)', yl: 'Required fish number', zl: 'Estimate vs target variance (%)', goal: 'zero', unit: '%',
    objective: 'Find the fish sizes and batch sizes where the stocking count estimate drifts furthest from the target, so those batches get a recount.',
    use: 'Flat near zero is good. Raised or sunken parts of the surface are the size and number combinations where counts are over or under the target: focus audits and recounts there.',
    get: d => { const o = { x: [], y: [], z: [] }; for (const r of d.stocking_audits || []) { const x = num(r.abw), y = num(r.req), v = num(r.variance); if (x > 0 && y > 0 && v != null && Math.abs(v) < 1) { o.x.push(x); o.y.push(y); o.z.push(v * 100); } } return o; } }),
  { id: 'pondweek', type: 'anova', title: 'Terminal survival by pond and week (mesh)', short: 'Pond by week mesh', tables: ['transfer_to_lake'], xl: 'ISO week (year-week)', yl: 'Pond', zl: 'Mean survival (%)', unit: '%',
    objective: 'Separate how much of the variation in terminal survival comes from which pond the fish were in, and how much from the week they were transferred.',
    use: 'If pond explains most of the variation, fix or study the weak ponds. If week explains most, look for farm-wide causes such as weather, feed or water in the weak weeks.',
    get: d => (d.transfer_to_lake || []).map(r => ({ p: r.pond, y: r.iso_year, w: r.iso_week, z: surv(r.survival) })).filter(r => r.p && r.y && r.w && r.z != null) },
  { id: 'hapas', type: 'grid', title: 'Hapas washed by week and size (mesh)', short: 'Hapa washing mesh', tables: ['hapa_wash_dispatch'], xl: 'ISO week (year-week)', yl: 'Hapa size', zl: 'Hapas washed', unit: '',
    objective: 'See the washing workload for every week and hapa size at once, to spot peaks, gaps and the sizes that drive the work and the cost.',
    use: 'Peaks show the weeks to staff and budget for. A size that is high every week is the standing workload; a size with isolated spikes follows batch cycles.',
    get: d => (d.hapa_wash_dispatch || []).map(r => ({ y: r.iso_year, w: r.iso_week, s: canon(r.hapa_size), z: num(r.washed), c: num(r.cost) })).filter(r => r.y && r.w && r.s && r.z > 0) },
];
const canon = v => { const s = String(v ?? '').toLowerCase().replace(/\s+/g, ''); const m = /(\d{1,3})/.exec(s); return m ? m[1] + 's' : ''; };
export const byId = id => ANALYSES.find(a => a.id === id);

// ---------- run ----------
export async function run(a) {
  await ensure(a.tables);
  if (a.type === 'rsm') {
    const d = a.get(S.data), n = d.x.length; if (n < 12) return { a, n, short: true };
    const fit = quadFit(d.x, d.y, d.z), g = gridOf(fit, d.x, d.y), s = sample(d.x, d.y, d.z);
    return { a, n, fit, g, pts: s, results: rsmText(a, fit, g, d) };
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
    return { a, n: R.length, ponds, weeks, gz, gzFill, pts, xlab: weeks.map(lab), results: out, extra: { rp, rw, rt } };
  }
  const rows = a.get(S.data); if (rows.length < 5) return { a, n: rows.length, short: true };
  const weeks = [...new Set(rows.map(r => r.y * 100 + r.w))].sort((x, y) => x - y).slice(-40), W = rows.filter(r => weeks.includes(r.y * 100 + r.w));
  const sizes = [...new Set(W.map(r => r.s))].sort((x, y) => parseInt(x) - parseInt(y)), gz = sizes.map(s => weeks.map(w => W.filter(r => r.s === s && r.y * 100 + r.w === w).reduce((t, r) => t + r.z, 0)));
  const tot = gz.map(r => r.reduce((x, y) => x + y, 0)), all = tot.reduce((x, y) => x + y, 0), wk = weeks.map((w, i) => [w, gz.reduce((t, r) => t + r[i], 0)]), pk = [...wk].sort((x, y) => y[1] - x[1])[0], lab = w => `${Math.floor(w / 100)}-W${w % 100}`, cost = W.reduce((t, r) => t + (r.c || 0), 0), top = sizes.map((s, i) => [s, tot[i]]).sort((x, y) => y[1] - x[1])[0];
  const out = [`${all.toLocaleString()} hapas washed over ${weeks.length} weeks, about ${fmt(all / weeks.length)} per week.`, `Busiest week: ${lab(pk[0])} with ${pk[1].toLocaleString()} hapas.`, `Largest workload by size: ${top[0]} (${top[1].toLocaleString()} hapas, ${(top[1] / all * 100).toFixed(0)}% of all washed).`, `Amount paid for washing in this period: KES ${Math.round(cost).toLocaleString()}.`];
  return { a, n: W.length, sizes, weeks, gz, xlab: weeks.map(lab), results: out };
}
function rsmText(a, f, g, d) {
  const out = [], u = a.unit, sig = f.p < 0.001 ? 'p < 0.001' : 'p = ' + f.p.toFixed(3);
  out.push(`${f.n.toLocaleString()} records. The quadratic surface explains ${(f.r2 * 100).toFixed(1)}% of the variation (R² = ${f.r2.toFixed(3)}, adjusted ${f.adj.toFixed(3)}); the model test is ${f.p < 0.05 ? 'significant' : 'not significant'} (F = ${fmt(f.F)}, ${sig}). Typical error ±${fmt(f.rmse)}${u}.`);
  const dx = (f.c[1] + 2 * f.c[3] * f.mx + f.c[5] * f.my) * f.sx, dy = (f.c[2] + 2 * f.c[4] * f.my + f.c[5] * f.mx) * f.sy;
  const dir = (v, name) => Math.abs(v) < 0.05 * Math.max(f.sz, 1e-9) ? `${name}: almost no effect near the average` : `${name}: +1 standard deviation changes ${a.zl.split(' (')[0].toLowerCase()} by ${v > 0 ? '+' : ''}${fmt(v)}${u} near the average`;
  out.push(dir(dx, a.xl) + '. ' + dir(dy, a.yl) + '.');
  if (a.goal === 'max') {
    out.push(`Best point on the surface inside the observed range: ${a.xl} ${fmt(g.best.x)} and ${a.yl.toLowerCase()} ${fmt(g.best.y)}, predicted ${fmt(g.best.z)}${u}. Lowest: ${fmt(g.low.z)}${u} at ${fmt(g.low.x)} and ${fmt(g.low.y)}.`);
  } else out.push(`The surface runs from ${fmt(g.low.z)}${u} to ${fmt(g.best.z)}${u}. Largest positive drift at ${a.xl} ${fmt(g.best.x)} and ${a.yl.toLowerCase()} ${fmt(g.best.y)}; largest negative drift at ${fmt(g.low.x)} and ${fmt(g.low.y)}.`);
  if (f.stat) { const inside = f.stat.x >= g.x0 && f.stat.x <= g.x1 && f.stat.y >= g.y0 && f.stat.y <= g.y1; out.push(`Stationary point (where the slope is zero): ${f.stat.kind}, ${inside ? 'inside' : 'outside'} the observed range, at ${fmt(f.stat.x)} and ${fmt(f.stat.y)}${inside ? ` with a predicted ${fmt(f.stat.z)}${u}` : '. Outside the data, so do not trust it: use the best point inside the range'}.`); }
  out.push(f.r2 < 0.05 ? 'Verdict: weak. These two factors explain very little here, so other causes decide the result. Treat the surface as a description, not a recommendation.' : f.r2 < 0.25 ? 'Verdict: modest. The factors matter a little; use the surface as a guide and confirm in a controlled trial.' : 'Verdict: useful. The factors explain a real share of the result; the best region is a sound target to test.');
  return out;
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
