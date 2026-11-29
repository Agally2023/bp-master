// Day-3 recounts vs terminal (22-day) survival of the same hapas, by month.
// Day-3 survival: 3-Day Pond Survival (Recounts). Terminal survival: VF Hatchery Masterfile, Fingerling Transfer Worksheet tab (matched on pond + hapa, the transfer
// following the recount); the salt-bath file's terminal survival fills in hapas that are not in the Masterfile yet.
import * as T from './stats.js?v=202611290743';
const { fp, fn, fpc, describe } = T;
const num = v => { if (v == null || v === '') return null; const x = Number(String(v).replace(/[^0-9.\-eE]/g, '')); return Number.isFinite(x) ? x : null; };
const frac = v => { const x = num(v); return x == null ? null : x > 1.5 ? x / 100 : x; };
const day = s => { const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(t) ? t / 864e5 : null; };
const key = (p, h) => `${String(p || '').trim().toUpperCase()}|${num(h)}`;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = ym => { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1]} ${y}`; };

// all matched hapas (recount month = month of the day-3 recount)
export function recountPairs(D) {
  const lake = new Map(), bath = new Map();
  for (const r of D.transfer_to_lake || []) { const s = frac(r.survival), d = day(r.date_stocked_to_lake); if (s == null || d == null) continue; const k = key(r.pond, r.hapa_no); (lake.get(k) || lake.set(k, []).get(k)).push({ d, s }); }
  for (const r of D.salt_bath || []) { const s = frac(r.terminal_survival); if (s == null) continue; bath.set(key(r.pond, r.hapa_no) + '|' + String(r.stocking_date || '').slice(0, 10), s); }
  const out = [];
  for (const r of D.day3_recounts || []) {
    const d3 = frac(r.survival), rd = day(r.recount_date); if (d3 == null || rd == null) continue;
    const k = key(r.pond, r.hapa);
    let term = null, via = null;
    const c = (lake.get(k) || []).filter(x => x.d > rd && x.d <= rd + 45).sort((a, b) => a.d - b.d)[0];
    if (c) { term = c.s; via = 'Masterfile'; } else if (bath.has(k + '|' + String(r.stocking_date || '').slice(0, 10))) { term = bath.get(k + '|' + String(r.stocking_date || '').slice(0, 10)); via = 'Salt bath file'; }
    out.push({ rd: String(r.recount_date).slice(0, 10), ym: String(r.recount_date).slice(0, 7), id: `${String(r.pond).toUpperCase()}-${num(r.hapa) ?? r.hapa}`, pond: String(r.pond).toUpperCase(), d3, term, via });
  }
  return out;
}
export const recountMonths = D => { const m = new Map(); for (const p of recountPairs(D)) if (p.term != null) m.set(p.ym, (m.get(p.ym) || 0) + 1); return [...m.keys()].sort().reverse(); };

// the analysis for one month, in the same shape as the Statistics catalogue ({ title, objective, n, stats, chart, table, comment })
export function recountTerminal(D, ym) {
  const all = recountPairs(D).filter(p => p.ym === ym), recounted = all.length, matched = all.filter(p => p.term != null);
  const ok = matched.filter(p => p.d3 > 0 && p.d3 <= 1 && p.term > 0 && p.term <= 1), over = matched.length - ok.length;
  const title = `Day-3 recount vs terminal survival, ${monthLabel(ym)}`, objective = 'Compare the 3-day recount survival with the terminal (22-day) survival of the same hapas: variability of each (coefficient of variation) and the correlation between them.';
  const base = { id: 'recount_terminal', group: 'Nursery', title, objective, ym };
  if (ok.length < 3) return { ...base, n: ok.length, stats: [['Hapas recounted', recounted], ['Matched to terminal survival', matched.length]], chart: null, table: null,
    comment: `Too few records (${ok.length} matched hapas with survival between 0 and 100%) to calculate the coefficient of variation and correlation. Hapas are matched when they appear in both the 3-Day Survival file and the Fingerling Transfer Worksheet tab; import both files to complete the month.` };
  const d3 = ok.map(p => p.d3), tm = ok.map(p => p.term);
  const mean = v => v.reduce((x, y) => x + y, 0) / v.length, sd = v => { const m = mean(v); return Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length - 1)); };
  const cv = v => sd(v) / mean(v), m3 = mean(d3), mt = mean(tm), c3 = cv(d3), ct = cv(tm);
  const sx = sd(d3), sy = sd(tm), r = sx && sy ? d3.reduce((acc, x, i) => acc + (x - m3) * (tm[i] - mt), 0) / ((ok.length - 1) * sx * sy) : null;
  const strength = r == null ? '' : Math.abs(r) >= 0.7 ? 'strong' : Math.abs(r) >= 0.4 ? 'moderate' : Math.abs(r) >= 0.2 ? 'weak' : 'no clear';
  const sorted = [...ok].sort((a, b) => a.rd < b.rd ? -1 : a.rd > b.rd ? 1 : a.id.localeCompare(b.id, undefined, { numeric: true })), shown = sorted;   // every recounted unit, in the order of its recount date
  const pc1 = v => (v * 100).toFixed(1) + '%';
  const comment = `Hapas recounted in ${monthLabel(ym)}: average day-3 survival ${pc1(m3)} (coefficient of variation ${pc1(c3)}) and average terminal (22-day) survival ${pc1(mt)} (coefficient of variation ${pc1(ct)}). Correlation between the two (r) is ${r == null ? '–' : r.toFixed(2)}, ${strength === 'no clear' ? 'no clear' : 'a ' + strength + (r < 0 ? ' negative' : '')} relationship across ${ok.length} hapas.` + (over ? ` ${over} matched hapa${over > 1 ? 's' : ''} with a survival above 100% (recount or entry error) were left out.` : '');
  return { ...base, n: ok.length, comment,
    stats: [['Hapas recounted', recounted], ['Matched', matched.length], ['Day-3 average', pc1(m3)], ['Terminal average', pc1(mt)], ['CV day-3', pc1(c3)], ['CV terminal', pc1(ct)], ['Correlation r', r == null ? '–' : r.toFixed(2)]],
    charts: [{ kind: 'line', cats: shown.map(p => p.id), series: [['Day-3 survival', shown.map(p => p.d3), 'CB8306'], ['Terminal (22-day) survival', shown.map(p => p.term), '0E812E']], x: 'Pond-hapa unit, in order of recount date (' + shown.length + ' units)', y: 'Survival (%)', pct: true, min: 0, max: 1, w: Math.max(520, shown.length * 15), maxLabels: 400, dots: shown.length < 60 }],
    table: { head: ['Hapa', 'Day-3', 'Terminal', 'Change (pts)'], rows: sorted.slice(0, 12).map(p => [p.id, fpc(p.d3), fpc(p.term), ((p.term - p.d3) * 100).toFixed(1)]) } };
}

// average terminal (22-day) survival per month of transfer to the lake (Masterfile, Fingerling Transfer Worksheet tab)
export function terminalByMonth(D) {
  const m = new Map();
  for (const r of D.transfer_to_lake || []) { const v = frac(r.survival), ym = String(r.date_stocked_to_lake || '').slice(0, 7); if (v == null || v <= 0 || v > 1 || !/^\d{4}-\d\d$/.test(ym)) continue; const o = m.get(ym) || { sum: 0, n: 0 }; o.sum += v; o.n++; m.set(ym, o); }
  return [...m.keys()].sort().map(ym => ({ ym, avg: m.get(ym).sum / m.get(ym).n, n: m.get(ym).n }));
}

// terminal survival by pond for each month of transfer to the lake (Masterfile; the salt-bath file fills in hapas that are not in the Masterfile yet)
export function pondsByMonth(D) {
  const seen = new Set(), rows = [], add = (pond, hapa, ym, v, via) => { if (v == null || v <= 0 || v > 1 || !/^\d{4}-\d\d$/.test(ym) || !pond) return; rows.push({ pond: String(pond).trim().toUpperCase(), ym, v, via }); };
  for (const r of D.transfer_to_lake || []) { const ym = String(r.date_stocked_to_lake || '').slice(0, 7); seen.add(key(r.pond, r.hapa_no) + '|' + ym); add(r.pond, r.hapa_no, ym, frac(r.survival), 'Masterfile'); }
  for (const r of D.salt_bath || []) { const d = day(r.stocking_date || r.date_treated); if (d == null) continue; const ym = new Date((d + 22) * 864e5).toISOString().slice(0, 7); if (seen.has(key(r.pond, r.hapa_no) + '|' + ym)) continue; add(r.pond, r.hapa_no, ym, frac(r.terminal_survival), 'Salt bath file'); }
  const by = new Map(); for (const r of rows) { (by.get(r.ym) || by.set(r.ym, []).get(r.ym)).push(r); }
  return by;
}
