// Day-3 recounts vs terminal (22-day) survival of the same hapas, by month.
// Day-3 survival: 3-Day Pond Survival (Recounts). Terminal survival: VF Hatchery Masterfile, Fingerling Transfer Worksheet tab (matched on pond + hapa, the transfer
// following the recount); the salt-bath file's terminal survival fills in hapas that are not in the Masterfile yet.
<<<<<<< HEAD
import * as T from './stats.js?v=202612071905';
=======
import * as T from './stats.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
const { fp, fn, fpc, describe } = T;
const uniqRecounts = rows => { const m = new Map(); for (const r of rows || []) m.set(`${r.unit || r.pond + '-' + r.hapa}|${String(r.recount_date).slice(0, 10)}`, r); return [...m.values()]; };   // one recount per pond-hapa and date
const num = v => { if (v == null || v === '') return null; const x = Number(String(v).replace(/[^0-9.\-eE]/g, '')); return Number.isFinite(x) ? x : null; };
const frac = v => { const x = num(v); return x == null ? null : x; };   // survival is stored as a fraction; used exactly as stored (values above 100% are kept, never rescaled), so the app matches a manual average
const day = s => { const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(t) ? t / 864e5 : null; };
const key = (p, h) => `${String(p || '').trim().toUpperCase()}|${num(h)}`;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = ym => { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1]} ${y}`; };

// all matched hapas (grouped by the month the hapa was transferred to the lake; the day-3 recount happened about 19 days earlier)
export function recountPairs(D) {
  const lake = new Map(), bath = new Map();
  for (const r of D.transfer_to_lake || []) { const s = frac(r.survival), d = day(r.date_stocked_to_lake); if (s == null || d == null) continue; const k = key(r.pond, r.hapa_no); (lake.get(k) || lake.set(k, []).get(k)).push({ d, s }); }
  for (const r of D.salt_bath || []) { const s = frac(r.terminal_survival); if (s == null) continue; bath.set(key(r.pond, r.hapa_no) + '|' + String(r.stocking_date || '').slice(0, 10), s); }
  const out = [];
  for (const r of uniqRecounts(D.day3_recounts)) {
    const d3 = frac(r.survival), rd = day(r.recount_date); if (d3 == null || rd == null) continue;
    const k = key(r.pond, r.hapa);
    let term = null, via = null, td = null;
    const c = (lake.get(k) || []).filter(x => x.d > rd && x.d <= rd + 45).sort((a, b) => a.d - b.d)[0];
    if (c) { term = c.s; via = 'Masterfile'; td = c.d; } else if (bath.has(k + '|' + String(r.stocking_date || '').slice(0, 10))) { term = bath.get(k + '|' + String(r.stocking_date || '').slice(0, 10)); via = 'Salt bath file'; const sd = day(r.stocking_date); td = (sd ?? rd - 3) + 22; }
    if (td == null) td = rd + 19;   // not transferred / not matched yet: expected transfer about 22 days after stocking
    out.push({ rd: String(r.recount_date).slice(0, 10), td, ym: new Date(td * 864e5).toISOString().slice(0, 7), id: `${String(r.pond).toUpperCase()}-${num(r.hapa) ?? r.hapa}`, pond: String(r.pond).toUpperCase(), d3, term, via });
  }
  return out;
}
export const recountMonths = D => { const m = new Map(); for (const p of recountPairs(D)) if (p.term != null) m.set(p.ym, (m.get(p.ym) || 0) + 1); return [...m.keys()].sort().reverse(); };

// the analysis for one month, in the same shape as the Statistics catalogue ({ title, objective, n, stats, chart, table, comment })
export function recountTerminal(D, ym, wi = null) {
  const all = recountPairs(D).filter(p => p.ym === ym), recounted = all.length, matched = all.filter(p => p.term != null);
  const ok = matched.filter(p => p.d3 >= 0 && p.term >= 0), over = ok.filter(p => p.d3 > 1 || p.term > 1).length;   // every matched hapa is used, including survivals above 100%
  const title = `Day-3 recount vs terminal survival, hapas transferred to the lake in ${monthLabel(ym)}, `, objective = 'Compare the 3-day recount survival of each recounted hapa with its terminal (22-day) survival, week by week of transfer: variability of each curve (coefficient of variation) and the correlation between the two.';
  const base = { id: 'recount_terminal', group: 'Nursery', title, objective, ym };
  if (ok.length < 3) return { ...base, n: ok.length, stats: [['Hapas recounted', recounted], ['Matched to terminal survival', matched.length]], chart: null, table: null,
    comment: `Too few records (${ok.length} matched hapas) to calculate the coefficient of variation and correlation. Hapas are matched when they appear in both the 3-Day Survival file and the Fingerling Transfer Worksheet tab; import both files to complete the month.` };
  const mean = v => v.reduce((x, y) => x + y, 0) / v.length, sd = v => v.length > 1 ? Math.sqrt(v.reduce((x, y) => x + (y - mean(v)) ** 2, 0) / (v.length - 1)) : null;
  const cv = v => (v.length > 1 && mean(v) ? sd(v) / mean(v) : null);
  const corr = (x, y) => { if (x.length < 3) return null; const sx = sd(x), sy = sd(y); if (!sx || !sy) return null; const mx = mean(x), my = mean(y); return x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / ((x.length - 1) * sx * sy); };
  const strength = r => r == null ? '' : Math.abs(r) >= 0.7 ? 'strong' : Math.abs(r) >= 0.4 ? 'moderate' : Math.abs(r) >= 0.2 ? 'weak' : 'no clear';
  const pc1 = v => v == null ? '–' : (v * 100).toFixed(1) + '%', rr = v => v == null ? '–' : v.toFixed(2);
  const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], fd = t => { const d = new Date(t * 864e5); return d.getUTCDate() + ' ' + MS[d.getUTCMonth()]; };
  const isoWeek = t => { const th = t - ((t + 3) % 7) + 3, y0 = new Date(th * 864e5).getUTCFullYear(), jan4 = Date.UTC(y0, 0, 4) / 864e5; return 1 + Math.floor((th - (jan4 - ((jan4 + 3) % 7) + 3)) / 7); };
  // weekly breakdown: every recounted hapa is its own point (pond-hapa), grouped by the week it was transferred to the lake after its 22 days
  const idOrder = (a, b) => a.td - b.td || a.id.localeCompare(b.id, undefined, { numeric: true });
  const wk = new Map(); for (const p of ok) { const ws = Math.floor(p.td) - ((Math.floor(p.td) + 3) % 7); (wk.get(ws) || wk.set(ws, []).get(ws)).push(p); }
  const weeks = [...wk.keys()].sort((a, b) => a - b).map(ws => { const g = wk.get(ws).sort(idOrder), ds = g.map(x => x.td), lo = Math.max(ws, Math.min(...ds)), hi = Math.min(ws + 6, Math.max(...ds)), a3 = g.map(x => x.d3), at = g.map(x => x.term);
    return { g, w: 'W' + isoWeek(ws), range: fd(lo) + (hi > lo ? ' - ' + fd(hi) : ''), a3, at, m3: mean(a3), mt: mean(at), c3: cv(a3), ct: cv(at), r: corr(a3, at) }; });
  const d3 = ok.map(p => p.d3), tm = ok.map(p => p.term), m3 = mean(d3), mt = mean(tm), c3 = cv(d3), ct = cv(tm), r = corr(d3, tm), sorted = [...ok].sort(idOrder);
  const line = (g, x) => ({ kind: 'line', cats: g.map(p => p.id), series: [['Day-3 survival', g.map(p => p.d3), 'CB8306'], ['Terminal (22-day) survival', g.map(p => p.term), '0E812E']], x, y: 'Survival (%)', pct: true, min: 0, max: Math.max(1, ...g.map(p => Math.max(p.d3, p.term))), maxLabels: 400 });
  const rel = x => x == null ? 'no correlation (fewer than 3 hapas)' : (strength(x) === 'no clear' ? 'no clear relationship' : 'a ' + strength(x) + (x < 0 ? ' negative' : '') + ' relationship');
  const idOrder2 = (a, b) => a.td - b.td || a.id.localeCompare(b.id, undefined, { numeric: true });
  const weekOpts = [{ value: '', label: 'Whole month' }, ...weeks.map((x, i) => ({ value: i, label: `${x.w}: ${x.range}` }))];
  if (wi !== null && wi !== '' && weeks[wi]) {   // one week: every recounted pond-hapa of that week is a point on the two curves
    const sw = weeks[wi], g = [...sw.g].sort(idOrder2), cvTxt = `coefficient of variation ${pc1(sw.c3)} for the 3-day survival curve and ${pc1(sw.ct)} for the 22-day survival curve; correlation between the two r = ${rr(sw.r)}, ${rel(sw.r)}.`;
    return { ...base, n: g.length, weekOpts, wk: +wi, comment: `Hapas recounted at 3 days and transferred to the lake in ${monthLabel(ym)}, ${sw.w} (${sw.range}): ${cvTxt}` + (over ? ` ${over} matched hapa${over > 1 ? 's' : ''} in the month with a survival above 100% (check the recount or entry) ${over > 1 ? 'are' : 'is'} included in these figures.` : ''),
      stats: [['CV 3-day survival', pc1(sw.c3)], ['CV 22-day survival', pc1(sw.ct)], ['Correlation r', rr(sw.r)]],
      charts: [{ kind: 'line', cats: g.map(p => p.id), series: [['3-day survival', g.map(p => p.d3), 'CB8306'], ['22-day survival', g.map(p => p.term), '0E812E']], x: `Pond-hapa, in order of transfer to the lake (${monthLabel(ym)}, ${sw.w}: ${sw.range})`, y: 'Survival (%)', pct: true, min: 0, max: Math.max(1, ...g.map(p => Math.max(p.d3, p.term))), maxLabels: 400 }] };
  }
  const w3 = weeks.map(x => x.m3), wt = weeks.map(x => x.mt), k3 = cv(w3), kt = cv(wt), kr = corr(w3, wt), span = weeks.length ? `${weeks[0].range.split(' - ')[0]} to ${weeks.at(-1).range.split(' - ').at(-1)}` : '';
  const comment = `Hapas recounted at 3 days and transferred to the lake in ${monthLabel(ym)}, by week of transfer (${weeks.map(x => x.w).join(', ')}). ` + (weeks.length < 3 ? `Only ${weeks.length} week${weeks.length > 1 ? 's' : ''} in the month, so the coefficient of variation and correlation between weeks cannot be calculated yet.` : `Coefficient of variation: ${pc1(k3)} for the 3-day survival curve and ${pc1(kt)} for the 22-day survival curve. Correlation between the two curves: r = ${rr(kr)}, ${rel(kr)}.`) + (over ? ` ${over} matched hapa${over > 1 ? 's' : ''} with a survival above 100% (check the recount or entry) ${over > 1 ? 'are' : 'is'} included in these figures.` : '');
  return { ...base, n: ok.length, weekOpts, wk: null, comment,
    stats: [['CV 3-day survival', pc1(k3)], ['CV 22-day survival', pc1(kt)], ['Correlation r', rr(kr)]],
    charts: [{ kind: 'line', cats: weeks.map(x => x.w), series: [['3-day survival', w3, 'CB8306'], ['22-day survival', wt, '0E812E']], x: `Week of transfer to the lake, ${monthLabel(ym)} (${span})`, y: 'Average survival (%)', pct: true, min: 0, max: Math.max(1, ...w3, ...wt), maxLabels: 12 }] };
}

// average terminal (22-day) survival per month of transfer to the lake (Masterfile, Fingerling Transfer Worksheet tab)
export function terminalByMonth(D) {
  const m = new Map();
  for (const r of D.transfer_to_lake || []) { const v = frac(r.survival), ym = String(r.date_stocked_to_lake || '').slice(0, 7); if (v == null || v < 0 || !/^\d{4}-\d\d$/.test(ym)) continue; const o = m.get(ym) || { sum: 0, n: 0 }; o.sum += v; o.n++; m.set(ym, o); }
  return [...m.keys()].sort().map(ym => ({ ym, avg: m.get(ym).sum / m.get(ym).n, n: m.get(ym).n }));
}

// terminal survival by pond for each month of transfer to the lake (Masterfile; the salt-bath file fills in hapas that are not in the Masterfile yet)
export function pondsByMonth(D) {
  const seen = new Set(), rows = [], add = (pond, hapa, ym, v, via, dt) => { if (v == null || v < 0 || !/^\d{4}-\d\d$/.test(ym)) return; rows.push({ pond: String(pond || '(no pond)').trim().toUpperCase(), hapa, ym, v, via, dt }); };
  for (const r of D.transfer_to_lake || []) { const ym = String(r.date_stocked_to_lake || '').slice(0, 7); seen.add(key(r.pond, r.hapa_no) + '|' + ym); add(r.pond, r.hapa_no, ym, frac(r.survival), 'Masterfile', String(r.date_stocked_to_lake || '').slice(0, 10)); }
  for (const r of D.salt_bath || []) { const d = day(r.stocking_date || r.date_treated); if (d == null) continue; const ym = new Date((d + 22) * 864e5).toISOString().slice(0, 7); if (seen.has(key(r.pond, r.hapa_no) + '|' + ym)) continue; add(r.pond, r.hapa_no, ym, frac(r.terminal_survival), 'Salt bath file', new Date((d + 22) * 864e5).toISOString().slice(0, 10)); }
  const by = new Map(); for (const r of rows) { (by.get(r.ym) || by.set(r.ym, []).get(r.ym)).push(r); }
  return by;
}
