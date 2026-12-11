// Registry-driven import/derive/validate engine. Same rules as the Python report engine.
import { isoWeek, sha256, todayIso, iso } from './util.js?v=202612110930';

export const ERR = /^#(REF!|VALUE!|DIV\/0!|N\/A|NAME\?|NUM!|NULL!)$/;
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const isEmpty = v => v == null || (typeof v === 'string' && (v.trim() === '' || ERR.test(v.trim())));

export const storedFields = m => m.fields.filter(f => !f.virtual && !f.excel_formula);
export const entryFields = m => m.fields.filter(f => !f.derived && !f.virtual || f.virtual);

export function findHeaderRow(rows, header, from = 0) {
  const want = norm(header);
  for (let i = from; i < Math.min(rows.length, 80); i++) {
    const first = (rows[i] || []).find(v => v != null && String(v).trim() !== '');
    if (first != null && norm(first) === want) return i;
  }
  return -1;
}
export function mapColumns(headerCells, spec) {
  const hs = headerCells.map(norm); const idx = {}; const missing = [];
  for (const [field, pref] of Object.entries(spec.map || {})) {
    const prefs = Array.isArray(pref) ? pref : [pref]; let found = -1;
    for (const p of prefs) {
      const k = spec.exact ? hs.indexOf(norm(p)) : hs.findIndex(x => x && x.startsWith(String(p).replace(/\s+/g, ' ').toLowerCase()));
      if (k >= 0) { found = k; break; }
    }
    idx[field] = found; if (found < 0) missing.push(field);
  }
  return { idx, missing };
}

// ---- value coercion
export function toIsoDate(v) {
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  if (typeof v !== 'string') return null; const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {   // text dates must be real calendar days; "2026-31-08" (year-day-month) is read as 31 Aug 2026 instead of reaching the database as an invalid date
    const ok = (y, mo, d) => mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(+y, +mo, 0)).getUTCDate();
    if (ok(m[1], +m[2], +m[3])) return `${m[1]}-${m[2]}-${m[3]}`;
    if (ok(m[1], +m[3], +m[2])) return `${m[1]}-${m[3]}-${m[2]}`;
    return null;
  }
  m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
// Date and time as local wall-clock text 'YYYY-MM-DD HH:MM' (no time zone shift); Excel serial numbers keep their time of day
export function toIsoDateTime(v) {
  const wall = ms => new Date(Math.round(ms / 60000) * 60000).toISOString().slice(0, 16).replace('T', ' ');
  if (v instanceof Date) return isNaN(v) ? null : wall(v.getTime());
  if (typeof v === 'number' && v > 20000 && v < 80000) return wall((v - 25569) * 86400000);
  if (typeof v !== 'string') return null; const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${(m[4] || '0').padStart(2, '0')}:${m[5] || '00'}`;
  m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')} ${(m[4] || '0').padStart(2, '0')}:${m[5] || '00'}`; }
  return null;
}
export const hoursBetween = (a, b) => { if (!a || !b) return null; const t = x => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10), +x.slice(11, 13) || 0, +x.slice(14, 16) || 0); return Math.round((t(b) - t(a)) / 36e5 * 100) / 100; };
export function coerce(f, v) {
  if (isEmpty(v)) return null;
  switch (f.type) {
    case 'date': return toIsoDate(v);
    case 'datetime': return toIsoDateTime(v);
    case 'int': { const n = Number(typeof v === 'string' ? v.replace(/,/g, '') : v); return Number.isFinite(n) ? Math.round(n) : null; }
    case 'num': { const n = Number(typeof v === 'string' ? v.replace(/,/g, '').replace(/%$/, '') : v); return Number.isFinite(n) ? n : null; }
    case 'bool': return v === true || /^(true|yes|1)$/i.test(String(v));
    default: { if (v instanceof Date) return v.toISOString().slice(0, 10); const s = String(v).trim(); return s === '' ? null : s; }
  }
}
// Pond list (ponds.json, from the "Pond Allocation file" tab of the hapa coverage audit). Pond fields must match it.
let POND_MAP = new Map();
const pondKey = v => String(v ?? '').toUpperCase().replace(/[\s_]+/g, '').replace(/^HO-/, 'H0-');
export function setPonds(list) { POND_MAP = new Map(list.map(p => [pondKey(p), p])); }
export const pondCanon = v => POND_MAP.get(pondKey(v));
export function normalizeRow(m, row) {
  for (const f of m.fields) if (f.pond && row[f.name] != null) { const c = pondCanon(row[f.name]); if (c) row[f.name] = c; }
  for (const [k, rule] of Object.entries(m.normalize || {})) {
    if (row[k] == null) continue;
    if (rule === 'ras') row[k] = String(row[k]).toUpperCase().replace(/\s+/g, '');
    else if (Array.isArray(rule)) { const c = rule.find(x => x.toLowerCase() === String(row[k]).trim().toLowerCase()); if (c) row[k] = c; }
  }
  return row;
}
const r4 = (v, n) => n == null ? v : Math.round(v * 10 ** n) / 10 ** n;
// Formula columns of the parent Excel files (rebuilt here so the stored data, records and exports carry them): week/month/year from the date, ratios, differences, coverage.
const CALC = {
  // Stage split rebuilt from the stored total, mixed height and % stage 1 & 2 (the Masterfile holds the split as heights; total = stage 1&2 + stage 3&4 + mixed)
  egg_volumetric_jars: r => { const t = r.total_h == null || r.total_h === '' ? null : +r.total_h; if (!t) return {}; const m = +r.mixed_h || 0, p = Math.min(1, Math.max(0, +r.pct12 || 0)), r1 = v => Math.round(v * 10) / 10;
    const s12 = r1(p * t), s34 = Math.max(0, r1(t - s12 - m)), lab = m > 0 && m >= Math.max(s12, s34) ? 'Mixed' : s34 > s12 ? 'Stage 3 & 4' : 'Stage 1 & 2';
    return { stage12_h: s12, stage34_h: s34, pct34: Math.round(s34 / t * 1e4) / 1e4, eggs_received: lab }; },
  do_temp_drone: r => ({ difference_in_do_between_first_and_secon: sub(r.do_second_use, r.do_first_use), difference_in_temp_between_first_and_sec: sub(r.temperature_second_use, r.temp_first_use) }),
  do_temp_mis_truck: r => ({ difference_in_do_between_first_and_secon: sub(r.do_second_use, r.do_first_use), difference_in_temp_between_first_and_sec: sub(r.temperature_second_use, r.temp_first_use) }),
  egg_disinfection: r => ({ parasites_per_100_eggs_before: div(r.parasite_count_before, r.eggs_sampled, 100), parasites_per_100_eggs_after: div(r.parasite_count_after, r.eggs_sampled, 100) }),
  egg_viability: r => ({ unfertilized_eggs_before_disinfection_2: div(r.unfertilized_eggs_before_disinfection, r.sample), fertilized_but_dead_eggs_before_disinfec_2: div(r.fertilized_but_dead_eggs_before_disinfec, r.sample), fertilized_egg_before_disinfection_2: div(r.fertilized_egg_before_disinfection, r.sample) }),
  fry_culling: r => ({ calculated_number_to_cull_per_tray: div(r.calculated_required_weight_per_tray, r.calculated_abw), actual_estimated_number_to_cull: div(r.actual_weight_per_tray, r.calculated_abw), difference_between_calculated_no_and_act: sub(div(r.calculated_required_weight_per_tray, r.calculated_abw), div(r.actual_weight_per_tray, r.calculated_abw)), variance_in_weight: sub(div(r.actual_weight_per_tray, r.calculated_required_weight_per_tray), 1) }),
  broodstock_density: r => { const tb = r.female_biomass == null && r.male_biomass == null ? null : (+r.female_biomass || 0) + (+r.male_biomass || 0); return { f_m_ratio: div(r.female_count, r.male_count), actual_total_biomass: tb, actual_stocking_density: tb == null ? null : tb / 80, female_abw: div(r.female_biomass, r.female_count, 1000), male_abw: div(r.male_biomass, r.male_count, 1000) }; },
  pond_feeding: r => ({ stocked_number: r.stocking_density_m2 == null || r.hapa_size == null ? null : +r.stocking_density_m2 * +r.hapa_size }),
  hapa_cov_unaerated: r => hapaCov(r), hapa_cov_aerated: r => hapaCov(r),
};
const num_ = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
const sub = (a, b) => num_(a) == null || num_(b) == null ? null : Math.round((num_(a) - num_(b)) * 1e6) / 1e6;
const div = (a, b, k = 1) => num_(a) == null || !num_(b) ? null : Math.round(num_(a) / num_(b) * k * 1e6) / 1e6;
const hapaCov = r => { const area = num_(r.number_of_active_hapas) == null || num_(r.active_hapa_area) == null ? null : num_(r.number_of_active_hapas) * num_(r.active_hapa_area); return { active_area: area, hapa_coverage: div(area, r.new_water_surface_area) }; };
const hapaSize = v => { const t = String(v ?? '').trim(); if (!t) return v; const rs = /\bra[a-z]*el\b/i.test(t), n = /^(\d+)\s*(m²|m2|s\b)/i.exec(t); if (n) return rs ? `${n[1]}s Raschel` : `${n[1]}s hapas`; if (/^ra[a-z]*el$/i.test(t)) return '80s Raschel'; return t.replace(/\s*hapas?$/i, ' Hapas'); };
export function derive(m, row) {
  for (const d of m.derive || []) {
    const g = k => row[k] == null || row[k] === '' ? null : Number(row[k]);
    switch (d.fn) {
      case 'isoweek': { const v = row[d.date]; if (v) { const w = isoWeek(v); row.iso_year = w.year; row.iso_week = w.week; } else { row.iso_year = row.iso_week = null; } break; }
      case 'ratio': { const a = g(d.num), b = g(d.den); row[d.out] = a != null && b ? r4(a / b, d.round) : null; break; }
      case 'ratio_m1': { const a = g(d.num), b = g(d.den); row[d.out] = a != null && b ? r4(a / b - 1, d.round) : null; break; }
      case 'minus': { const a = g(d.a), b = g(d.b); row[d.out] = a != null && b != null ? r4(a - b, d.round) : null; break; }
      case 'product': { const a = g(d.a), b = g(d.b); row[d.out] = a != null && b != null ? r4(a * b, d.round) : null; break; }
      case 'sum': row[d.out] = d.of.reduce((s, k) => s + (g(k) || 0), 0); break;
      case 'gt0': row[d.out] = (g(d.of) || 0) > 0; break;
      case 'concat': row[d.out] = d.parts.every(k => row[k] != null && row[k] !== '') ? d.parts.map(k => row[k]).join(d.sep) : null; break;
      case 'countpos': row[d.out] = d.of.filter(k => (g(k) || 0) > 0).length; break;
      case 'hours': row[d.out] = hoursBetween(row[d.a], row[d.b]); if (row[d.out] != null && d.round != null) row[d.out] = Math.round(row[d.out] * 10 ** d.round) / 10 ** d.round; break;
      case 'days': { const a = row[d.a] ? Date.parse(String(row[d.a]).slice(0, 10)) : NaN, b = row[d.b] ? Date.parse(String(row[d.b]).slice(0, 10)) : NaN; row[d.out] = Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((a - b) / 864e5); break; }
      case 'hapasize': row[d.field] = hapaSize(row[d.field]); break;
      case 'datepart': row[d.out] = row[d.of] ? String(row[d.of]).slice(0, 10) : null; break;
      case 'default': if (row[d.field] == null || row[d.field] === '') row[d.field] = d.value; break;
      case 'pond_prep': pondPrep(m, row); break;
      case 'sumcols': row[d.out] = d.of.reduce((s, k) => s + (g(k) || 0), 0); break;
    }
  }
  const dt = row.date || row.audit_date;
  const names = new Set(m.fields.map(f => f.name));
  if (dt) { const w = isoWeek(dt); const put = (k, v) => { if (names.has(k) && row[k] == null) row[k] = v; }; put('week', w.week); put('week_no', w.week); put('year', w.year); put('month', +String(dt).slice(5, 7)); }
  if (CALC[m.key]) for (const [k, v] of Object.entries(CALC[m.key](row))) if (names.has(k) && row[k] == null) row[k] = v;
  return row;
}
// Pond Preparation Scoring: same rules as the "Pond Scoring" sheet (stage = KPIs met / 5; preparation = average of the stages;
// WQ = parameters inside their limit / parameters tested; post-stocking = KPIs passed / KPIs with data; overall = average of preparation and post-stocking).
function pondPrep(m, row) {
  const R = m.rules, n = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v), r4 = v => v == null ? null : Math.round(v * 1e4) / 1e4;
  if (n(row.survival_3doc) > 3) row.survival_3doc = n(row.survival_3doc) / 100;   // typed as a percentage
  if (n(row.parasite_d6) > 1.5) row.parasite_d6 = n(row.parasite_d6) / 100;
  const st = R.stages.map(k => { const kk = n(row['k_' + k]); const sc = kk == null ? null : r4(kk / R.kpis); row['s_' + k] = sc; return sc; }).filter(v => v != null);
  const prep = st.length ? st.reduce((a, b) => a + b, 0) / st.length : null; row.prep_score = r4(prep);
  const t = [['ammonia', v => v <= R.ammonia], ['nitrite', v => v <= R.nitrite], ['nitrate', v => v <= R.nitrate], ['calcium_hardness', v => v <= R.calcium_hardness], ['secchi', v => v >= R.secchi],
    ['ph', v => v >= R.ph_lo && v <= R.ph_hi], ['dissolved_oxygen', v => v >= R.dissolved_oxygen], ['chlorine_residue', v => v <= R.chlorine_residue]].filter(([k]) => n(row[k]) != null);
  row.wq_score = t.length ? r4(t.filter(([k, f]) => f(n(row[k]))).length / t.length) : null;
  const p = [];
  if (n(row.survival_3doc) != null) p.push(n(row.survival_3doc) >= R.surv);
  if (n(row.mort_d7) != null || n(row.mort_d14) != null) p.push((n(row.mort_d7) == null || n(row.mort_d7) < R.mort) && (n(row.mort_d14) == null || n(row.mort_d14) < R.mort));
  if (n(row.parasite_d6) != null) p.push(n(row.parasite_d6) < R.prev);
  if (row.wq_score != null) p.push(row.wq_score >= R.wq_pass);
  const post = p.length ? p.filter(Boolean).length / p.length : null; row.post_score = r4(post);
  row.overall_score = prep != null && post != null ? r4((prep + post) / 2) : null;
  const b = row.overall_score == null ? null : [...R.bands].reverse().find(([lim]) => row.overall_score >= lim); row.rating = b ? b[1] : null;
  if (t.length) {
    const a = [], x = k => n(row[k]);
    if ((x('ammonia') != null && x('ammonia') > R.ammonia) || (x('nitrite') != null && x('nitrite') > R.nitrite) || (x('nitrate') != null && x('nitrate') > R.nitrate)) a.push('Flush (ammonia/nitrite/nitrate)');
    if (x('secchi') != null && x('secchi') < R.secchi) a.push('Flush (Secchi low)');
    if (x('calcium_hardness') != null && x('calcium_hardness') > R.calcium_hardness) a.push('Review hardness');
    if (x('ph') != null && (x('ph') < R.ph_lo || x('ph') > R.ph_hi)) a.push('Adjust pH');
    if (x('dissolved_oxygen') != null && x('dissolved_oxygen') < R.dissolved_oxygen) a.push('Aerate (low DO)');
    if (x('chlorine_residue') != null && x('chlorine_residue') > R.chlorine_residue) a.push('Flush (chlorine residue)');
    row.action_points = a.length ? a.join('; ') : 'No action';
  } else row.action_points = null;
}
export function stored(m, row) { const o = {}; for (const f of storedFields(m)) o[f.name] = row[f.name] ?? null; return o; }
export async function rowHash(m, row, occ) {
  const s = stored(m, row); const keys = Object.keys(s).sort();
  if (m.natural) return sha256(m.key + '|nat|' + m.natural.map(k => String(s[k] ?? '')).join('|') + '|#' + occ);   // same hapa/pond/day = same record, even if values were updated
  return sha256(m.key + '|' + keys.map(k => k + '=' + JSON.stringify(s[k])).join('|') + '|#' + occ);
}

// ---- parse one sheet according to an import spec
export function parseSheet(m, spec, rows) {
  const hi = findHeaderRow(rows, spec.header, spec.headerFrom || 0); if (hi < 0) return null;
  if (m.special === 'flip') return parseFlip(m, spec, rows, hi);
  if (m.special === 'weekly') return parseWeekly(m, spec, rows, hi);
  const { idx, missing } = mapColumns(rows[hi], spec);
  const reqMissing = missing.filter(k => m.fields.find(f => f.name === k && f.req));
  const errs = {}; const out = []; let read = 0;
  const hdr = rows[hi];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || []; const rawVals = {}; let any = false;
    for (const [field, c] of Object.entries(idx)) {
      if (c < 0) continue; const v = r[c];
      if (typeof v === 'string' && ERR.test(v.trim())) { const n = String(hdr[c]).trim(); errs[n] = (errs[n] || 0) + 1; continue; }
      if (!isEmpty(v)) { rawVals[field] = v; any = true; }
    }
    if (!any) continue;
    if (spec.skipRe && rawVals.pond != null && new RegExp(spec.skipRe, 'i').test(String(rawVals.pond))) continue;   // example / target / rule rows
    if (spec.keepRe && !new RegExp(spec.keepRe[1], 'i').test(String(rawVals[spec.keepRe[0]] ?? ''))) continue;   // e.g. only the hapa rows of the nets register
    read++;
    // trailing pre-formatted rows hold only formula zeros: require a date or key text to count as a record
    out.push({ rowNo: i + 1, raw: rawVals });
  }
  return { rows: out, errs, read, missing, reqMissing, headerRow: hi + 1, hdr };
}
// Weekly report data: the sheet is turned on its side (one column per week, one row per measure). Each week column becomes one record; a measure is found by its label in the first columns.
function parseWeekly(m, spec, rows, hi) {
  if (spec.layout === 'perf') {   // KPI Pull 'Performance report summary': one column per week (Period start / Period end date rows), measures found by their 'Data pull helper' label
    const hr = rows[hi] || [], st = rows[hi - 1] || [], lab = rows[hi + 1] || [], c0 = hr.findIndex(v => norm(v) === 'period end date'), cols = [];
    const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    for (let j = c0 + 1; j < hr.length; j++) { const e = toIsoDate(hr[j]), b = toIsoDate(st[j]); if (e && b && Math.round((Date.parse(e) - Date.parse(b)) / 864e5) === 6) cols.push(j); }
    const rowOf = {}; for (const [field, label] of Object.entries(spec.rows || {})) { const w = norm(label); for (let i = hi + 1; i < Math.min(rows.length, hi + 120); i++) if ((rows[i] || []).slice(0, c0).some(v => norm(v) === w)) { rowOf[field] = i; break; } }
    const out = [], missing = Object.keys(spec.rows || {}).filter(k => !(k in rowOf));
    for (const j of cols) {
      const raw = { week_end: toIsoDate(hr[j]), comments: 'KPI Pull: Performance report summary' }; let any = false;
      for (const [field, i] of Object.entries(rowOf)) { const v = num((rows[i] || [])[j]); if (v == null) continue; raw[field] = /^stock/.test(field) ? Math.round(v) : v; any = true; }
      if (any) out.push({ rowNo: j + 1, raw });
    }
    return { rows: out, errs: {}, read: out.length, missing, reqMissing: c0 < 0 ? ['week_end'] : [], headerRow: hi + 1, hdr: hr };
  }
  if (spec.layout === 'summary') {   // Hatchery masterfile 'VF Hatchery Output Summary': label | actual | target for the week starting on the Monday in 'Week of:'
    const num = v => { if (v == null || v === '' || (typeof v === 'string' && ERR.test(v.trim()))) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
    const r0 = rows[hi] || [], wi = r0.findIndex(v => v != null && String(v).trim() !== ''), d0 = toIsoDate(r0[wi + 1]);
    if (!d0) return { rows: [], errs: {}, read: 0, missing: [], reqMissing: ['week_end'], headerRow: hi + 1, hdr: r0 };
    const we = new Date(Date.parse(d0 + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10), raw = { week_end: we, comments: 'Hatchery Masterfile: VF Hatchery Output Summary' };
    for (let i = hi + 1; i < Math.min(rows.length, hi + 40); i++) { const r = rows[i] || [], k = (spec.labels || {})[String(r[wi] ?? '').replace(/\s+/g, ' ').trim().toLowerCase()]; if (!k) continue; const a = num(r[wi + 1]), t = num(r[wi + 2]); const pc = /^stock/.test(k[0]); if (a != null) raw[k[0]] = pc ? Math.round(a) : a; if (t != null) raw[k[1]] = pc ? Math.round(t) : t; }
    return { rows: [{ rowNo: hi + 1, raw }], errs: {}, read: 1, missing: [], reqMissing: [], headerRow: hi + 1, hdr: r0 };
  }
  const hr = rows[hi] || [], c0 = hr.findIndex(v => norm(v) === 'week end date'), dayOk = v => v instanceof Date || (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v.trim())) || (typeof v === 'number' && v > 30000 && v < 80000);
  const reqMissing = c0 < 0 ? ['week_end'] : [], cols = []; if (c0 >= 0) for (let j = c0 + 1; j < hr.length; j++) { if (dayOk(hr[j])) cols.push(j); else if (cols.length) break; }
  const rowOf = {}; for (const [field, label] of Object.entries(spec.rows || {})) { const w = norm(label); for (let i = hi + 1; i < Math.min(rows.length, hi + 80); i++) if ((rows[i] || []).slice(0, c0 + 1).some(v => norm(v) === w)) { rowOf[field] = i; break; } }
  const out = [], missing = Object.keys(spec.rows || {}).filter(k => !(k in rowOf));
  for (const j of cols) {
    const raw = { week_end: hr[j] }; let any = false;
    for (const [field, i] of Object.entries(rowOf)) { const v = rows[i][j]; if (typeof v !== 'number' || !Number.isFinite(v)) continue; if (v === 0 && (spec.zeroEmpty || []).includes(field)) continue; raw[field] = v * (spec.scale?.[field] ?? 1); any = true; }
    if (any) out.push({ rowNo: j + 1, raw });
  }
  return { rows: out, errs: {}, read: out.length, missing, reqMissing, headerRow: hi + 1, hdr: hr };
}
function parseFlip(m, spec, rows, hi) {
  const hdr = Array.from(rows[hi], x => String(x ?? '').replace(/\s+/g, ' ').trim()); const col = p => hdr.findIndex(h => h.toLowerCase().startsWith(p));
  const ci = { pond: col('pond id'), sched: col('scheduled flipping') };
  const stages = [];
  hdr.forEach((h, j) => {
    const mm = /^(.*?)\s*\((\d+)\s*days?\)\s*$/.exec(h);
    if (mm) { let nm = mm[1].replace(/\s+days?$/i, '').trim(); stages.push({ name: nm[0].toUpperCase() + nm.slice(1), exp: +mm[2], j }); }
    else if (h.toLowerCase().startsWith('days late to last')) stages.unshift({ name: spec.const?.kind === 'broodstock' ? 'Last egg collection' : 'Last fish transfer', exp: 0, j });
  });
  const out = []; let read = 0;
  // Days per stage are worked out here from the dates in the sheet (stage date minus the previous stage's date; the first stage is measured from the scheduled flipping date), so the delay never depends on the file's own formulas. The sheet's day value is only used where the dates are missing.
  const dayNo = v => v instanceof Date ? Math.floor(v.getTime() / 864e5) : typeof v === 'number' && v > 20000 && v < 80000 ? Math.floor(v) - 25569 : typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v.trim()) ? Math.floor(Date.parse(v.trim().slice(0, 10) + 'T00:00:00Z') / 864e5) : null;
  stages.sort((x, y) => x.j - y.j); const lastCol = hdr.findIndex(h => /^last (fish transfer|egg collection)/i.test(h)), isDay = h => /\(\d+\s*days?\)\s*$/i.test(h) || /^days late/i.test(h) || /^(month|year|week)$/i.test(h);
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || []; if (isEmpty(r[ci.pond]) || isEmpty(r[ci.sched])) continue; read++;
    const sd = {}, sch = dayNo(r[ci.sched]); let prev = sch;
    stages.forEach((st, k) => {
      const fileV = Number(r[st.j]), useFile = () => { if (!isEmpty(r[st.j]) && Number.isFinite(fileV)) sd[st.name] = fileV; };
      if (k === 0 && /^last /i.test(st.name)) {   // days late to the last fish transfer / egg collection = that date minus the scheduled date
        const d0 = lastCol >= 0 ? dayNo(r[lastCol]) : null; if (d0 != null && sch != null) sd[st.name] = d0 - sch; else useFile();
        const dj = st.j > 0 && !isDay(hdr[st.j - 1]) ? dayNo(r[st.j - 1]) : null; prev = dj ?? d0 ?? prev; return;
      }
      const dn = st.j > 0 && !isDay(hdr[st.j - 1]) ? dayNo(r[st.j - 1]) : null;
      if (dn != null && prev != null) { sd[st.name] = dn - prev; prev = dn; } else useFile();
    });
    out.push({ rowNo: i + 1, raw: { pond: r[ci.pond], scheduled: r[ci.sched], stage_days: sd } });
  }
  return { rows: out, errs: {}, read, missing: [], reqMissing: ci.pond < 0 || ci.sched < 0 ? ['pond', 'scheduled'] : [], headerRow: hi + 1, hdr };
}

// ---- validate + derive
const hooks = {
  workstation_audits(m, rows, issues) {
    const bad = rows.filter(r => r.row.compliant_islands > r.row.total_islands);
    if (bad.length) issues.push(['error', `${bad.length} row(s) with more compliant islands than total islands were rejected.`, bad.length]);
    rows.splice(0, rows.length, ...rows.filter(r => !bad.includes(r)));
    const mm = rows.filter(r => r.fileNon != null && r.fileNon !== r.row.noncompliant_islands);
    if (mm.length) issues.push(['warning', `${mm.length} row(s) where the file's non-compliant count differs from total − compliant; app value used.`, mm.length]);
  },
  stocking_audits(m, rows, issues) { const w = rows.filter(r => Math.abs(r.row.variance ?? 0) > 0.5); if (w.length) issues.push(['warning', `${w.length} row(s) with variance beyond ±50% – check weights.`, w.length]); },
  day3_recounts(m, rows, issues) { const w = rows.filter(r => (r.row.survival ?? 0) > 1.5); if (w.length) issues.push(['warning', `${w.length} unit(s) with survival above 150% – recount or stocking number likely wrong.`, w.length, w.slice(0, 6).map(r => r.row.unit)]); },
  broodstock_density(m, rows, issues) { const f = rows.filter(r => fillDensity(r.row)); if (f.length) issues.push(['info', `${f.length} row(s) had blank Unit ID / compliance cells; filled so exports have no gaps (sex ratio 3:1 and density target, each ±10%).`, f.length]); },
  hapa_exchanges(m, rows, issues) {
    const p = rows.filter(r => r.row.exchanged == null); p.forEach(r => r.row.exchanged = 0);
    if (p.length) issues.push(['info', `${p.length} scheduled row(s) have no 'number exchanged' yet (counted as 0).`, p.length]);
    const o = rows.filter(r => r.row.exchanged > r.row.to_exchange); if (o.length) issues.push(['warning', `${o.length} row(s) exchanged more hapas than scheduled.`, o.length]);
    const f = rows.filter(r => fillExchange(r.row)); if (f.length) issues.push(['info', `${f.length} row(s) had blank Days delayed / On time / Comments cells; filled from the dates so exports have no gaps.`, f.length]);
  },
  dirty_hapas(m, rows, issues) {
    const neg = rows.filter(r => r.row.hours_on_dyke != null && r.row.hours_on_dyke <= 0);
    if (neg.length) { issues.push(['error', `${neg.length} row(s) where collection is not after the exchange time were rejected.`, neg.length, neg.slice(0, 6).map(r => 'row ' + r.rowNo)]); rows.splice(0, rows.length, ...rows.filter(r => !neg.includes(r))); }
    const over = rows.filter(r => r.row.hours_on_dyke > (r.row.target_hours || 24)); if (over.length) issues.push(['info', `${over.length} row(s) stayed on the dyke longer than the ${rows[0]?.row.target_hours || 24}-hour maximum.`, over.length]);
  },
  parasitology_samples(m, rows, issues) { const o = rows.filter(r => r.row.infected_samples > r.row.samples_collected); if (o.length) issues.push(['warning', `${o.length} row(s) have more positive samples than samples collected.`, o.length]); },
  bottom_rope_audits(m, rows, issues) {
    const seen = new Map(); let d = 0; for (const r of rows) { const k = [r.row.unit_type, r.row.audit_date, r.row.pond_id, r.row.hapa_no].join('|'); if (seen.has(k)) d++; seen.set(k, 1); }
    if (d) issues.push(['warning', `${d} row(s) are the same hapa audited twice on one date (kept, as Excel counts them).`, d]);
  }
};
// Hapa exchange records are exported, so no column is left blank: delay, on-time flag and comment are worked out from the dates when the sheet has none.
export function fillExchange(row, today = todayIso()) {
  const day = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5; let ch = false;
  const end = row.actual_date || (row.scheduled < today ? today : row.scheduled);
  if (row.days_delayed == null && row.scheduled) { row.days_delayed = Math.max(0, Math.round(day(end) - day(row.scheduled))); ch = true; }
  if (row.compliant == null) { row.compliant = row.actual_date ? (row.days_delayed <= 0 ? 'Yes' : 'No') : (row.days_delayed > 0 ? 'No' : 'Yes'); ch = true; }
  if (row.comments == null || row.comments === '') { row.comments = !row.actual_date ? (row.days_delayed > 0 ? `Not exchanged, ${row.days_delayed} day(s) overdue` : 'Not yet due') : row.days_delayed > 0 ? `Delayed ${row.days_delayed} day(s)` : 'Changed as scheduled'; ch = true; }
  return ch;
}
// Broodstock density records are exported, so no column is left blank. Unit ID = pond-hapa; Yes/No compliance is worked out when the sheet has none:
// standard sex ratio 3 females : 1 male and density = (female + male biomass) / 80 m2 against the target range, each within ±10%. Empty hapas (no fish counted) are N/A.
export function fillDensity(row) {
  let ch = false; const set = (k, v) => { if (row[k] == null || row[k] === '') { row[k] = v; ch = true; } };
  if (row.pond != null && row.hapa_no != null) set('unit_id', `${row.pond}-${row.hapa_no}`);
  const f = +row.female_count || 0, m = +row.male_count || 0; set('female_biomass', 0); set('male_biomass', 0);
  const empty = f + m === 0;
  set('sex_ratio_compliant', empty ? 'N/A' : m === 0 ? 'No' : Math.abs(f / m - 3) <= 0.3 ? 'Yes' : 'No');
  const t = +row.target_stocking_density_range || 1.5, d = ((+row.female_biomass || 0) + (+row.male_biomass || 0)) / 80;
  set('stocking_density_compliant', empty ? 'N/A' : Math.abs(d - t) <= 0.1 * t ? 'Yes' : 'No');
  return ch;
}
const PENDING = { day3_recounts: ['recount_date', 'recount_pcs', 'in_fish_no'], egg_separation_ratings: ['abp_rating'], hapa_exchanges: [], dirty_hapas: ['collection_at'] };
// Bottom rope sheets leave a count blank when none was found (e.g. no untied ropes): that means 0, and the table columns are NOT NULL.
const ZERO_FILL = { bottom_rope_audits: ['top_position', 'middle_position', 'bottom_position', 'not_tied', 'missing_hook', 'total_ropes', 'missing_posts', 'wrong_position_ropes'] };
// Pre-formatted spare rows at the bottom of these sheets (no date, pond or hapa, only formula zeros) are skipped quietly, not reported as rejected.
const SPARE_IF_EMPTY = { bottom_rope_audits: ['audit_date', 'pond_id', 'hapa_no'], salt_bath: ['pond', 'hapa_no'], transfer_to_lake: ['pond', 'date_stocked_to_lake'], hapa_exchanges: ['scheduled', 'pond', 'to_exchange'], hapa_wash_dispatch: ['received', 'washed', 'dispatched', 'orders'], dirty_hapas: ['exchange_at', 'hapas'] };

export function validate(m, spec, parsed, { today = todayIso() } = {}) {
  const issues = []; const add = (sev, msg, n, sample) => issues.push({ severity: sev, message: msg, count: n, sample: sample || [] });
  if (parsed.reqMissing.length) {
    add('error', `Required column(s) not found in this sheet: ${parsed.reqMissing.map(k => m.fields.find(f => f.name === k)?.label || k).join(', ')}.`, parsed.reqMissing.length);
    return { valid: [], rejected: parsed.rows.length, issues, read: parsed.read };
  }
  for (const [c, n] of Object.entries(parsed.errs)) add('warning', `Column '${c}' has ${n} Excel error cell(s) (#REF!/#DIV/0!/…). Values ignored and recomputed where possible.`, n);
  const fieldBy = Object.fromEntries(m.fields.map(f => [f.name, f]));
  const valid = [], held = []; const reject = {};
  // A rejected row is also kept in `held` so the analyst can accept it as it is, correct it, or skip it (nothing is silently dropped).
  const rej = (why, sample, pr, row, fields, kind) => { (reject[why] ||= { n: 0, s: [] }).n++; if (reject[why].s.length < 6 && sample) reject[why].s.push(sample); if (pr && row) held.push({ rowNo: pr.rowNo, why, kind, fields, row: { ...row }, fileNon: pr.fileNon }); };
  let pending = 0, spare = 0;
  const flip = m.special === 'flip';
  for (const pr of parsed.rows) {
    const row = {}; if (spec.const) Object.assign(row, spec.const);
    for (const f of m.fields) { if (f.derived || !(f.name in pr.raw)) continue; row[f.name] = f.type === 'stages' ? pr.raw[f.name] : coerce(f, pr.raw[f.name]); }
    if (pr.raw.noncompliant_islands != null && m.key === 'workstation_audits') pr.fileNon = coerce({ type: 'int' }, pr.raw.noncompliant_islands);
    normalizeRow(m, row);
    if (m.key === 'day3_recounts' && (row.pond == null || row.pond === '' || row.hapa == null || row.hapa === '')) {   // pond/hapa cells can be blank while the Unit label (e.g. A3-8) is filled
      const u = /^(.+)-(\d+)$/.exec(String(pr.raw.unit_label ?? '').trim()); if (u) { if (row.pond == null || row.pond === '') row.pond = u[1]; if (row.hapa == null || row.hapa === '') row.hapa = u[2]; }
    }
    if (SPARE_IF_EMPTY[m.key]?.every(k => row[k] == null || row[k] === '')) { spare++; continue; }
    for (const k of ZERO_FILL[m.key] || []) if (row[k] == null) row[k] = 0;
    if ((PENDING[m.key] || []).some(k => row[k] == null) && m.fields.filter(f => f.req && !(PENDING[m.key] || []).includes(f.name)).every(f => row[f.name] != null)) { pending++; continue; }
    const miss = m.fields.filter(f => f.req && !f.derived && (row[f.name] == null || row[f.name] === ''));
    if (miss.length) { rej(`missing ${miss.map(f => f.label).join(', ')}`, 'row ' + pr.rowNo, pr, row, miss.map(f => f.name), miss.some(f => f.name === m.dateField) ? 'date' : 'missing'); continue; }
    if (POND_MAP.size) { const bad = m.fields.find(f => f.pond && row[f.name] != null && !POND_MAP.has(pondKey(row[f.name]))); if (bad) { rej(`${bad.label} not on the pond list`, `row ${pr.rowNo}: ${row[bad.name]}`, pr, row, [bad.name], 'value'); continue; } }
    const df = m.dateField; if (df && m.fields.find(f => f.name === df)?.derived) derive(m, row);   // the period date can itself be worked out from a date-time
    const dv = df ? row[df] : null;
    if (df && row[df] == null) { rej('invalid date', 'row ' + pr.rowNo, pr, row, [df], 'date'); continue; }
    if (dv && dv > today) { rej(`dated after ${today} (check day/month order)`, dv, pr, row, [df], 'value'); continue; }
    if (dv && m.minDate && dv < m.minDate) { rej(`dated before ${m.minDate} (likely a year typo)`, dv, pr, row, [df], 'value'); continue; }
    const oob = m.fields.find(f => (f.min != null || f.max != null) && row[f.name] != null && (row[f.name] < (f.min ?? -Infinity) || row[f.name] > (f.max ?? Infinity)));
    if (oob) { rej(`${oob.label} outside ${oob.min ?? ''}–${oob.max ?? ''}`, 'row ' + pr.rowNo, pr, row, [oob.name], 'value'); continue; }
    for (const f of m.fields) if (f.type === 'int' && !f.derived && !f.virtual && row[f.name] == null && f.name !== m.dateField && !f.req) row[f.name] = null;
    derive(m, row); valid.push({ row, rowNo: pr.rowNo, fileNon: pr.fileNon });
  }
  if (spare) add('info', `${spare} spare empty row(s) at the bottom of the sheet were ignored.`, spare);
  if (pending) add('info', `${pending} row(s) are not complete yet (no recount / rating) and were skipped – not an error.`, pending);
  for (const [why, v] of Object.entries(reject)) add('error', `${v.n} row(s) rejected: ${why}.`, v.n, v.s);
  hooks[m.key]?.(m, valid, { push: a => add(a[0], a[1], a[2], a[3]) });
  const rejected = Object.values(reject).reduce((s, v) => s + v.n, 0);
  return { valid, held, rejected, issues, read: parsed.read, pending };
}

// ---- assign row hashes (occurrence-aware so legitimate identical rows survive, re-imports are skipped)
export async function withHashes(m, valid) {
  const occ = new Map(); const out = [];
  for (const v of valid) {
    const base = JSON.stringify(m.natural ? m.natural.map(k => stored(m, v.row)[k]) : stored(m, v.row)); const n = (occ.get(base) || 0); occ.set(base, n + 1);
    out.push({ ...stored(m, v.row), row_hash: await rowHash(m, v.row, n) });
  }
  return out;
}

// ---- detect which modules a workbook can feed
export async function detectModules(wb, registry) {
  const found = [];
  for (const m of registry.modules) for (const spec of m.imports) {
    const names = spec.sheetRe ? wb.sheetNames.filter(n => new RegExp(spec.sheetRe, 'i').test(n)) : wb.sheetNames.includes(spec.sheet) ? [spec.sheet] : [];
    for (const name of names) {
    const sp = { ...spec, sheet: name };
    const rows = await wb.rows(name, { maxRows: 100 }); if (!rows) continue;
    const hi = findHeaderRow(rows, spec.header, spec.headerFrom || 0); if (hi < 0) continue;
    if (m.special !== 'flip' && m.special !== 'weekly') {
      const { missing } = mapColumns(rows[hi], sp); const need = Object.keys(spec.map).length;
      if (missing.length > Math.max(1, need * 0.4) || missing.some(k => m.fields.find(f => f.name === k && f.req))) continue;
    }
    found.push({ m, spec: sp });
    }
  }
  return found;
}

// Columns that are NOT NULL in the database: a row missing one of these can be corrected but not accepted blank.
const DB_NOT_NULL = { bottom_rope_audits: ['unit_type', 'audit_date', 'pond_id', 'hapa_no'], day3_recounts: ['recount_date'], workstation_audits: ['audit_date', 'ras', 'total_islands', 'compliant_islands'] };
export const canAcceptHeld = (m, h) => h.kind !== 'date' && !h.fields.some(f => (DB_NOT_NULL[m.key] || []).includes(f));
/** Turn a held row into a valid one: `edits` = { field: typed text } (blank keeps the value empty). Returns { row, rowNo, fileNon } ready for withHashes, or { error }. */
export function releaseHeld(m, h, edits = {}) {
  const row = { ...h.row }, fb = Object.fromEntries(m.fields.map(f => [f.name, f]));
  for (const [k, txt] of Object.entries(edits)) { const t = String(txt ?? '').trim(); row[k] = t === '' ? null : coerce(fb[k], t); }
  const df = m.dateField; if (df && (row[df] == null || row[df] === '')) return { error: 'A valid date is needed' };
  const nn = (DB_NOT_NULL[m.key] || []).find(k => row[k] == null || row[k] === ''); if (nn) return { error: `${fb[nn]?.label || nn} is needed` };
  derive(m, row); return { row, rowNo: h.rowNo, fileNon: h.fileNon };
}
