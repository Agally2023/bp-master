// .xls (Excel 97-2003, BIFF8 in an OLE2 container) reader. Same interface as openWorkbook in xlsx.js: { sheetNames, rows(name, opts) }.
const BUILTIN_DATE = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57, 58, 59]), BUILTIN_TIME = new Set([18, 19, 20, 21]);
const ERR = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A' };
function fmtKind(code) {
  const c = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  const hasD = /[dy]/i.test(c), hasT = /[hs]/i.test(c) || /AM\/PM/i.test(c), hasM = /m/i.test(c);
  if (hasD) return 'date'; if (hasT) return 'time'; if (hasM && !/[0#]/.test(c)) return 'date'; return null;
}
// ---- OLE2 compound file: returns the bytes of the Workbook stream
function workbookStream(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0xE011CFD0) throw new Error('Not a valid .xls file');
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true), nFat = dv.getUint32(44, true), dirStart = dv.getUint32(48, true), miniCut = dv.getUint32(56, true), miniStart = dv.getUint32(60, true), difStart = dv.getUint32(68, true), nDif = dv.getUint32(72, true);
  const sec = i => 512 + i * ss, fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(dv.getInt32(76 + i * 4, true));
  let d = difStart; for (let k = 0; k < nDif && d >= 0; k++) { for (let i = 0; i < ss / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(dv.getInt32(sec(d) + i * 4, true)); d = dv.getInt32(sec(d) + ss - 4, true); }
  const fat = []; for (const s of fatSecs) for (let i = 0; i < ss / 4; i++) fat.push(dv.getInt32(sec(s) + i * 4, true));
  const chain = (start, f) => { const out = []; let s = start, g = 0; while (s >= 0 && s < f.length && g++ < 5e6) { out.push(s); s = f[s]; } return out; };
  const read = (start, size) => { const out = new Uint8Array(size); let p = 0; for (const s of chain(start, fat)) { const n = Math.min(ss, size - p); if (n <= 0) break; out.set(u8.subarray(sec(s), sec(s) + n), p); p += n; } return out; };
  const dirBytes = read(dirStart, chain(dirStart, fat).length * ss), ddv = new DataView(dirBytes.buffer);
  let root = null, wb = null;
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const nl = ddv.getUint16(o + 64, true); if (!nl) continue; let nm = ''; for (let i = 0; i < nl / 2 - 1; i++) nm += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    const e = { nm, type: dirBytes[o + 66], start: ddv.getInt32(o + 116, true), size: ddv.getUint32(o + 120, true) };
    if (e.type === 5) root = e; else if (e.type === 2 && (nm === 'Workbook' || (nm === 'Book' && !wb))) wb = e;
  }
  if (!wb) throw new Error('This .xls file has no workbook data (it may be password protected)');
  if (wb.size >= miniCut) return read(wb.start, wb.size);
  const mini = read(root.start, root.size), miniFat = []; const mfBytes = read(miniStart, chain(miniStart, fat).length * ss), mdv = new DataView(mfBytes.buffer);
  for (let i = 0; i < mfBytes.length / 4; i++) miniFat.push(mdv.getInt32(i * 4, true));
  const out = new Uint8Array(wb.size); let p = 0; for (const s of chain(wb.start, miniFat)) { const n = Math.min(mss, wb.size - p); if (n <= 0) break; out.set(mini.subarray(s * mss, s * mss + n), p); p += n; }
  return out;
}
export async function openXls(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), w = workbookStream(u8), dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
  // all records, with the CONTINUE records of one logical record kept as separate chunks
  const recs = []; for (let p = 0; p + 4 <= w.length;) { const id = dv.getUint16(p, true), len = dv.getUint16(p + 2, true); recs.push({ id, off: p + 4, len }); p += 4 + len; }
  const ustr = (o, cch, flagsAt) => { const fl = w[flagsAt]; const hi = fl & 1; let s = ''; for (let i = 0; i < cch; i++) s += hi ? String.fromCharCode(dv.getUint16(o + i * 2, true)) : String.fromCharCode(w[o + i]); return s; };
  const shortStr = o => { const cch = w[o], fl = w[o + 1], hi = fl & 1; let s = ''; for (let i = 0; i < cch; i++) s += hi ? String.fromCharCode(dv.getUint16(o + 2 + i * 2, true)) : String.fromCharCode(w[o + 2 + i]); return s; };
  const sheets = [], sst = [], custom = {}, xfs = []; let date1904 = false;
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.id === 0x85) { const pos = dv.getUint32(r.off, true); sheets.push({ name: shortStr(r.off + 6), pos }); }
    else if (r.id === 0x22) date1904 = dv.getUint16(r.off, true) === 1;
    else if (r.id === 0x41E) { const id = dv.getUint16(r.off, true), cch = dv.getUint16(r.off + 2, true), fl = w[r.off + 4], hi = fl & 1; let s = ''; for (let k = 0; k < cch; k++) s += hi ? String.fromCharCode(dv.getUint16(r.off + 5 + k * 2, true)) : String.fromCharCode(w[r.off + 5 + k]); custom[id] = s; }
    else if (r.id === 0xE0) { const id = dv.getUint16(r.off + 2, true); xfs.push(BUILTIN_DATE.has(id) ? 'date' : BUILTIN_TIME.has(id) ? 'time' : custom[id] ? fmtKind(custom[id]) : null); }
    else if (r.id === 0xFC) {   // shared string table: strings can run across CONTINUE records, which restart with a flags byte
      const chunks = [r]; while (recs[i + 1] && recs[i + 1].id === 0x3C) chunks.push(recs[++i]);
      let ci = 0, pos = chunks[0].off + 8, end = chunks[0].off + chunks[0].len; const total = dv.getUint32(chunks[0].off + 4, true);
      const need = n => { if (pos + n > end && ci + 1 < chunks.length) { /* caller handles */ } };
      const nextChunk = () => { ci++; pos = chunks[ci].off; end = pos + chunks[ci].len; };
      for (let n = 0; n < total && (pos < end || ci + 1 < chunks.length); n++) {
        if (pos >= end) nextChunk();
        const cch = dv.getUint16(pos, true), fl = w[pos + 2]; pos += 3; let runs = 0, ext = 0;
        if (fl & 8) { runs = dv.getUint16(pos, true); pos += 2; } if (fl & 4) { ext = dv.getUint32(pos, true); pos += 4; }
        let hi = fl & 1, s = '', left = cch;
        while (left > 0) {
          if (pos >= end) { nextChunk(); hi = w[pos] & 1; pos++; }
          const avail = Math.floor((end - pos) / (hi ? 2 : 1)), take = Math.min(left, avail);
          for (let k = 0; k < take; k++) s += hi ? String.fromCharCode(dv.getUint16(pos + k * 2, true)) : String.fromCharCode(w[pos + k]);
          pos += take * (hi ? 2 : 1); left -= take; if (left > 0 && pos >= end && ci + 1 >= chunks.length) break;
        }
        let skip = runs * 4 + ext; while (skip > 0) { if (pos >= end) { if (ci + 1 < chunks.length) nextChunk(); else break; } const t = Math.min(skip, end - pos); pos += t; skip -= t; }
        sst.push(s);
      }
    }
    else if (r.id === 0x0A && sheets.length) break;   // end of the workbook globals
  }
  const serial = (v, kind) => {
    if (kind === 'time' || (kind === 'date' && v < 1 && v >= 0)) { const secs = Math.round((v % 1) * 86400), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(secs / 3600) % 24)}:${p(Math.floor(secs / 60) % 60)}:${p(secs % 60)}`; }
    return new Date(Math.round((v - (date1904 ? 24107 : 25569)) * 86400000));
  };
  const rkv = v => { const x100 = v & 1, isInt = v & 2; let n; if (isInt) n = v >> 2; else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, (v & 0xfffffffc) >>> 0, true); n = b.getFloat64(0, true); } return x100 ? n / 100 : n; };
  const byOff = new Map(recs.map((r, i) => [r.off - 4, i]));
  return {
    sheetNames: sheets.map(s => s.name),
    async rows(name, { maxBlank = 60, maxRows = 200000 } = {}) {
      const sh = sheets.find(s => s.name === name); if (!sh) return null;
      let i = byOff.get(sh.pos); if (i == null) return null;
      const out = []; let depth = 0, lastF = null;
      const put = (rw, c, v) => { if (v === null || v === undefined || v === '') return; while (out.length <= rw) out.push([]); out[rw][c] = v; };
      for (; i < recs.length; i++) {
        const r = recs[i], o = r.off;
        if (r.id === 0x809) { depth++; continue; } if (r.id === 0x0A) { if (--depth <= 0) break; continue; }
        if (depth !== 1) continue;
        const rw = dv.getUint16(o, true), c = dv.getUint16(o + 2, true), kind = xfs[dv.getUint16(o + 4, true)];
        switch (r.id) {
          case 0xFD: put(rw, c, sst[dv.getUint32(o + 6, true)]); break;
          case 0x203: { const n = dv.getFloat64(o + 6, true); put(rw, c, kind ? serial(n, kind) : n); break; }
          case 0x27E: { const n = rkv(dv.getUint32(o + 6, true)); put(rw, c, kind ? serial(n, kind) : n); break; }
          case 0xBD: { const last = dv.getUint16(o + r.len - 2, true); for (let k = c, p = o + 4; k <= last; k++, p += 6) { const kd = xfs[dv.getUint16(p, true)], n = rkv(dv.getUint32(p + 2, true)); put(rw, k, kd ? serial(n, kd) : n); } break; }
          case 0x204: { const cch = dv.getUint16(o + 6, true); put(rw, c, ustr(o + 9, cch, o + 8)); break; }
          case 0x205: { const v = w[o + 6]; put(rw, c, w[o + 7] ? (ERR[v] || '#ERR') : v === 1); break; }
          case 0x06: { if (dv.getUint16(o + 12, true) === 0xFFFF) { const t = w[o + 6]; if (t === 0) lastF = { rw, c }; else if (t === 1) put(rw, c, w[o + 8] === 1); else if (t === 2) put(rw, c, ERR[w[o + 8]] || '#ERR'); } else { const n = dv.getFloat64(o + 6, true); put(rw, c, kind ? serial(n, kind) : n); } break; }
          case 0x207: if (lastF) { const cch = dv.getUint16(o, true); put(lastF.rw, lastF.c, ustr(o + 3, cch, o + 2)); lastF = null; } break;
          default: break;
        }
        if (out.length >= maxRows) break;
      }
      // keep the same "stop after a long gap of empty rows" behaviour as the .xlsx reader
      let blank = 0; for (let k = 0; k < out.length; k++) { const row = out[k] || (out[k] = []); const empty = row.every(x => x == null || (typeof x === 'string' && (x.trim() === '' || /^#(REF!|VALUE!|DIV\/0!|N\/A|NAME\?|NUM!|NULL!)$/.test(x.trim())))); blank = empty ? blank + 1 : 0; if (blank >= maxBlank) { out.length = k - blank + 1; break; } }
      return out;
    }
  };
}
