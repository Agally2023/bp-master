// .xlsb (Excel binary, BIFF12) reader. Same interface as openWorkbook in xlsx.js: { sheetNames, rows(name, opts) }.
const BUILTIN_DATE = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57, 58, 59]);
const BUILTIN_TIME = new Set([18, 19, 20, 21]);
const ERR = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A', 43: '#GETTING_DATA' };
function fmtKind(code) {
  const c = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  const hasD = /[dy]/i.test(c), hasT = /[hs]/i.test(c) || /AM\/PM/i.test(c), hasM = /m/i.test(c);
  if (hasD) return 'date'; if (hasT) return 'time'; if (hasM && !/[0#]/.test(c)) return 'date'; return null;
}
// iterate the records of a binary part: yields { id, dv (DataView of the record body), len }
function* records(u8) {
  const dv0 = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let p = 0; const n = u8.length;
  while (p < n) {
    let id = u8[p++]; if (id & 0x80) { id = (id & 0x7f) | ((u8[p++] & 0x7f) << 7); }
    let len = 0, sh = 0; for (let i = 0; i < 4 && p < n; i++) { const b = u8[p++]; len |= (b & 0x7f) << sh; sh += 7; if (!(b & 0x80)) break; }
    yield { id, off: p, len, dv: dv0 }; p += len;
  }
}
const wideStr = (dv, off) => { const n = dv.getUint32(off, true); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(off + 4 + i * 2, true)); return [s, off + 4 + n * 2]; };
function rk(v) {
  const x100 = v & 1, isInt = v & 2; let n;
  if (isInt) n = v >> 2; else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, (v & 0xfffffffc) >>> 0, true); n = b.getFloat64(0, true); }
  return x100 ? n / 100 : n;
}
export async function openXlsb(zip) {
  const bin = async p => { const f = zip.file(p); return f ? new Uint8Array(await f.async('uint8array')) : null; };
  const wbU = await bin('xl/workbook.bin'); if (!wbU) throw new Error('Not a valid .xlsb file');
  const relsXml = await zip.file('xl/_rels/workbook.bin.rels').async('string'), relMap = {};
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) { const id = /\bId="([^"]*)"/.exec(m[0]), t = /\bTarget="([^"]*)"/.exec(m[0]); if (id && t) relMap[id[1]] = t[1]; }
  const sheets = []; let date1904 = false;
  for (const r of records(wbU)) {
    if (r.id === 153) date1904 = (r.dv.getUint32(r.off, true) & 1) === 1;
    else if (r.id === 156) { const [rid, o2] = wideStr(r.dv, r.off + 8), [name] = wideStr(r.dv, o2), t = relMap[rid]; if (t) sheets.push({ name, path: t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '') }); }
  }
  const sst = []; const ssU = await bin('xl/sharedStrings.bin');
  if (ssU) for (const r of records(ssU)) if (r.id === 19) sst.push(wideStr(r.dv, r.off + 1)[0]);
  const custom = {}, xfs = []; const stU = await bin('xl/styles.bin');
  if (stU) { let inXf = false; for (const r of records(stU)) {
    if (r.id === 44) { const id = r.dv.getUint16(r.off, true); custom[id] = wideStr(r.dv, r.off + 2)[0]; }
    else if (r.id === 617) inXf = true; else if (r.id === 618) inXf = false;
    else if (r.id === 47 && inXf) { const id = r.dv.getUint16(r.off + 2, true); xfs.push(BUILTIN_DATE.has(id) ? 'date' : BUILTIN_TIME.has(id) ? 'time' : custom[id] ? fmtKind(custom[id]) : null); }
  } }
  const serial = (v, kind) => {
    if (kind === 'time' || (kind === 'date' && v < 1 && v >= 0)) { const secs = Math.round((v % 1) * 86400), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(secs / 3600) % 24)}:${p(Math.floor(secs / 60) % 60)}:${p(secs % 60)}`; }
    return new Date(Math.round((v - (date1904 ? 24107 : 25569)) * 86400000));
  };
  return {
    sheetNames: sheets.map(s => s.name),
    async rows(name, { maxBlank = 60, maxRows = 200000 } = {}) {
      const sh = sheets.find(s => s.name === name); if (!sh) return null;
      const u = await bin(sh.path); if (!u) return null;
      const out = []; let row = null, rn = 0, last = 0, blank = 0, stop = false;
      const isEmpty = r => r.every(x => x == null || (typeof x === 'string' && (x.trim() === '' || /^#(REF!|VALUE!|DIV\/0!|N\/A|NAME\?|NUM!|NULL!)$/.test(x.trim()))));
      const flush = () => { if (!row) return; if (rn - last - 1 >= maxBlank && out.length > 0) { stop = true; return; } while (out.length < rn) out.push([]); out.push(row); last = rn + 1; blank = isEmpty(row) ? blank + 1 : 0; if (blank >= maxBlank || out.length >= maxRows) stop = true; };
      for (const r of records(u)) {
        const dv = r.dv, o = r.off;
        if (r.id === 0) { flush(); if (stop) { row = null; break; } rn = dv.getUint32(o, true); row = []; continue; }
        if (!row || r.id < 1 || r.id > 11) continue;
        const col = dv.getUint32(o, true), style = dv.getUint32(o + 4, true) & 0xffffff; let val = null; const kind = xfs[style], vo = o + 8;
        switch (r.id) {
          case 2: { const n = rk(dv.getUint32(vo, true)); val = kind ? serial(n, kind) : n; break; }
          case 3: case 11: val = ERR[dv.getUint8(vo)] || '#ERR'; break;
          case 4: case 10: val = dv.getUint8(vo) === 1; break;
          case 5: case 9: { const n = dv.getFloat64(vo, true); val = kind ? serial(n, kind) : n; break; }
          case 6: case 8: val = wideStr(dv, vo)[0]; break;
          case 7: val = sst[dv.getUint32(vo, true)]; break;
          default: break;
        }
        if (val !== null && val !== undefined && val !== '') row[col] = val;
      }
      if (!stop) flush();
      return out;
    }
  };
}
