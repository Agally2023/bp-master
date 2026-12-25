// How much the Best Practice audits contribute to the company targets: compliance and target progress for any day, week, month or year.
import { S, ensure } from './state.js?v=202612251231';
import { loadCfg, load as kload, WEIGHTS, plannedOn, terminalItems } from './kpi.js?v=202612251231';
import { weekly } from './weekly.js?v=202612251231';
import { PCS, RATE } from './targets-data.js?v=202612251231';
const D = s => new Date(s + 'T00:00:00Z'), I = d => d.toISOString().slice(0, 10), add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return I(d); };
export const mondayOf = s => { const d = D(s), n = d.getUTCDay() || 7; return add(s, 1 - n); };
export const weekNo = s => { const d = D(add(mondayOf(s), 3)), y = d.getUTCFullYear(); return { y, w: Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7) }; };
export const weekLabel = s => { const k = weekNo(s); return `${k.y} W${String(k.w).padStart(2, '0')}`; };
const dim = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
export const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);   // Nairobi date
export const mlabel = m => new Date(m + '-01T00:00:00Z').toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dlabel = s => D(s).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export function periods(mode, T = today()) {
  const out = [];
  if (mode === 'day') for (let i = 13; i >= 0; i--) { const d = add(T, -i); out.push({ key: d, label: dlabel(d), short: D(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), s: d, e: d }); }
  else if (mode === 'week') for (let i = 11; i >= 0; i--) { const m = add(mondayOf(T), -7 * i); out.push({ key: m, label: weekLabel(m), short: String(weekNo(m).w), s: m, e: add(m, 6) }); }
  else if (mode === 'month') { let y = +T.slice(0, 4), mo = +T.slice(5, 7); for (let i = 0; i < 12; i++) { const k = `${y}-${String(mo).padStart(2, '0')}`; out.unshift({ key: k, label: mlabel(k), short: mlabel(k).slice(0, 3), s: k + '-01', e: k + '-' + dim(k) }); if (--mo === 0) { mo = 12; y--; } } }
  else for (let y = +T.slice(0, 4) - 1; y <= +T.slice(0, 4); y++) out.push({ key: String(y), label: String(y), s: y + '-01-01', e: y + '-12-31' });
  return out;
}
export async function loadAll(cfg) { await kload(cfg); await ensure(['transfer_to_lake', 'weekly_report', 'salt_bath'], -Infinity, true); }
export function model(cfg, T = today()) {
  const act = Object.entries(cfg.active).filter(([, v]) => v).map(([k]) => k), day = {}, wk = {};
  for (const k of act) { const f = S.reg.modules.find(m => m.key === k)?.dateField; day[k] = new Set(); wk[k] = new Set(); if (!f) continue; for (const r of (k === 'day3_recounts' ? S.data[k] : S.kpiDates?.[k]?.rows) || S.data[k] || []) { const s = String(r[f] || '').slice(0, 10); if (s.length === 10) { day[k].add(s); wk[k].add(mondayOf(s)); } } }
  const lake = (S.data.transfer_to_lake || []).map(r => ({ d: String(r.date_stocked_to_lake || '').slice(0, 10), a: num(r.pcs_to_lake), b: num(r.pcs_stocked), h: num(r.hatch_rate) })).filter(r => r.d.length === 10);
  const label = k => S.reg.modules.find(m => m.key === k)?.label || k;
  const weeksIn = p => { const w = []; for (let m = mondayOf(p.s); m <= p.e; m = add(m, 7)) { const th = add(m, 3); if (th >= p.s && th <= p.e && m <= T) w.push(m); } return w; };
  // Compliance = days an audit was recorded ÷ days it is planned (Week 50 plan weekdays), up to today. Extra days count too, so it can pass 100%.
  const compliance = p => {
    const pe = {}, per = {}; let e = 0, dn = 0;
    const assumed = new Set();   // active audits with no record at all in the audit files are counted as 4 stars (the 105% to 110% band, taken as its middle, 107.5%)
    for (const k of act) { let x = 0, y = 0; for (let d = p.s; d <= p.e && d <= T; d = add(d, 1)) { if (plannedOn(k, D(d).getUTCDay() || 7, d)) x++; if (day[k].has(d)) y++; } if (!day[k].size && x > 0) { y = x * 1.075; assumed.add(k); } pe[k] = x; per[k] = y; }
    const used = act.filter(k => pe[k] > 0); used.forEach(k => { e += pe[k]; dn += per[k]; });
    return { assumed, n: used.length, exp: e, done: dn, pct: used.length ? used.reduce((t, k) => t + per[k] / pe[k], 0) / used.length * 100 : null, per, pe, daily: p.s === p.e, plan: new Set(used), weeks: weeksIn(p).length };
  };
  // a month with no target in the Monthly targets sheet (e.g. December) uses the latest earlier month's target, so a week or day is never compared with a missing or partial target
  const fb = (tbl, m, key) => { const ks = Object.keys(tbl).filter(x => x <= m && tbl[x][key] != null).sort(); return ks.length ? tbl[ks.at(-1)][key] : null; };
  const fbDaily = (m, key) => { const ks = Object.keys(PCS).filter(x => x <= m && PCS[x][key] != null).sort(), k = ks.at(-1); return k ? PCS[k][key] / dim(k) : null; };   // the daily target of the month it comes from
  const target = (p, key) => { let t = 0, any = false; for (let d = p.s; d <= p.e && d <= T; d = add(d, 1)) { const v = fbDaily(d.slice(0, 7), key); if (v != null) { t += v; any = true; } } return any ? t : null; };
  const d3 = (S.data.day3_recounts || []).map(r => ({ d: String(r.recount_date || '').slice(0, 10), a: num(r.recount_pcs), b: num(r.in_fish_no) })).filter(r => r.d.length === 10);
  const actual = p => { const r = lake.filter(x => x.d >= p.s && x.d <= p.e), a = r.reduce((s, x) => s + (x.a || 0), 0), pairs = r.filter(x => x.a > 0 && x.b > 0 && x.a <= x.b * 1.05), sb = pairs.reduce((s, x) => s + x.b, 0), hr = r.filter(x => x.h > 0).map(x => x.h <= 1.5 ? x.h : x.h / 100);
    const q = d3.filter(x => x.d >= p.s && x.d <= p.e && x.a > 0 && x.b > 0), qb = q.reduce((t, x) => t + x.b, 0);
    // hatch rate, egg efficiency and egg weight come from the Weekly report data (weeks whose Thursday falls in the period); records fill in the hatch rate when no week applies
    const ws = weekly().filter(w => { const th = new Date(Date.parse(w.end) - 3 * 864e5).toISOString().slice(0, 10); return th >= p.s && th <= p.e; }), mn = l => l.length ? l.reduce((x, y) => x + y, 0) / l.length : null,
      wh = mn(ws.filter(w => w.hatch != null).map(w => w.hatch)), we = mn(ws.filter(w => w.yield != null).map(w => w.yield)), kw = ws.filter(w => w.kg != null && w.kgT), pw = ws.filter(w => w.pond != null && w.pondT), lw = ws.filter(w => w.lake != null && w.lakeT), sm = (l, k) => l.reduce((x, w) => x + w[k], 0);
    return { pond: pw.length ? sm(pw, 'pond') : null, pondT: pw.length ? sm(pw, 'pondT') : null, lakeW: lw.length ? sm(lw, 'lake') : null, lakeWT: lw.length ? sm(lw, 'lakeT') : null, eff: we, effT: 1.7, eggs: kw.length ? kw.reduce((x, w) => x + w.kg, 0) : null, eggsT: kw.length ? kw.reduce((x, w) => x + w.kgT, 0) : null, d3: qb ? q.reduce((t, x) => t + x.a, 0) / qb : null, lake: lw.length ? sm(lw, 'lake') : r.length ? a : null, lakeT: lw.length ? sm(lw, 'lakeT') : null, surv: (() => { const t = terminalItems().filter(x => x.d >= p.s && x.d <= p.e); return t.length ? t.reduce((s, x) => s + x.v, 0) / t.length : null; })(), hatch: wh ?? (hr.length ? hr.reduce((s, x) => s + x, 0) / hr.length : null), stocked: sb }; };
  const rate = (p, key) => fb(RATE, p.e.slice(0, 7), key) ?? fb(RATE, p.s.slice(0, 7), key);
  // weekly relationship between compliance and survival over the last completed weeks
  const rel = (() => { const rows = []; for (let m = add(mondayOf(T), -7); rows.length < 40 && m >= '2025-01-01'; m = add(m, -7)) { const p = { s: m, e: add(m, 6), key: m }, c = compliance(p), a = actual(p); if (c.pct != null && a.surv != null && a.stocked > 0) rows.push({ m, c: c.pct, s: a.surv * 100, b: a.stocked }); }
    const full = rows.filter(r => r.c >= 99.9), part = rows.filter(r => r.c < 99.9), avg = a => a.reduce((s, x) => s + x.s, 0) / a.length;
    const mx = rows.reduce((s, r) => s + r.c, 0) / (rows.length || 1), my = rows.reduce((s, r) => s + r.s, 0) / (rows.length || 1);
    const sxy = rows.reduce((s, r) => s + (r.c - mx) * (r.s - my), 0), sxx = rows.reduce((s, r) => s + (r.c - mx) ** 2, 0), syy = rows.reduce((s, r) => s + (r.s - my) ** 2, 0);
    return { rows, full, part, fAvg: full.length ? avg(full) : null, pAvg: part.length ? avg(part) : null, r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null, avgStocked: rows.length ? rows.reduce((s, r) => s + r.b, 0) / rows.length : 0 }; })();
  const dayTarget = d => fbDaily(d.slice(0, 7), 'lake');   // stock to lake: the monthly figure spread evenly = the daily target
  const dayLake = d => lake.filter(x => x.d === d).reduce((t, x) => t + (x.a || 0), 0);
  return { dayTarget, dayLake, act, label, compliance, target, actual, rate, rel, weeksIn, share: act.length ? WEIGHTS.audit / act.length : 0, sup: k => k, fb, hasOwn: m => PCS[m] != null };
}
