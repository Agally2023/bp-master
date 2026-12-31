import { S } from './state.js?v=202612311200';
// Weekly analytics for the dashboard & report preview. Mirrors engine/bpm/analytics.py.
import { mean, sum, weekRange } from './util.js?v=202612311200';
import { MONTHS, dayShort } from './period.js?v=202612311200';
const inWeek = (rows, y, w) => (rows || []).filter(r => r.iso_year === y && r.iso_week === w);
// Weekly tables that have no rows for the selected week show the latest earlier week that has some (flagged via asOf).
const lastWk = (rows, y, w) => { rows = rows || []; if (rows.some(r => r.iso_year === y && r.iso_week === w)) return { y, w, stale: false }; const k = y * 1000 + w; const m = Math.max(0, ...rows.map(r => (r.iso_year || 0) * 1000 + (r.iso_week || 0)).filter(v => v < k)); return m ? { y: Math.floor(m / 1000), w: m % 1000, stale: true } : { y, w, stale: false }; };
export const asOfNote = (a, w) => a && a.stale ? `No week ${w} data yet - showing latest available: week ${a.w}` : '';
const inYear = (rows, y) => (rows || []).filter(r => r.iso_year === y);
const group = (rows, f) => { const m = new Map(); for (const r of rows) { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const weeksTo = (week, n) => Array.from({ length: Math.min(n, week) }, (_, i) => week - Math.min(n, week) + 1 + i);
const wl = w => S.period === 'quarter' ? 'Q' + w : S.period === 'month' || S.period === 'year' ? (MONTHS[w - 1] || 'M' + w).slice(0, 3) : S.period === 'day' ? dayShort(S.week.y, w) : String(w);
export const STAGES = ['Stage 2', 'Stage 3', 'Early Stage 4', 'Late Stage 4', 'Stage 1', 'Fry'];
export const REASONS = [['Lunch break', /lunch/], ['Breakfast / tea break', /breakfast|tea/], ['Stocking / transfer duties', /stock|transfer/], ['Recount / sampling', /recount|sampl/], ['Meeting', /meeting|briefing/], ['Sump / maintenance', /sump|repair|maint/], ['Leave / sickness', /sick|leave|off duty|absent/], ['Washroom', /wash ?room|toilet|restroom/], ['Harvest / feeding', /harvest|feed/]];

export function weeksAvailable(data) {          // [{y,w}] with any data, newest first
  const s = new Set();
  for (const k of ['workstation_audits', 'biosecurity_audits', 'parasitology_samples', 'stocking_audits', 'bottom_rope_audits', 'day3_recounts', 'fry_transfers', 'egg_volumetric_jars'])
    for (const r of data[k] || []) if (r.iso_year && r.iso_week) s.add(r.iso_year * 1000 + r.iso_week);
  return [...s].sort((a, b) => b - a).map(v => ({ y: Math.floor(v / 1000), w: v % 1000 }));
}

export function workstation(data, y, w, n = 13) {
  const d = inYear(data.workstation_audits, y), g = group(d, r => r.iso_week);
  const weeks = weeksTo(w, n);
  const trend = weeks.map(x => g.has(x) ? mean(g.get(x).map(r => r.score)) : null);
  const wkNC = lastWk((data.workstation_audits || []).filter(r => r.score < 1), y, w), nc = inWeek(data.workstation_audits, wkNC.y, wkNC.w).filter(r => r.score < 1).sort((a, b) => (a.audit_date + (a.audit_time || '')).localeCompare(b.audit_date + (b.audit_time || '')));
  const reasons = {}; for (const r of nc) { const t = String(r.reason || '').trim().toLowerCase(); if (!t || ['n/a', 'none'].includes(t)) continue; const hit = REASONS.filter(([, rx]) => rx.test(t)).map(x => x[0]); for (const k of hit.length ? hit : ['Other']) reasons[k] = (reasons[k] || 0) + 1; }
  return { labels: weeks.map(wl), trend, current: trend.at(-1), nc, ncAsOf: wkNC, reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 3), audits: inWeek(data.workstation_audits, y, w).length };
}

// How often each incubation (RAS) led to a non-conformance, over every week of the year up to the selected week.
export function wsFrequency(data, y, w) {
  const all = inYear(data.workstation_audits, y).filter(r => r.iso_week <= w).map(r => ({ ...r, unit: String(r.ras || '?').replace(/\s+/g, '').toUpperCase() }));
  const first = all.length ? Math.min(...all.map(r => r.iso_week)) : w, weeks = weeksTo(w, Math.min(52, w - first + 1));
  const units = [...new Set(all.map(r => r.unit))].sort();
  const rows = units.map(u => {
    const d = all.filter(r => r.unit === u), bad = d.filter(r => r.score < 1), byW = group(d, r => r.iso_week), badW = group(bad, r => r.iso_week);
    return { unit: u, audits: d.length, nc: bad.length, rate: d.length ? bad.length / d.length : null, weeksAudited: byW.size, weeksNC: badW.size, islands: sum(bad.map(r => +r.noncompliant_islands || 0)), series: weeks.map(x => byW.has(x) ? (badW.get(x) || []).length : null) };
  }).sort((a, b) => b.nc - a.nc);
  // personnel: who was responsible for the non-conforming audits and for which reasons (every reason, all weeks to date)
  const bad = all.filter(r => r.score < 1), cls = r => { const t = String(r.reason || '').trim().toLowerCase(); if (!t) return 'Not stated'; const hit = REASONS.find(([, rx]) => rx.test(t)); return hit ? hit[0] : 'Other'; };
  const nm = r => { const t = String(r.employee_responsible || '').trim().replace(/\s+/g, ' '); return !t || /^(n\/?a|not specified|none)$/i.test(t) ? 'Not specified' : t.charAt(0).toUpperCase() + t.slice(1); };
  const people = new Map(), reasons = new Map();
  for (const r of bad) { const p = nm(r), c = cls(r);
    if (!people.has(p)) people.set(p, { name: p, n: 0, by: {} }); const P = people.get(p); P.n++; P.by[c] = (P.by[c] || 0) + 1;
    if (!reasons.has(c)) reasons.set(c, { reason: c, n: 0, by: {} }); const R = reasons.get(c); R.n++; R.by[p] = (R.by[p] || 0) + 1; }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  return { labels: weeks.map(wl), rows, total: all.length, totalNC: sum(rows.map(r => r.nc)),
    people: [...people.values()].sort((a, b) => b.n - a.n).map(p => ({ ...p, list: top(p.by) })), reasons: [...reasons.values()].sort((a, b) => b.n - a.n).map(r => ({ ...r, list: top(r.by) })) };
}

export function biosecurity(data, y, w) {          // same shape as the PPT slide: every week from the first audit, gaps joined, category table with a rating band
  const all = inYear(data.biosecurity_audits, y).filter(r => !r.superseded);       // rows of dates the Biosecurity dashboard covers replace the Excel rows (see migration 0008)
  const typed = new Map(all.filter(r => r.analysis_category === 'Overall (typed)' && r.rating_value != null).map(r => [r.iso_week, +r.rating_value]));   // overall typed in the Excel, as in the Biosecurity dashboard
  const d = all.filter(r => r.rating_value != null && r.analysis_category !== 'Not scored' && r.analysis_category !== 'Overall (typed)');
  const byWeek = group(d, r => r.iso_week), have = [...byWeek.keys()].filter(x => x <= w).sort((a, b) => a - b);
  const first = have[0] ?? w, weeks = Array.from({ length: w - first + 1 }, (_, i) => first + i);
  const overall = weeks.map(x => typed.has(x) ? typed.get(x) : byWeek.has(x) ? mean([...group(byWeek.get(x), r => r.analysis_category).values()].map(g => mean(g.map(r => r.rating_value)))) : null);
  const cur = group(byWeek.get(w) || [], r => r.analysis_category);
  const cats = [...cur].map(([k, g]) => ({ category: k, n: g.length, score: mean(g.map(r => r.rating_value)) })).sort((a, b) => b.n - a.n || a.category.localeCompare(b.category));
  const lowest = [...cats].sort((a, b) => a.score - b.score);
  return { labels: weeks.map(wl), weeks, overall, current: overall.at(-1), cats, lowest, checks: cats.reduce((n, c) => n + c.n, 0) };
}

const prevInt = g => { const n = sum(g.map(r => r.samples_collected)), c = sum(g.map(r => r.infected_samples)), t = sum(g.map(r => r.total_parasites)); return [n ? c / n : null, c ? t / c : n ? 0 : null]; };
export function parasitology(data, y, w, ras = 'RAS2', by = 'stage', n = 8) {
  const d = inYear(data.parasitology_samples, y).filter(r => r.ras === ras), weeks = weeksTo(w, n);
  const keys = by === 'stage' ? STAGES.filter(s => d.some(r => r.stage === s)) : [...new Set(d.map(r => r.island).filter(Boolean))].sort();
  const out = keys.map(k => { const pp = [], ii = []; for (const x of weeks) { const g = d.filter(r => r.iso_week === x && r[by] === k); const [p, i] = g.length ? prevInt(g) : [null, null]; pp.push(p); ii.push(i); } return { key: k, prev: pp, int: ii }; });
  const cur = d.filter(r => r.iso_week === w); const [p, i] = cur.length ? prevInt(cur) : [null, null];
  return { labels: weeks.map(wl), series: out, prevalence: p, intensity: i, rasList: [...new Set((data.parasitology_samples || []).map(r => r.ras).filter(Boolean))] };
}

export function water(data, y, w) {
  const dates = new Set(); const ws = (data.ras_water_volume || []).filter(r => r.iso_year === y && r.iso_week === w), ps = (data.ras_parasite_prevalence || []).filter(r => r.iso_year === y && r.iso_week === w);
  ws.forEach(r => dates.add(r.used_date)); ps.forEach(r => dates.add(r.sample_date));
  const days = [...dates].sort(), vol = days.map(dt => { const g = ws.filter(r => r.used_date === dt); return g.length ? sum(g.map(r => r.volume_l)) : null; });
  const prev = days.map(dt => { const g = ps.filter(r => r.sample_date === dt); return g.length ? mean(g.map(r => r.prevalence)) : null; });
  const pairs = days.map((_, i) => [vol[i], prev[i]]).filter(([a, b]) => a != null && b != null); let r = null;
  if (pairs.length >= 3) { const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1])); const sxy = sum(pairs.map(p => (p[0] - mx) * (p[1] - my))), sx = Math.sqrt(sum(pairs.map(p => (p[0] - mx) ** 2))), sy = Math.sqrt(sum(pairs.map(p => (p[1] - my) ** 2))); r = sx && sy ? sxy / (sx * sy) : null; }
  return { days, vol, prev, r, n: pairs.length };
}

// One recount per pond-hapa and recount date: a re-imported file whose stocking date was corrected must never count the same recount twice
export const uniqRecounts = rows => { const m = new Map(); for (const r of rows || []) m.set(`${r.unit || r.pond + '-' + r.hapa}|${String(r.recount_date).slice(0, 10)}`, r); return [...m.values()]; };
export function day3(data0, y, w) {
  const data = { ...data0, day3_recounts: uniqRecounts(data0.day3_recounts) };
  const d = inWeek(data.day3_recounts, y, w).filter(r => r.survival != null).sort((a, b) => String(a.unit).localeCompare(String(b.unit)));
  const failed = d.filter(r => r.survival < 0.97);
  // Monthly view: one average per month (all recounts dated in that month), instead of one bar per pond-hapa.
  // Quarterly and Yearly views: one average per calendar month (all recounts dated in that month) from January to the end of the selected quarter / the latest month.
  const byMo = S.period === 'quarter' || S.period === 'year', mo = r => +String(r.recount_date).slice(5, 7), last = S.period === 'quarter' ? Math.min(12, 3 * w) : w;
  const yr = byMo ? group(inYear(data.day3_recounts, y).filter(r => r.survival != null && mo(r) <= last), mo) : group(inYear(data.day3_recounts, y).filter(r => r.survival != null && r.iso_week <= w), r => r.iso_week), weeks = byMo ? Array.from({ length: last }, (_, i) => i + 1) : weeksTo(w, 12);
  const trend = weeks.map(x => yr.has(x) ? mean(yr.get(x).map(r => r.survival)) : null), counts = weeks.map(x => (yr.get(x) || []).length);
  return { rows: d, units: d.map(r => r.unit), values: d.map(r => r.survival), failed: failed.length, total: d.length, avg: mean(d.map(r => r.survival)), trend, trendLabels: byMo ? weeks.map(m => (MONTHS[m - 1] || '').slice(0, 3)) : weeks.map(wl), counts };
}

export function stocking(data, y, w) {
  const a = lastWk(data.stocking_audits, y, w), g = group(inWeek(data.stocking_audits, a.y, a.w), r => r.audit_date);
  return Object.assign([...g].sort().map(([dt, rows]) => ({ date: dt, n: rows.length, abw: mean(rows.map(r => r.abw)), req: mean(rows.map(r => r.req)), target: mean(rows.map(r => r.target)), actual: mean(rows.map(r => r.actual)), variance: mean(rows.map(r => r.variance)), est: mean(rows.map(r => r.est)), diff: mean(rows.map(r => r.diff)) })), { asOf: a });
}

export function transfers(data, y, w) {       // Reporting-tab rule: variance = bucket temp (with fish) − pond temp
  const a = lastWk(data.fry_transfers, y, w), rows = inWeek(data.fry_transfers, a.y, a.w), g = group(rows, r => r.date);
  const mm = (a, k) => { const v = a.map(r => r[k]).filter(x => x != null && Number.isFinite(Number(x))).map(Number); return v.length ? [Math.min(...v), Math.max(...v)] : [null, null]; };
  const sub = (x, y) => x == null || y == null ? null : x - y;             // a missing temperature never turns into 0: no value, no variance
  const out = [...g].sort().map(([dt, x]) => {
    const pond = mm(x, 'pond_temp')[0], bw = mm(x, 'bucket_temp_w'), tray = mm(x, 'tray_temp'), bwo = mm(x, 'bucket_temp_wo');
    return { date: dt, time: (x.find(r => r.stock_time) || {}).stock_time || null, n: x.length, tray, bwo, bw, pond, variance: [sub(bw[0], pond), sub(bw[1], pond)] };
  }).filter(r => [r.tray[0], r.bwo[0], r.bw[0], r.pond].some(v => v != null));   // a day with no temperature recorded at all carries nothing to show
  return Object.assign(out, { asOf: a });
}

export function eggs(data, y, w, n = 13) {
  const abp = inYear(data.egg_separation_ratings, y), g = group(abp, r => r.iso_week), weeks = weeksTo(w, n);
  const trend = weeks.map(x => g.has(x) ? mean(g.get(x).map(r => r.abp_rating)) : null);
  const jw = lastWk(data.egg_volumetric_jars, y, w), jars = inWeek(data.egg_volumetric_jars, jw.y, jw.w), low = jars.filter(r => r.star <= 2).sort((a, b) => (a.date + a.pond).localeCompare(b.date + b.pond));
  return { labels: weeks.map(wl), trend, current: trend.at(-1), low, jarsAsOf: jw, total: jars.length, mixed: low.filter(r => (r.mixed_h || 0) > 0).length };
}

export function bottomRope(data, y, w, n = 12) {
  const d = inYear(data.bottom_rope_audits, y), weeks = weeksTo(w, n), out = {};
  for (const kind of ['Nursery', 'Broodstock']) {
    const rows = d.filter(r => String(r.unit_type).toLowerCase() === kind.toLowerCase());
    const trend = weeks.map(x => { const g = rows.filter(r => r.iso_week === x); return g.length ? g.filter(r => r.hapa_failed).length / g.length : null; });
    const aw = lastWk(rows, y, w), cur = rows.filter(r => r.iso_week === aw.w && r.iso_year === aw.y), bp = [...group(cur, r => r.pond_id)].sort().map(([p, g]) => ({ pond: p, audited: g.length, failed: g.filter(r => r.hapa_failed).length }));
    out[kind] = { labels: weeks.map(wl), trend, current: trend.at(-1), ponds: bp, asOf: aw };
  }
  return out;
}

/** Bottom rope conformance (% of hapas that passed) as TWO lines on one axis, plus which pond / hapa failed which audit metric
 *  in the latest week with audits (up to the selected one). Metrics are the four non-conformance columns of the rope check. */
export const ROPE_METRICS = [['not_tied', 'Not tied'], ['missing_hook', 'Missing hook'], ['missing_posts', 'Missing posts'], ['wrong_position_ropes', 'Wrong position']];
export function ropeAnalysis(data, y, w, n = 12) {
  const d = inYear(data.bottom_rope_audits, y), all = d.filter(r => r.iso_week <= w);
  const first = all.length ? Math.min(...all.map(r => r.iso_week)) : w; n = Math.min(52, Math.max(n, w - first + 1));
  const weeks = weeksTo(w, n), out = { labels: weeks.map(wl), lines: {}, kinds: {} };
  for (const kind of ['Nursery', 'Broodstock']) {
    const rows = d.filter(r => String(r.unit_type).toLowerCase() === kind.toLowerCase());
    out.lines[kind] = weeks.map(x => { const g = rows.filter(r => r.iso_week === x); return g.length ? 1 - g.filter(r => r.hapa_failed).length / g.length : null; });
    const aw = lastWk(rows, y, w), cur = rows.filter(r => r.iso_week === aw.w && r.iso_year === aw.y), bad = cur.filter(r => r.hapa_failed);
    const ponds = [...group(cur, r => r.pond_id)].sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true })).map(([pond, g]) => ({ pond, audited: g.length, failed: g.filter(r => r.hapa_failed).length,
      ...Object.fromEntries(ROPE_METRICS.map(([k]) => [k, g.filter(r => (+r[k] || 0) > 0).length])) })).filter(p => p.failed);
    const hapas = bad.map(r => ({ pond: r.pond_id, hapa: r.hapa_no, metrics: ROPE_METRICS.filter(([k]) => (+r[k] || 0) > 0).map(([k, nm]) => [nm, +r[k]]), nc: +r.non_conformances || 0 }))
      .sort((a, b) => b.nc - a.nc || String(a.pond).localeCompare(String(b.pond), undefined, { numeric: true }) || a.hapa - b.hapa);
    out.kinds[kind] = { asOf: aw, audited: cur.length, failed: bad.length, ponds, hapas, byMetric: ROPE_METRICS.map(([k, nm]) => [nm, bad.filter(r => (+r[k] || 0) > 0).length]) };
  }
  return out;
}

// Hapa exchange compliance is reported as TWO separate curves, each with its own percentage: Nursery (PNS) and Broodstock (BS).
// There is deliberately no combined curve. "last" = the most recent week (up to the selected one) that had exchanges scheduled, so a unit
// with no data this week still shows where it stood.
export function hapaExchange(data, y, w, n = 12) {
  const all = inYear(data.hapa_exchanges, y);
  const rate = g => { const t = sum(g.map(r => r.to_exchange)); return g.length && t ? sum(g.map(r => r.exchanged)) / t : null; };
  const by = kind => all.filter(r => String(r.kind).toLowerCase() === kind);
  const lastOf = d => { for (let x = w; x >= 1; x--) { const v = rate(d.filter(r => r.iso_week === x)); if (v != null) return { w: x, v }; } return null; };
  const units = { nursery: by('nursery'), broodstock: by('broodstock') }, last = { nursery: lastOf(units.nursery), broodstock: lastOf(units.broodstock) };
  // Both curves run across ONE shared axis from the first week that has any exchange data up to the selected week (max 52 weeks), so each
  // curve is drawn in full and nothing looks cut off. Weeks without exchanges are joined by the line (see joinGaps in the charts).
  const first = Math.min(...all.filter(r => r.iso_week <= w && r.to_exchange > 0).map(r => r.iso_week), w);
  n = Math.min(52, Math.max(n, w - first + 1));
  const weeks = weeksTo(w, n);
  const one = k => { const trend = weeks.map(x => rate(units[k].filter(r => r.iso_week === x))); return { trend, current: trend.at(-1), last: last[k] }; };
  return { labels: weeks.map(wl), nursery: one('nursery'), broodstock: one('broodstock') };
}
// Broodstock stocking density & sex ratio, weekly: pooled F:M ratio (all hapas recounted that week) and mean density (kg/m2 = total biomass / hapa area,
// hapa area 80 m2). Weeks without recounts are joined by the line. Standard sex ratio = 3 females : 1 male.
export const SEX_TARGET = 3, DENS_TARGET = 1.5, DENS_AREA = 80;   // standard stocking density 1.5 kg/m2 (120 kg per 80 m2 hapa); sex ratio 3:1
export function broodDensity(data, y, w, n = 12) {
  const all = inYear(data.broodstock_density, y).filter(r => r.iso_week <= w);
  const dens = r => ((+r.female_biomass || 0) + (+r.male_biomass || 0)) / DENS_AREA;
  const first = all.length ? Math.min(...all.map(r => r.iso_week)) : w; n = Math.min(52, Math.max(n, w - first + 1));
  const weeks = weeksTo(w, n), by = group(all, r => r.iso_week);
  const ratio = weeks.map(x => { const g = by.get(x) || []; const m = sum(g.map(r => +r.male_count || 0)); return g.length && m ? sum(g.map(r => +r.female_count || 0)) / m : null; });
  const density = weeks.map(x => { const g = (by.get(x) || []).filter(r => r.female_biomass != null || r.male_biomass != null); return g.length ? mean(g.map(dens)) : null; });
  const last = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return { w: weeks[i], v: a[i] }; return null; };
  return { week: w, labels: weeks.map(wl), ratio, density, target_density: DENS_TARGET, hapas: (by.get(w) || []).length, lastRatio: last(ratio), lastDensity: last(density), thisWeek: by.has(w) };
}
// Sinkers per hapa at the bottom rope check. Standard: broodstock 10, nursery 4 (maximum counted). Each hapa scores min(1, sinkers / standard);
// the weekly curve is the average of those scores, so both units sit on one % axis. Only hapas with a recorded sinker count are included.
export const SINKER_STD = { nursery: 4, broodstock: 10 };
export function sinkers(data, y, w, n = 12) {
  const all = inYear(data.bottom_rope_audits, y).filter(r => r.iso_week <= w && r.sinkers != null);
  const first = all.length ? Math.min(...all.map(r => r.iso_week)) : w; n = Math.min(52, Math.max(n, w - first + 1));
  const weeks = weeksTo(w, n), one = k => {
    const rows = all.filter(r => String(r.unit_type).toLowerCase() === k), by = group(rows, r => r.iso_week), std = SINKER_STD[k];
    const trend = weeks.map(x => { const g = by.get(x) || []; return g.length ? mean(g.map(r => Math.min(1, (+r.sinkers || 0) / std))) : null; });
    const avg = weeks.map(x => { const g = by.get(x) || []; return g.length ? mean(g.map(r => Math.min(+r.sinkers || 0, std))) : null; });
    const short = (by.get(w) || []).filter(r => (+r.sinkers || 0) < std).length;
    let li = -1; for (let i = trend.length - 1; i >= 0; i--) if (trend[i] != null) { li = i; break; }
    return { trend, avg, std, hapas: (by.get(w) || []).length, short, last: li >= 0 ? { w: weeks[li], v: trend[li], avg: avg[li] } : null };
  };
  return { labels: weeks.map(wl), nursery: one('nursery'), broodstock: one('broodstock') };
}

// ---- Sex reversal (male conversion) efficiency, SR feed audit, hapas received / washed / dispatched (modules imported from their Excel files)
const yearRows = (rows, y, w) => inYear(rows, y).filter(r => r.iso_week <= w);
const spanWeeks = (rows, w) => { const first = rows.length ? Math.min(...rows.map(r => r.iso_week)) : w; return weeksTo(w, Math.min(52, w - first + 1)); };
export const SR_TARGET = 0.95;
export function srEfficiency(data, y, w) {
  const rows = yearRows(data.sr_efficiency, y, w).filter(r => r.pct_males != null), weeks = spanWeeks(rows, w), by = group(rows, r => r.iso_week);
  const trend = weeks.map(x => { const g = by.get(x); return g ? sum(g.map(r => +r.males || 0)) / Math.max(1, sum(g.map(r => +r.samples || 0))) : null; });
  let li = -1; for (let i = trend.length - 1; i >= 0; i--) if (trend[i] != null) { li = i; break; }
  const cur = (by.get(w) || []).slice().sort((a, b) => a.pct_males - b.pct_males);
  return { labels: weeks.map(wl), trend, last: li >= 0 ? { w: weeks[li], v: trend[li], cages: by.get(weeks[li]).length } : null, current: cur, below: rows.filter(r => r.pct_males < SR_TARGET).length, total: rows.length };
}
export function srFeed(data, y, w) {
  const rows = yearRows(data.sex_reversal_feed, y, w), weeks = spanWeeks(rows, w), by = group(rows, r => r.iso_week);
  const tot = k => weeks.map(x => by.has(x) ? sum(by.get(x).map(r => +r[k] || 0)) : null);
  return { labels: weeks.map(wl), prepared: tot('feed_prepared_kg'), hormone: tot('hormone_qty'), rows: rows.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8), total: rows.length, sopNo: rows.filter(r => /^n/i.test(String(r.sop_followed || '').trim())).length };
}
// Key of a date in the current view: ISO week, month number or day of the year (same keys as period.js gives the other tables).
const pkey = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return null; const y = +m[1], mo = +m[2], d = +m[3];
  if (S.period === 'month' || S.period === 'year') return { y, w: mo };
  if (S.period === 'quarter') return { y, w: Math.ceil(mo / 3) };
  if (S.period === 'day') return { y, w: Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 1)) / DAY) + 1 };
  return isoOf(new Date(Date.UTC(y, mo - 1, d)));
};
// 80 m2 (broodstock) hapas are installed on the day the 2nd fill begins: scheduled date + the days of the stages before it. Each flipped pond adds its hapa count to that period.
export function flipInstalls80(data, y, w) {
  const defs = S.reg?.modules.find(m => m.key === 'pond_flips')?.stages?.broodstock || [], k = defs.findIndex(d => /2nd\s*fill/i.test(d.name)), out = new Map();
  if (k < 0) return out;
  const per = new Map(); for (const r of data.broodstock_density || []) if (r.pond && r.hapa_no != null && r.hapa_no !== '') { const pk = String(r.pond).trim().toUpperCase(); (per.get(pk) || per.set(pk, new Set()).get(pk)).add(String(r.hapa_no).trim().toUpperCase()); }
  const cnt = [...per.values()].map(v => v.size).sort((a, b) => a - b), typical = cnt.length ? cnt[cnt.length >> 1] : 0;
  const flips = new Map(); for (const r of data.pond_flips || []) { if (String(r.kind).toLowerCase() !== 'broodstock' || !r.scheduled || String(r.scheduled) < '2000') continue; const key = r.pond + '|' + r.scheduled; const o = flips.get(key) || flips.set(key, { pond: r.pond, scheduled: r.scheduled, sd: {} }).get(key); Object.assign(o.sd, r.stage_days || {}); }
  for (const f of flips.values()) {
    let days = 0; for (let i = 0; i < k; i++) { const d = f.sd[defs[i].name]; days += d != null ? Math.max(0, Number(d) || 0) : (defs[i].expected || 0); }
    const d = new Date(new Date(f.scheduled + 'T00:00:00Z').getTime() + days * DAY), c = pkey(d.toISOString().slice(0, 10));
    const n = per.get(String(f.pond).trim().toUpperCase())?.size || typical;
    if (c && c.y === y && c.w <= w && n) out.set(c.w, (out.get(c.w) || 0) + n);
  }
  return out;
}
const isoOf = d => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return { y: t.getUTCFullYear(), w: Math.ceil(((t - y0) / DAY + 1) / 7) }; };
// 80s = 80 m2 and 20s = 20 m2 (same for 40, 70, 5): the Nets file says '80s hapas' / '80s Raschel', the Hapa Stocked tab '80m²'.
const canonSize = v => { const m = /^\s*(\d+)\s*(?:s\b|m²|m2|m\^2)/i.exec(String(v || '')); return m ? `${m[1]}s / ${m[1]} m²` : (String(v || '').trim().replace(/\s+hapas?$/i, '') || '?'); };
// Washed / dispatched / amount paid: VF Nets file (amount = washed x rate for each hapa size). Exchanged: Nursery + Broodstock Exchange tabs by actual exchange date.
// Installed: Hapa Stocked tab by actual install date (all but 80 m2) + 80 m2 from the flipping file. Dispatched should equal exchanged + installed.
export function hapaWash(data, y, w) {
  const rows = yearRows(data.hapa_wash_dispatch, y, w);
  const at_ = (L, f) => (L || []).map(r => ({ r, k: pkey(r[f] || r.actual_date) })).filter(x => x.k && x.k.y === y && x.k.w <= w);
  const exch = at_(data.hapa_exchanges, 'actual_date').filter(x => x.r.actual_date && x.r.exchanged != null && +x.r.exchanged);
  const stk = at_(data.hapa_stocked, 'actual_date'), inst80 = flipInstalls80(data, y, w);
  const is80 = r => /^80s/.test(canonSize(r.hapa_size)), ins = stk.filter(x => !is80(x.r));
  const weeks = spanWeeks([...rows, ...exch.map(x => ({ iso_week: x.k.w })), ...stk.map(x => ({ iso_week: x.k.w })), ...[...inst80.keys()].map(x => ({ iso_week: x }))], w);
  const wk = (L, f) => { const m = new Map(); for (const r of L) { const v = +r[f]; if (r[f] != null && !isNaN(v)) m.set(r.iso_week, (m.get(r.iso_week) || 0) + v); } return m; };
  const wk2 = (L, f) => { const m = new Map(); for (const x of L) { const v = +x.r[f]; if (x.r[f] != null && !isNaN(v)) m.set(x.k.w, (m.get(x.k.w) || 0) + v); } return m; };
  const wash = wk(rows, 'washed'), disp = wk(rows, 'dispatched'), amt = wk(rows, 'cost'), unp = wk(rows.filter(r => +r.washed > 0 && r.rate_per_hapa == null), 'washed');
  const exN = wk2(exch.filter(x => x.r.kind === 'nursery'), 'exchanged'), exB = wk2(exch.filter(x => x.r.kind === 'broodstock'), 'exchanged'), i20 = wk2(ins, 'number_installed');
  const ser = m => weeks.map(x => m.has(x) ? m.get(x) : null), g = (m, x) => m.get(x) || 0;
  const exAll = new Map(weeks.map(x => [x, g(exN, x) + g(exB, x)])), inAll = new Map(weeks.map(x => [x, g(i20, x) + g(inst80, x)]));
  // reconciliation is only meaningful once exchanged AND installed records exist
  const firstEx = Math.min(...[...exAll].filter(([, v]) => v).map(([x]) => x), 1e9), firstIn = Math.min(...[...inAll].filter(([, v]) => v).map(([x]) => x), 1e9), from = Math.max(firstEx, firstIn);
  const tab = weeks.map(x => { const e = g(exAll, x), i = g(inAll, x), d = g(disp, x), acc = e + i; return { w: x, label: wl(x), washed: g(wash, x), dispatched: d, exN: g(exN, x), exB: g(exB, x), i20: g(i20, x), i80: g(inst80, x), exchanged: e, installed: i, gap: x >= from ? d - acc : null, pct: x >= from && d ? (d - acc) / d : null, amount: g(amt, x), unpriced: g(unp, x) }; });
  const sizeAmt = new Map(); for (const r of rows.filter(r => r.iso_week === w)) { const k = canonSize(r.hapa_size), o = sizeAmt.get(k) || sizeAmt.set(k, { size: k, washed: 0, priced: 0, amount: 0 }).get(k); o.washed += +r.washed || 0; if (r.rate_per_hapa != null) o.priced += +r.washed || 0; o.amount += +r.cost || 0; }
  const sz = new Map(), at = n => sz.get(n) || sz.set(n, { size: n, washed: 0, dispatched: 0, installed: 0, amount: 0 }).get(n);
  for (const r of rows) { const o = at(canonSize(r.hapa_size)); o.washed += +r.washed || 0; o.dispatched += +r.dispatched || 0; o.amount += +r.cost || 0; }
  for (const x of ins) at(canonSize(x.r.hapa_size)).installed += +x.r.number_installed || 0;
  const t80 = [...inst80.values()].reduce((a, b) => a + b, 0); if (t80) at('80s / 80 m²').installed += t80;
  const sizes = [...sz.values()].filter(r => r.washed || r.dispatched || r.installed).sort((a, b) => (b.washed + b.installed) - (a.washed + a.installed));
  const T = m => [...m.values()].reduce((a, b) => a + b, 0);
  return { labels: weeks.map(wl), weeks, w, washed: ser(wash), dispatched: ser(disp), installed: weeks.map(x => inAll.get(x) || null), exchanged: weeks.map(x => exAll.get(x) || null), tab, from, sizes, sizeAmt: [...sizeAmt.values()].sort((a, b) => b.amount - a.amount),
    total: { washed: T(wash), dispatched: T(disp), installed: T(inAll), exchanged: T(exAll), inst80: t80, amount: T(amt) } };
}
export const hapaUnits = [['nursery', 'Nursery (PNS)'], ['broodstock', 'Broodstock (BS)']];

// Pond flipping is progressive. A pond stays "in progress" until its preparation is complete, and that is worked out automatically:
// either every stage has a recorded value, or every stage before the last is recorded and the last stage (final fill & maturation)
// has had its expected days since the previous stage ended (scheduled date + recorded days). Nobody has to tick anything.
const DAY = 86400000;
function flipComplete(r, st, asOf) {
  const rec = x => r.stage_days?.[x.name] != null;
  if (!st.length) return false;
  if (st.every(rec)) return true;
  if (!st.slice(0, -1).every(rec) || !r.scheduled) return false;
  const start = new Date(r.scheduled + 'T00:00:00Z').getTime() + st.slice(0, -1).reduce((t, x) => t + Math.max(0, Number(r.stage_days[x.name]) || 0), 0) * DAY;
  return start + (st.at(-1).expected || 0) * DAY <= asOf.getTime();
}
export function flips(data, y, w) {
  const defs = S.reg?.modules.find(m => m.key === 'pond_flips')?.stages || {};
  // one flip = one pond + kind + scheduled date: the sheet is imported again as stages are completed, so the records of one flip are merged (the fullest record wins, the others fill gaps) and impossible values (date-arithmetic leftovers) are dropped
  const byFlip = new Map(); for (const r of data.pond_flips || []) { const k = [String(r.kind).toLowerCase(), r.pond, r.scheduled].join('|'); (byFlip.get(k) || byFlip.set(k, []).get(k)).push(r); }
  const rows = [...byFlip.values()].map(g => { const sd = {}; for (const r of [...g].sort((a, b) => Object.keys(a.stage_days || {}).length - Object.keys(b.stage_days || {}).length)) for (const [n, v] of Object.entries(r.stage_days || {})) if (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 366) sd[n] = Number(v); return { ...g[0], stage_days: sd }; });
  const inw = rows.filter(r => r.iso_year === y && r.iso_week === w);
  // the period: an ISO week, or (monthly / quarterly / yearly / daily views) the calendar span the number w stands for
  const UT = (yy, m, d) => new Date(Date.UTC(yy, m, d)), pm = S.period;
  const span = pm === 'week' ? null : pm === 'month' ? [UT(y, w - 1, 1), UT(y, w, 0)] : pm === 'quarter' ? [UT(y, 3 * w - 3, 1), UT(y, 3 * w, 0)] : pm === 'year' ? [UT(y, 0, 1), UT(y, w, 0)] : [UT(y, 0, w), UT(y, 0, w)];
  const { sun: wsun } = weekRange(y, w), sun = span ? span[1] : wsun, asOf = new Date(Math.min(Date.now(), sun.getTime()));
  const stOf = r => defs[String(r.kind).toLowerCase()] || [];
  const prog = rows.map(r => {
    const kind = String(r.kind).toLowerCase(), st = stOf(r), done = st.filter(x => r.stage_days?.[x.name] != null);
    const next = st.find(x => r.stage_days?.[x.name] == null);
    return { kind: kind === 'broodstock' ? 'Broodstock' : 'Nursery', pond: r.pond, scheduled: r.scheduled, done: done.length || Object.keys(r.stage_days || {}).length, total: st.length, next: next?.name || '',
      complete: flipComplete(r, st, asOf), over: st.filter(x => (r.stage_days?.[x.name] ?? 0) > x.expected).map(x => ({ stage: x.name, days: r.stage_days[x.name], exp: x.expected })) };
  }).filter(r => r.total && !r.complete).sort((a, b) => a.kind.localeCompare(b.kind) || String(a.scheduled).localeCompare(String(b.scheduled)));
  // Days table ("Ponds - In days"): every pond whose flip started in the latest 3 weeks (the selected week and the 2 before it, e.g. wk 50 to wk 52), nursery and broodstock apart, finished or not.
  const selMon = span ? span[0] : new Date(sun.getTime() - 6 * DAY), from = span ? span[0] : new Date(selMon.getTime() - 14 * DAY), to = sun, at = r => r.scheduled && new Date(r.scheduled + 'T00:00:00Z'), inWin = r => at(r) >= from && at(r) <= to;
  const fd = d => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  const windowText = span ? `period (${fd(from)} to ${fd(to)})` : `latest 3 weeks (${fd(from)} to ${fd(to)})`;
  const matrix = Object.fromEntries(['nursery', 'broodstock'].map(kind => {
    const st = defs[kind] || [], sel = rows.filter(r => String(r.kind).toLowerCase() === kind && inWin(r));
    const latest = new Map(); for (const r of sel) { const c = latest.get(r.pond); if (!c || String(r.scheduled) > String(c.scheduled) || (r.scheduled === c.scheduled && Object.keys(r.stage_days || {}).length >= Object.keys(c.stage_days || {}).length)) latest.set(r.pond, r); }
    const late = r => sum(st.map(x => { const v = r.stage_days?.[x.name]; return v != null && v > x.expected ? v - x.expected : 0; }));
    const every = [...latest.values()].sort((a, b) => String(a.scheduled).localeCompare(String(b.scheduled)) || String(a.pond).localeCompare(String(b.pond)));
    return [kind, { st, ponds: every.filter(r => late(r) > 0).slice(0, 8), lateCount: every.filter(r => late(r) > 0).length, inScope: latest.size, all: every, total: every.length, windowText }];
  }));
  // for the comment: ponds flipped in the most recent (selected) week, and ponds still in progress that were flipped before it (within the 3 weeks)
  const kinds = { nursery: 'Nursery', broodstock: 'Broodstock' };
  const recent = Object.fromEntries(Object.keys(kinds).map(k => [k, [...new Set(rows.filter(r => String(r.kind).toLowerCase() === k && at(r) >= selMon && at(r) <= sun).map(r => r.pond))].sort()]));
  const earlier = Object.fromEntries(Object.entries(kinds).map(([k, L]) => [k, [...new Set(prog.filter(r => r.kind === L && at(r) >= from && at(r) < selMon).map(r => r.pond))].sort()]));
  return { nursery: inw.filter(r => String(r.kind).toLowerCase() === 'nursery'), brood: inw.filter(r => String(r.kind).toLowerCase() === 'broodstock'), all: rows, progress: prog, matrix, recent, earlier, week: w };
}
export const flipHead = ['Type', 'Pond', 'Scheduled', 'Stages done', 'Next stage', 'Over expected (days)'];
export const flipRow = (r, fmtDate) => [r.kind, r.pond, fmtDate(r.scheduled), `${r.done} of ${r.total}`, r.next, r.over.map(o => `${o.stage} ${o.days}d (exp. ${o.exp}d)`).join('; ') || '–'];

// Workstation compliance standard for the RAS egg and fry station personnel: used in the drafted comment and shown on the Reports tab.
export const WS_STANDARD = [
  ['Attendance', ['Egg and fry stations are attended every time, only to prevent egg and fry losses and to monitor the egg to larvae to fry transition.', 'Help with egg reception, weighing, cleaning and disinfection in real time.', 'Separate the larvae from the eggs and make sure all larvae transition to fry.']],
  ['Conditions for larvae and fry', ['Monitor the water flow rate and pressure.', 'Monitor water quality: temperature, DO, ammonia, nitrate, nitrite, calcium hardness, pH, alkalinity, turbidity and the like.']],
  ['RAS water in proper condition', ['Adjust the parameters at the sump.', 'Culture nitrifying bacteria to eliminate the organic components of the water.', 'Adjust the water levels at the tank.', 'Flush the system.']],
  ['Documentation', ['Capture the non-viable egg weight or volume.', 'Record egg biosecurity.', 'Record the egg weight or volume.']],
];
// corrective action suggested for the main reason the station was left unattended
export const WS_FIX = { 'Lunch break': 'arrange a relief person for breaks', 'Breakfast / tea break': 'arrange a relief person for breaks', 'Washroom': 'arrange a relief person for short absences', 'Meeting': 'brief the team away from shift hours or leave a covering person at the station', 'Leave / sickness': 'name a standby person for absences', 'Stocking / transfer duties': 'plan stocking and transfers so a second person covers the station', 'Recount / sampling': 'plan recounts and sampling so a second person covers the station', 'Harvest / feeding': 'plan harvest and feeding so a second person covers the station', 'Sump / maintenance': 'do sump and maintenance work with the station covered' };
// Automatic first-draft comments (a person edits them; same wording as the PPT engine).
export function draftComment(key, a) {
  const p = v => v == null ? '–' : (v * 100).toFixed(1) + '%';
  switch (key) {
    case 'workstation': return a.current == null ? 'No workstation audits this week.' : `Workstation compliance was ${p(a.current)} this week from ${a.audits} audits; ${a.nc.length} audit(s) had non-compliant islands.${a.reasons.length ? ' Main reasons: ' + a.reasons.map(r => `${r[0]} (${r[1]})`).join(', ') + '.' : ''}${a.nc.length ? ' Standard: the egg and fry stations are attended every time to prevent egg and fry losses and to monitor egg to larvae to fry, with water flow, pressure and quality monitored and every operation documented (egg weight or volume, non-viable eggs, egg biosecurity).' : ''}${WS_FIX[a.reasons[0]?.[0]] ? ' Corrective action: ' + WS_FIX[a.reasons[0][0]] + '.' : ''}`;
    case 'biosecurity': return a.current == null ? 'No biosecurity audits this week.' : `Overall biosecurity score was ${p(a.current)}.${a.cats[0] ? ` Weakest category: ${a.lowest[0].category} (${p(a.lowest[0].score)}).` : ''}`;
    case 'day3': return a.total ? `${a.total - a.failed} of ${a.total} hapas met the 97% three-day survival target (average ${p(a.avg)}).` : 'No 3-day recounts completed this week.';
    case 'stocking': return a.length ? `Daily average variance ranged ${p(Math.min(...a.map(r => r.variance)))} to ${p(Math.max(...a.map(r => r.variance)))}; ${a.filter(r => Math.abs(r.variance) <= 0.05).length} of ${a.length} days within ±5%.` : 'No stocking audits this week.';
    case 'transfers': return a.length ? `Temperature variance (bucket with fish vs pond) ranged ${Math.min(...a.map(r => r.variance[0])).toFixed(1)} to ${Math.max(...a.map(r => r.variance[1])).toFixed(1)}°C across ${sum(a.map(r => r.n))} audited hapa stockings.` : 'No fry transfers audited this week.';
    case 'eggs': return a.current == null ? 'No egg separation ratings this week.' : `Weekly average egg stage separation was ${a.current.toFixed(2)}; ${a.low.length} of ${a.total} jars scored 0–2 stars (${a.mixed} with mixed stages).`;
    case 'hapa_exchange': { const t = (k, name) => a[k].current != null ? `${name} ${p(a[k].current)}` : a[k].last ? `${name} no exchanges scheduled this week (last recorded week ${a[k].last.w}: ${p(a[k].last.v)})` : `${name} no exchanges recorded`; return `Hapa exchange compliance: ${t('nursery', 'nursery (PNS)')}; ${t('broodstock', 'broodstock (BS)')}.`; }
    case 'rope_analysis': return ['Nursery', 'Broodstock'].map(k => { const z = a.kinds[k]; if (!z.audited) return `${k}: no bottom rope audits recorded.`;
      const top = z.byMetric.filter(m => m[1]).sort((x, y2) => y2[1] - x[1]).map(m => `${m[0]} (${m[1]} hapas)`).join(', ');
      return `${k}: ${z.failed} of ${z.audited} hapas failed${z.failed ? `; ponds affected: ${z.ponds.map(x => x.pond).join(', ')}; failed metrics: ${top}.` : ' (all conform).'}`; }).join('\n');
    case 'bottom_rope': return ['Nursery', 'Broodstock'].map(k => {
      const t = a[k].ponds.reduce((n, x) => n + x.audited, 0), f = a[k].ponds.reduce((n, x) => n + x.failed, 0);
      return t ? `${k}: total of ${t} hapas were audited; ${f} failed the audit metrics, a non-conformance of ${p(f / t)} (${f ? 'still fail' : 'meets the standard'}).` : `${k}: no bottom rope audits were recorded this week.`;
    }).join('\n');
    case 'flipping': { const nm = l => l.length ? ` (${l.join(', ')})` : '', kk = [['Nursery', 'nursery'], ['Broodstock', 'broodstock']];
      return [`Ponds flipped in week ${a.week}: ` + kk.map(([L, k]) => `${L} ${a.recent[k].length}${nm(a.recent[k])}`).join('; ') + '.', `Ponds still in progress, excluding week ${a.week}: ` + kk.map(([L, k]) => `${L} ${a.earlier[k].length}${nm(a.earlier[k])}`).join('; ') + '.', 'The delay days are as highlighted in the table.'].join('\n'); }
    case 'brood_density': { const bd = a, f = (l, fn, nm) => l ? `${nm} ${fn(l.v)}${bd.thisWeek && l.w === bd.week ? '' : ` (no recounts this week; last recorded week ${l.w})`}` : `${nm}: no recounts recorded`;
      return `Broodstock ${f(bd.lastRatio, v => `${v.toFixed(2)}:1, ${(v / SEX_TARGET * 100).toFixed(0)}% of the 3:1 standard`, 'sex ratio was')}; ${f(bd.lastDensity, v => `${v.toFixed(2)} kg/m2, ${(v / bd.target_density * 100).toFixed(0)}% of the ${bd.target_density} kg/m2 target`, 'mean stocking density was')}.${bd.thisWeek ? ` ${bd.hapas} hapas were recounted this week.` : ''}`; }
    case 'prep_scoring': return a.length ? `${a.length} pond(s) flipped this month were scored; lowest overall: ${a[0].pond} at ${a[0].overall_score == null ? '-' : (a[0].overall_score * 100).toFixed(0) + '%'}.` : 'No ponds were scored this month.';
    case 'pond_depth': { if (!a.n) return 'No pond depth audit was recorded this week.'; const L = k => a.ponds.filter(p => p.band === k).map(p => p.pond), nm = l => l.length ? ` (${l.join(', ')})` : '';
      const out = [`${a.cnt.Green} of ${a.n} ponds (${(a.pct.Green * 100).toFixed(0)}%) are in the green band at the ${a.std} m standard depth${nm(L('Green'))}; ${a.cnt.Blue} in the blue band${nm(L('Blue'))}, low urgency for a top-up; ${a.cnt.Red} in the red band${nm(L('Red'))}${a.cnt.Red ? ', top up urgently' : ''}.`];
      if (a.noGauge.length) out.push(`No gauge in ${a.noGauge.map(p => p.pond).join(', ')}; the band colour was used.`);
      if (a.wrongGauge.length) out.push(`Gauge positioned wrongly in ${a.wrongGauge.map(p => p.pond).join(', ')}: re-fix the gauge so that its reading matches the band colour.`);
      return out.join('\n'); }
    case 'dyke': { const st = a.st; if (!a.cur.length) return 'No dirty hapas were collected this week.';
      const why = a.reasons.map(r => `${r.why} (${r.batches} pond${r.batches > 1 ? 's' : ''})`).join('; ');
      return `${st.within} of ${st.hapas} hapas (${(st.pct * 100).toFixed(0)}%) were collected within ${a.target} hours of exchange this week; average ${st.avg.toFixed(1)} h, longest ${st.max.toFixed(1)} h (${st.late.length} of ${st.batches} ponds over the maximum).${why ? '\nReasons: ' + why + '.' : ''}`; }
    case 'sinkers': return a.nursery.last || a.broodstock.last ? ['nursery', 'broodstock'].map(k => a[k].last ? `${k[0].toUpperCase() + k.slice(1)}: ${p(a[k].last.v)} of the ${a[k].std}-sinker standard (week ${a[k].last.w}).` : '').filter(Boolean).join(' ') : 'No sinker counts recorded this year.';
    case 'sr_efficiency': return a.last ? `Week ${a.last.w}: ${p(a.last.v)} males across ${a.last.cages} cage(s) sampled (target ${p(SR_TARGET)}). ${a.below} of ${a.total} samples this year were below the target.` : 'No sex reversal efficiency samples recorded.';
    case 'sr_feed': return a.total ? `${a.total} feed preparation(s) audited this year; SOP not followed in ${a.sopNo}.` : 'No sex reversal feed audits recorded.';
    case 'hapa_wash': {
      const c = a.tab.find(r => r.w === a.w), pv = a.tab.find(r => r.w === a.w - 1), f = n => Math.round(n).toLocaleString();
      if (!c || !(c.washed || c.dispatched || c.exchanged || c.installed)) return 'No hapa wash, dispatch, installation or exchange records for this week.';
      const out = [], lab = wl(a.w);
      if (c.gap == null) out.push(`Week ${lab}: ${f(c.dispatched)} hapas dispatched. The dispatched = exchanged + installed check starts once exchange and installation records exist.`);
      else {
        const r = Math.abs(c.pct), verdict = r <= .10 ? 'within the 10% tolerance' : r <= .20 ? 'outside the 10% tolerance, check the records' : 'more than 20% apart, investigate the records';
        out.push(`Week ${lab}: ${f(c.dispatched)} hapas dispatched; ${f(c.exchanged)} exchanged (${f(c.exN)} nursery, ${f(c.exB)} broodstock) and ${f(c.installed)} installed (${f(c.i20)} of 20 m², ${f(c.i80)} of 80 m²) = ${f(c.exchanged + c.installed)} accounted for. Dispatched is ${f(Math.abs(c.gap))} ${c.gap >= 0 ? 'above' : 'below'} exchanged + installed (${(r * 100).toFixed(1)}%), ${verdict}.`);
        const last = a.tab.filter(r => r.gap != null && r.w <= a.w).slice(-4), D = last.reduce((x, r) => x + r.dispatched, 0), A_ = last.reduce((x, r) => x + r.exchanged + r.installed, 0);
        if (last.length > 1 && D) out.push(`Over the last ${last.length} weeks ${f(A_)} of ${f(D)} dispatched hapas are accounted for (${(A_ / D * 100).toFixed(1)}%).`);
      }
      if (pv && pv.dispatched) out.push(c.dispatched === pv.dispatched ? `Dispatched unchanged on the previous week (${f(pv.dispatched)}).` : `Dispatched ${c.dispatched > pv.dispatched ? 'up' : 'down'} ${f(Math.abs(c.dispatched - pv.dispatched))} on the previous week (${f(pv.dispatched)}).`);
      if (c.washed || c.amount) {
        const top = a.sizeAmt.filter(r => r.amount).slice(0, 3).map(r => `${r.size} ${f(r.priced)} × ${f(r.amount / r.priced)} = ${f(r.amount)}`).join('; ');
        out.push(`Payment, week ${lab}: ${f(c.washed)} hapas washed, amount paid ${f(c.amount)} (washed × rate for each size)${c.washed - c.unpriced > 0 ? `, average ${(c.amount / (c.washed - c.unpriced)).toFixed(1)} per hapa` : ''}.${top ? ' By size: ' + top + '.' : ''}`);
        if (pv && pv.amount) out.push(c.amount === pv.amount ? `Amount paid unchanged on the previous week (${f(pv.amount)}).` : `Amount paid ${c.amount > pv.amount ? 'up' : 'down'} ${f(Math.abs(c.amount - pv.amount))} (${(Math.abs(c.amount - pv.amount) / pv.amount * 100).toFixed(0)}%) on the previous week (${f(pv.amount)}).`);
        if (c.unpriced) out.push(`${f(c.unpriced)} hapas washed this week have no rate and are not in the amount paid.`);
      }
      return out.join('\n');
    }
    default: return '';
  }
}

/** Pond preparation scoring: latest scored record per pond for ponds flipped in the month of the selected week, lowest overall first. */
export function prepScoring(data, y, w, sunIso) {
  const mon = String(sunIso).slice(0, 7), latest = new Map();
  for (const r of data.pond_prep_scoring || []) if (String(r.flipping_date).slice(0, 7) === mon) { const c = latest.get(r.pond); if (!c || String(r.flipping_date) > String(c.flipping_date)) latest.set(r.pond, r); }
  return [...latest.values()].sort((a, b) => (a.overall_score ?? 9) - (b.overall_score ?? 9));
}

// ---- picture grids (the report fills them automatically) ----
const dmy = d => { const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
export const hygieneCaption = p => [p.area, p.item, p.status, dmy(p.photo_date)].filter(Boolean).join(', ');
/** Biosecurity: up to 4 photos of the week, newest first, one per item/location before any repeat. rows come from bio_photos. */
export function pickBioPhotos(rows, n = 4) {
  const seen = new Set(), first = [], rest = [];
  for (const r of rows) { const k = r.item + '|' + r.location; (seen.has(k) ? rest : first).push(r); seen.add(k); }
  return first.concat(rest).slice(0, n).map(r => ({ path: r.file_path, caption: [r.item, r.location, dmy(r.log_date)].filter(Boolean).join(', '), bio: true }));
}
/** Pond flipping: the latest photo of every pond still in progress, whatever week it was taken. */
export function pickPondPhotos(data, y, w, photos, wk = null) {
  const latest = new Map(); for (const p of photos) { const k = String(p.pond).trim().toLowerCase(); if (!latest.has(k)) latest.set(k, p); }   // photos arrive newest first
  const seen = new Set(), out = [];
  for (const r of flips(data, y, w).progress) {
    const k = String(r.pond).trim().toLowerCase(), p = latest.get(k); if (!p || seen.has(k)) continue; seen.add(k);
    out.push({ row: p, caption: [r.pond, p.stage || `${r.done} of ${r.total} stages done`, dmy(p.photo_date)].join(', ') });
  }
  if (wk) { const used = new Set(out.map(o => o.row)); for (const p of photos) { const d = String(p.photo_date || '').slice(0, 10); if (d >= wk.lo && d <= wk.hi && !used.has(p)) out.push({ row: p, caption: [p.pond, p.stage, dmy(p.photo_date)].filter(Boolean).join(', ') }); } }   // every photo uploaded in the report week goes on the slide, any pond
  return out;
}

// ---- Salt bath (parasites before / after, concentration) and terminal (22-day) survival at transfer to lake. Plain descriptive figures for the dashboard.
const SB_SITES = [['tricho_skin', 'Tricho skin'], ['mono_skin', 'Mono skin'], ['tricho_gill', 'Tricho gills'], ['mono_gill', 'Mono gills']];   // Trichodina / Monogenea
const fin = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null;
const fr = v => { const x = fin(v); return x == null ? null : x; };   // survival is stored as a fraction; used exactly as stored (values above 100% are kept, never rescaled), so the app matches a manual average
const avg = a => { a = a.filter(x => x != null); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
export const SB_BANDS = ['No bath', '1-10', '11-15', '16-20', '21-25', '26+'];
const bandOf = c => c == null || c <= 0 ? 'No bath' : c <= 10 ? '1-10' : c <= 15 ? '11-15' : c <= 20 ? '16-20' : c <= 25 ? '21-25' : '26+';
export function saltBath(data, y, w) {
  const bath = yearRows(data.salt_bath, y, w), lake = yearRows(data.transfer_to_lake, y, w);
  const paired = bath.filter(r => SB_SITES.some(([k]) => fin(r[`before_${k}_prev`]) != null && fin(r[`after_${k}_prev`]) != null));
  const sites = SB_SITES.map(([k, lab]) => { const p = paired.filter(r => fin(r[`before_${k}_prev`]) != null && fin(r[`after_${k}_prev`]) != null);
    return { lab, n: p.length, before: avg(p.map(r => fin(r[`before_${k}_prev`]))), after: avg(p.map(r => fin(r[`after_${k}_prev`]))) }; }).filter(s => s.n);
  const all = (pre) => avg(paired.flatMap(r => SB_SITES.map(([k]) => fin(r[`${pre}_${k}_prev`]))));
  const before = all('before'), after = all('after');
  const hapas = paired.map(r => ({ id: `${r.pond}-${r.hapa_no}`, c: fin(r.bath_salinity), b: avg(SB_SITES.map(([k]) => fin(r[`before_${k}_prev`]))), a: avg(SB_SITES.map(([k]) => fin(r[`after_${k}_prev`]))) })).sort((p, q) => (p.c ?? 0) - (q.c ?? 0));
  // terminal survival: the Masterfile (Fingerling Transfer Worksheet tab) is the source; the survival column of the salt-bath file fills in hapas not found there
  const sv = lake.map(r => ({ pond: String(r.pond || '').toUpperCase(), s: fr(r.survival), wk: r.iso_week, key: `${String(r.pond).toUpperCase()}|${r.hapa_no}|${r.date_stocked_to_lake}` })).filter(r => r.s != null && r.s >= 0);
  const known = new Map(sv.map(r => [r.key, r.s]));
  const bands = SB_BANDS.map(b => { const v = bath.map(r => known.get(`${String(r.pond).toUpperCase()}|${r.hapa_no}|${r.transfer_date}`) ?? fr(r.terminal_survival)).map((s, i) => bandOf(fin(bath[i].bath_salinity)) === b ? s : null).filter(s => s != null && s >= 0);
    return { band: b, n: v.length, mean: avg(v) }; }).filter(x => x.n);
  const ponds = [...group(sv, r => r.pond)].map(([pond, g]) => ({ pond, n: g.length, mean: avg(g.map(r => r.s)) })).sort((p, q) => q.mean - p.mean);
  const wk = [...group(sv, r => r.wk)].sort((p, q) => p[0] - q[0]).map(([x, g]) => ({ w: x, mean: avg(g.map(r => r.s)) }));
  // per day / week / month (iso_week holds the period number, see period.js): trends over the period and the figures of the selected period itself
  const first = Math.min(w, ...paired.map(r => r.iso_week), ...sv.map(r => r.wk)), weeks = weeksTo(w, Math.min(52, w - first + 1));
  const pBy = group(paired, r => r.iso_week), sBy = group(sv, r => r.wk), pAvg = (g, pre) => g ? avg(g.flatMap(r => SB_SITES.map(([k]) => fin(r[`${pre}_${k}_prev`])))) : null;
  const per = { labels: weeks.map(wl), before: weeks.map(x => pAvg(pBy.get(x), 'before')), after: weeks.map(x => pAvg(pBy.get(x), 'after')), surv: weeks.map(x => sBy.has(x) ? avg(sBy.get(x).map(r => r.s)) : null),
    nHapas: weeks.map(x => (pBy.get(x) || []).length), nLake: weeks.map(x => (sBy.get(x) || []).length) };
  const cur = { before: pAvg(pBy.get(w), 'before'), after: pAvg(pBy.get(w), 'after'), nPaired: (pBy.get(w) || []).length, surv: sBy.has(w) ? avg(sBy.get(w).map(r => r.s)) : null, nLake: (sBy.get(w) || []).length };
  return { per, cur, nBath: bath.length, nPaired: paired.length, nPonds: new Set(paired.map(r => r.pond)).size, sites, before, after, red: before ? (before - after) / before : null, hapas, bands, ponds, wk, nLake: sv.length, mean: avg(sv.map(r => r.s)) };
}

// 22-day (terminal) survival as a curve, following the dashboard period (day / week / month): every pond-hapa transferred to the lake in the selected period, and the average per period to date.
// Source: the Masterfile (Fingerling Transfer Worksheet tab); the survival column of the salt-bath file fills in hapas that are not in the Masterfile yet.
export function terminalCurve(data, y, w) {
  const mode = S.period, MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const perOf = ds => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(ds || '')); if (!m) return null; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (mode === 'month' || mode === 'year') return { y: +m[1], w: +m[2] };
    if (mode === 'quarter') return { y: +m[1], w: Math.ceil(+m[2] / 3) };
    if (mode === 'day') return { y: +m[1], w: Math.round((t - Date.UTC(+m[1], 0, 1)) / DAY) + 1 };
    const th = t + (3 - ((new Date(t).getUTCDay() + 6) % 7)) * DAY, y0 = new Date(th).getUTCFullYear(); return { y: y0, w: 1 + Math.floor((th - Date.UTC(y0, 0, 4) + ((new Date(Date.UTC(y0, 0, 4)).getUTCDay() + 6) % 7) * DAY) / (7 * DAY)) }; };
  const items = [], known = new Set();
  for (const r of yearRows(data.transfer_to_lake, y, w)) { const v = fr(r.survival); known.add(`${String(r.pond).toUpperCase()}|${r.hapa_no}`); if (v != null && v >= 0) items.push({ id: `${String(r.pond || '(no pond)').toUpperCase()}-${r.hapa_no ?? ''}`, per: r.iso_week, v, d: r.date_stocked_to_lake }); }
  for (const r of data.salt_bath || []) { const v = fr(r.terminal_survival), p = perOf(r.transfer_date); if (v == null || v < 0 || !p || p.y !== y || p.w > w) continue; if (known.has(`${String(r.pond).toUpperCase()}|${r.hapa_no}`) && items.some(i => i.id === `${String(r.pond).toUpperCase()}-${r.hapa_no ?? ''}` && i.d === r.transfer_date)) continue; items.push({ id: `${String(r.pond).toUpperCase()}-${r.hapa_no ?? ''}`, per: p.w, v, d: r.transfer_date }); }
  const cur = items.filter(i => i.per === w).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const by = group(items, i => i.per), pers = weeksTo(w, 12);
  return { units: cur.map(i => i.id), values: cur.map(i => i.v), total: cur.length, avg: avg(cur.map(i => i.v)), trend: pers.map(x => by.has(x) ? avg(by.get(x).map(i => i.v)) : null), trendLabels: pers.map(wl), counts: pers.map(x => (by.get(x) || []).length) };
}

// Dirty hapas tracking: hours each pond's hapas stayed on the dyke between hapa exchange and collection (maximum 24 h). Period = collection date.
export function dyke(data, y, w) {
  const all = yearRows(data.dirty_hapas, y, w).filter(r => r.hours_on_dyke != null && r.collection_at);
  const rec = r => ({ pond: r.pond, n: Number(r.hapas) || 0, ex: String(r.exchange_at || ''), co: String(r.collection_at || ''), h: Number(r.hours_on_dyke), t: Number(r.target_hours) || 24, why: (r.comments || '').trim(), per: r.iso_week });
  const recs = all.map(rec).sort((a, b) => a.co.localeCompare(b.co) || a.pond.localeCompare(b.pond, undefined, { numeric: true }));
  const stat = list => { const hap = list.reduce((s, r) => s + r.n, 0), within = list.filter(r => r.h <= r.t).reduce((s, r) => s + r.n, 0), late = list.filter(r => r.h > r.t);
    return { batches: list.length, hapas: hap, within, pct: hap ? within / hap : null, avg: hap ? list.reduce((s, r) => s + r.h * r.n, 0) / hap : null, max: list.length ? Math.max(...list.map(r => r.h)) : null, late }; };
  const cur = recs.filter(r => r.per === w), by = group(recs, r => r.per), pers = weeksTo(w, 12), st = stat(cur);
  const reasons = [...group(st.late, r => r.why || 'No reason recorded')].map(([why, l]) => ({ why, batches: l.length, hapas: l.reduce((s, r) => s + r.n, 0), avgOver: l.reduce((s, r) => s + (r.h - r.t), 0) / l.length })).sort((a, b) => b.hapas - a.hapas);
  return { cur, st, reasons, target: cur[0]?.t || 24, labels: cur.map(r => r.pond), values: cur.map(r => r.h), trendLabels: pers.map(wl), avgTrend: pers.map(x => by.has(x) ? stat(by.get(x)).avg : null), pctTrend: pers.map(x => by.has(x) ? stat(by.get(x)).pct : null) };
}

// Pond depth audit: gauge reading / water level band per pond. Green = 1.4 m standard (no top-up), Blue = 1.3 m (low urgency), Red = below 1.3 m (top up now).
// The distribution is compared with the normal curve centred on the 1.4 m standard (spread = the observed spread about 1.4 m, never narrower than 0.05 m).
export const DEPTH_STD = 1.4, DEPTH_NOM = { Green: 1.4, Blue: 1.3, Red: 1.2 };
export const depthBand = d => { const r = Math.round(d * 100) / 100; return r >= 1.4 ? 'Green' : r >= 1.3 ? 'Blue' : 'Red'; };
const ncdf = (x, mu, sd) => { const z = (x - mu) / (sd * Math.SQRT2), t = 1 / (1 + 0.3275911 * Math.abs(z)), pl = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))), e = 1 - pl * Math.exp(-z * z); return 0.5 * (1 + (z >= 0 ? e : -e)); };
const depthSet = rows => {
  const last = new Map(); for (const r of rows.slice().sort((a, b) => String(a.audit_date).localeCompare(String(b.audit_date)) || String(a.audit_time || '').localeCompare(String(b.audit_time || '')))) last.set(r.pond, r);   // latest audit of each pond
  return [...last.values()].map(r => {
    const g = r.gauge_reading == null || r.gauge_reading === '' ? null : Number(r.gauge_reading), rec = ['Green', 'Blue', 'Red'].find(b => b.toLowerCase() === String(r.water_band || '').trim().toLowerCase()) || null;
    const band = g != null && !Number.isNaN(g) ? depthBand(g) : rec, depth = g != null && !Number.isNaN(g) ? g : band ? DEPTH_NOM[band] : null, issue = (r.gauge_issue || '').trim();
    const urg = (r.top_up || '').trim() || (band === 'Green' ? 'No top-up needed' : band === 'Blue' ? 'Low' : band === 'Red' ? 'High' : '');
    return { pond: r.pond, date: r.audit_date, gauge: g, band, depth, est: g == null, urgency: urg, issue, mismatch: g != null && rec && rec !== band, wrong: /wrong|position|shift/i.test(issue), nogauge: g == null, why: (r.comments || '').trim() };
  }).filter(p => p.band).sort((a, b) => String(a.pond).localeCompare(String(b.pond), undefined, { numeric: true }));
};
export function pondDepth(data, y, w) {
  const all = yearRows(data.pond_depth, y, w), wk = all.length ? Math.max(...all.map(r => r.iso_week)) : w, ponds = depthSet(all.filter(r => r.iso_week === wk));
  const n = ponds.length, cnt = { Green: 0, Blue: 0, Red: 0 }; for (const p of ponds) cnt[p.band]++;
  const gs = ponds.filter(p => p.gauge != null).map(p => p.gauge), mean = avg(gs), sd = Math.max(0.05, gs.length ? Math.sqrt(gs.reduce((s, v) => s + (v - DEPTH_STD) ** 2, 0) / gs.length) : 0.05);
  const centres = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6], cls = centres.map(c => ({ c, label: c === 1.0 ? '1.0 or less' : c === 1.6 ? '1.6 or more' : c.toFixed(1), n: 0, band: depthBand(c) }));
  for (const p of ponds) cls[Math.max(0, Math.min(6, Math.round((p.depth - 1.0) * 10)))].n++;
  cls.forEach((c, i) => { c.pct = n ? c.n / n : 0; const lo = i === 0 ? -Infinity : c.c - 0.05, hi = i === 6 ? Infinity : c.c + 0.05; c.exp = (hi === Infinity ? 1 : ncdf(hi, DEPTH_STD, sd)) - (lo === -Infinity ? 0 : ncdf(lo, DEPTH_STD, sd)); });
  const by = group(all, r => r.iso_week), pers = weeksTo(w, 12), set = x => by.has(x) ? depthSet(by.get(x)) : null;
  return { week: wk, w: wk, stale: all.length > 0 && wk !== w, ponds, n, cnt, pct: { Green: n ? cnt.Green / n : null, Blue: n ? cnt.Blue / n : null, Red: n ? cnt.Red / n : null }, mean, sd, cls, std: DEPTH_STD,
    noGauge: ponds.filter(p => p.nogauge), wrongGauge: ponds.filter(p => p.wrong || p.mismatch), topUp: ponds.filter(p => p.band !== 'Green'), high: ponds.filter(p => p.band === 'Red'),
    trendLabels: pers.map(wl), greenTrend: pers.map(x => { const l = set(x); return l && l.length ? l.filter(p => p.band === 'Green').length / l.length : null; }), avgTrend: pers.map(x => { const l = set(x); return l ? avg(l.filter(p => p.gauge != null).map(p => p.gauge)) : null; }) };
}
