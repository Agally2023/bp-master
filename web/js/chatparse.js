// WhatsApp chat cleaning: split an exported/pasted chat into messages, remove personal details, route each message to a module and
// pull out its fields with rules. (The AI extraction in views/chat.js is used on top of this, and these rules are the fallback.)
<<<<<<< HEAD
import { pondCanon } from './engine.js?v=202612071905';
=======
import { pondCanon } from './engine.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
const pad = n => String(n).padStart(2, '0');
// "[12/06/2026, 14:32:10] Name: text", "12/06/2026, 14:32 - Name: text", "6/12/26, 2:32 PM - Name: text"
const HEAD = /^[‎‏]?\[?(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?\]?\s*(?:-\s*)?(.*)$/;
export function parseChat(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n'), raw = [];
  for (const ln of lines) {
    const m = HEAD.exec(ln);
    if (m) raw.push({ a: +m[1], b: +m[2], y: +m[3], hh: +m[4], mm: +m[5], ap: m[6], rest: m[7] });
    else if (raw.length && ln.trim()) raw.at(-1).rest += '\n' + ln;
    else if (!raw.length && ln.trim()) raw.push({ a: 0, b: 0, y: 0, hh: 0, mm: 0, rest: ln, none: true });
  }
  const dayFirst = !raw.some(r => !r.none && r.b > 12) || raw.some(r => !r.none && r.a > 12);   // Kenya writes day first; month-first only if a second number proves it
  const out = [];
  for (const r of raw) {
    let sender = '', body = r.rest;
    const c = /^([^:]{1,60}?):\s([\s\S]*)$/.exec(r.rest);
    if (c && !r.none) { sender = c[1].trim(); body = c[2]; } else if (!r.none) continue;   // system line ("X joined", "messages are end-to-end encrypted")
    body = body.trim();
    if (!body || /^<?(media omitted|image omitted|video omitted|audio omitted|sticker omitted|document omitted|gif omitted)>?$/i.test(body) || /^(this message was deleted|you deleted this message|null)$/i.test(body)) continue;
    let d = '';
    if (!r.none) { let day = dayFirst ? r.a : r.b, mon = dayFirst ? r.b : r.a, y = r.y < 100 ? 2000 + r.y : r.y; if (mon > 12 || day > 31) continue; d = `${y}-${pad(mon)}-${pad(day)}`; }
    out.push({ id: 'm' + out.length, date: d, sender, text: body });
  }
  return out;
}
// Strip phone numbers and e-mail addresses before any text leaves the browser; names of senders are never sent.
export const anonymise = t => String(t).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/(?<![\d.])\+?\d[\d\s\-()]{8,}\d(?![\d.])/g, m => /^\d{1,2}[\/.-]\d{1,2}/.test(m) ? m : '[phone]');

const KW = {
  day3_recounts: [/re-?count/i, /day ?3|3 ?day/i, /survival/i],
  salt_bath: [/salt ?bath/i, /\bbath\b/i, /salinity/i],
  hapa_wash_dispatch: [/\bwash(ed|ing)?\b/i, /dispatch/i, /hapas? received|received hapas?/i],
  hapa_stocked: [/install/i, /hapas? stocked/i],
  hapa_exchanges: [/exchang/i],
  dirty_hapas: [/dirty hapa/i, /\bdyke\b/i],
  transfer_to_lake: [/\blake\b/i, /\bcage\b/i, /fingerling/i],
  ras_water_volume: [/water (added|used|top)/i, /\b(litres|liters|ltrs)\b/i],
  stocking_audits: [/fry.{0,8}pond/i, /stocking (audit|number)/i],
  broodstock_density: [/broodstock/i, /\bfemales?\b.*\bmales?\b/i, /sex ratio/i],
  egg_disinfection: [/disinfect/i, /chloramine/i],
  parasitology_samples: [/parasit/i, /tricho|mono/i],
  sr_efficiency: [/sex reversal/i, /% ?males|males? %/i, /\bcage\b.*\bfemales?\b/i],
  pond_feeding: [/feeding/i, /\bfeed\b/i],
  fry_culling: [/\bcull/i],
  egg_volumetric_jars: [/\bjars?\b/i, /\bstar\b/i],
  biosecurity_audits: [/biosecurity|hygiene/i],
  fry_transfers: [/transfer.*pond|incubation to pond/i],
  egg_viability: [/viability|unfertili[sz]ed/i],
  workstation_audits: [/workstation|islands?/i],
};
const ALIAS = {
  washed: ['wash(?:ed)?'], dispatched: ['dispatch(?:ed)?', 'sent'], received: ['receiv(?:ed)?'], orders: ['orders?'], exchanged: ['exchang(?:ed)?'], new_stocking: ['new stocking'],
  recount_pcs: ['re-?count(?:ed)?', 'recount pcs', 'pcs'], in_fish_no: ['stocked', 'in fish', 'fish in', 'initial'], in_abw: ['abw in', 'in abw'], recount_abw: ['abw'],
  number_installed: ['install(?:ed)?'], to_install: ['to install'], to_exchange: ['to exchange', 'scheduled'], volume_l: ['litres', 'liters', 'ltrs', 'volume', 'l'],
  female_count: ['females?', 'f'], male_count: ['males?', 'm'], female_biomass: ['female biomass'], male_biomass: ['male biomass'],
  do_before: ['do before'], do_in_bath: ['do in bath', 'do'], bath_salinity: ['salinity', 'salt'], bath_time_min: ['time', 'minutes', 'mins?'],
  avg_weight_g: ['avg weight', 'abw'], pcs_to_lake: ['pcs', 'pieces', 'fingerlings'], sample_size: ['sample'], total_islands: ['total islands', 'islands'], compliant_islands: ['compliant'],
  actual: ['actual'], req: ['required', 'req'], abw: ['abw'], samples_collected: ['samples?'], infected_samples: ['infected', 'positive'], prevalence: ['prevalence'],
};
const norm = v => v == null ? null : v;
const num = s => { const n = Number(String(s).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
export function classify(text) {
  let best = null, bestN = 0;
  for (const [k, res] of Object.entries(KW)) { const n = res.filter(r => r.test(text)).length; if (n > bestN) { best = k; bestN = n; } }
  return best ? { module: best, conf: Math.min(0.85, 0.45 + 0.2 * bestN) } : { module: null, conf: 0 };
}
function findDate(text, ref) {
  const m = /(?<![\w:])(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?(?![\d:])/.exec(text);
  const ry = ref ? +ref.slice(0, 4) : new Date().getFullYear();
  if (m) { const d = +m[1], mo = +m[2]; let y = m[3] ? +m[3] : ry; if (y < 100) y += 2000; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad(mo)}-${pad(d)}`; }
  if (/\byesterday\b/i.test(text) && ref) { const t = new Date(ref + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); }
  return null;
}
function findPond(text) {
  for (const t of text.match(/\b[A-Za-z]{1,2}\s?-?\s?\d{1,2}(?:\s?-\s?\d{1,2})?\b/g) || []) { const c = pondCanon(t.replace(/\s+/g, '')); if (c) return c; }
  return null;
}
// Rules extraction for one message and one module: dates, pond, hapa number/size and "label number" pairs.
export function extract(m, text, msgDate) {
  const f = {}, t = text.replace(/\s+/g, ' ');
  const names = new Set(m.fields.map(x => x.name)), by = Object.fromEntries(m.fields.map(x => [x.name, x]));
  const pond = findPond(t); if (pond) for (const k of ['pond', 'pond_id', 'pond_origin']) if (names.has(k)) { f[k] = pond; break; }
  const hp = /\bhapa\s*(?:no\.?|#|number)?\s*(\d{1,3})\b/i.exec(t); if (hp) for (const k of ['hapa', 'hapa_no']) if (names.has(k)) { f[k] = hp[1]; break; }
  const sz = /\b(\d{2,3})\s*(?:s\b|m2|m²)/i.exec(t); if (sz && names.has('hapa_size')) f.hapa_size = sz[1] + 's';
  const exp = findDate(t, msgDate), df = m.dateField;
  if (df && names.has(df)) f[df] = exp || msgDate || null;
  for (const fl of m.fields) {
    if (f[fl.name] != null || fl.derived || fl.virtual || !['int', 'num'].includes(fl.type)) continue;
    const al = [...(ALIAS[fl.name] || []), fl.label.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, '\\s*')];
    for (const a of al) { const r = new RegExp(`(?:^|[^a-z])(?:${a})\\s*[:=\\-]?\\s*(-?\\d[\\d,]*\\.?\\d*)\\s*%?`, 'i').exec(t); if (r) { let v = num(r[1]); if (v != null && /%/.test(r[0]) && fl.type === 'num' && v > 1) v /= 100; f[fl.name] = v; break; } }
  }
  return f;
}
