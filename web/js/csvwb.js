// "Volumetric separation" CSV export (Date, RAS System, Pond, Incubator, Stage 1-2 (cm), Stage 3-4 (cm), Mixed (cm), Total (cm), Technician).
// It is turned into the two sheets the Masterfile already has, so the normal importer, module detection, validation and row hashes apply:
//   "Egg Volumetric Data"    one row per jar: total height, mixed, % stage 1-2, % overall (dominant stage share) and the star rating
//   "Egg Separation Ratings" one row per day: the ABP rating = the day's average star rating (incubation rating and comments stay blank)
// Re-importing a file, or the same jars from the Masterfile, adds nothing twice (rows are skipped by their fingerprint).
export const VOL_HEAD = ['date', 'ras system', 'pond', 'incubator', 'stage 1-2 (cm)', 'stage 3-4 (cm)', 'mixed (cm)', 'total (cm)'];
export function parseCsv(text) {
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); if (row.some(x => x !== '')) out.push(row); row = []; cur = ''; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x !== '')) out.push(row); return out;
}
// The Masterfile's IFS (Star Rating Key): above 94.9% = 5, above 90% = 4, exactly 90% = 3, above 80% = 2, above 74.9% = 1, else 0 (rounded so 0.8999999 counts as 90%)
export const star = o => { const r = Math.round(o * 1e10) / 1e10; return r > .949 ? 5 : r > .9 ? 4 : r === .9 ? 3 : r > .8 ? 2 : r > .749 ? 1 : 0; };
export function volumetricSheets(text) {
  const t = parseCsv(text.replace(/^﻿/, '')); if (!t.length) return null;
  const hd = t[0].map(x => String(x).trim().toLowerCase());
  if (!VOL_HEAD.every(k => hd.includes(k))) return null;
  const ix = Object.fromEntries(VOL_HEAD.map(k => [k, hd.indexOf(k)])), num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const jars = [['Date', 'Pond ID', 'Incubator', 'Total Egg Height', 'Mixed Stages', '% Stage 1', '% Overall', 'Star Rating']], day = {};
  for (const r of t.slice(1)) {
    const d = String(r[ix.date] || '').trim(); if (!/^\d{4}-\d{2}-\d{2}/.test(d)) continue;
    const a = num(r[ix['stage 1-2 (cm)']]), b = num(r[ix['stage 3-4 (cm)']]), c = num(r[ix['mixed (cm)']]), tot = num(r[ix['total (cm)']]) || a + b + c;
    const p12 = tot ? a / tot : 0, ov = tot ? Math.max(a, b) / tot : 0, s = star(ov);
    jars.push([d.slice(0, 10), String(r[ix.pond] || '').trim(), String(r[ix.incubator] || '').trim(), tot, c, p12, ov, s]);
    (day[d.slice(0, 10)] ||= []).push(s);
  }
  const rat = [['Egg Collection Date', 'Incubation Rating', 'Aqua Best Practice', 'Comments']];
  for (const d of Object.keys(day).sort()) rat.push([d, null, Math.round(day[d].reduce((x, y) => x + y, 0) / day[d].length * 100) / 100, null]);
  return { 'Egg Volumetric Data': jars, 'Egg Separation Ratings': rat };
}
// Same interface as the workbook readers: { sheetNames, rows(name, opts) }. Returns null when the file is not this export.
export function openVolumetricCsv(buf) {
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return null; }
  const sheets = volumetricSheets(text); if (!sheets) return null;
  return { sheetNames: Object.keys(sheets), async rows(name, { maxRows = 200000 } = {}) { return sheets[name]?.slice(0, maxRows) || null; } };
}
