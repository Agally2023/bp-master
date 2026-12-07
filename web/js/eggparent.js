// Excel export of the egg separation records laid out exactly like the parent workbook ("VF Egg Collection Monitoring Data.xlsx"):
//   "Egg Volumetric Data"    Date, Month, Week, Pond ID, Incubator No., Eggs Received, Total Egg Height (cm), Stage 1 & 2 Height (cm), Stage 3 & 4 Height (cm),
//                            Mixed Stages Height (cm), % Stage 1 & 2, % Stage 3 & 4, % Overall Score, Star Rating  (month, week, %, overall and star are live formulas)
//   "Egg Separation Ratings" Egg Collection Date, Month, Week #, Incubation Rating (1-5), Aqua Best Practice Rating (1-5), Variance (%), Comments
// Oldest first, newest at the bottom, blue = entered values, black = formulas, title block and key as in the parent.
<<<<<<< HEAD
import { derive } from './engine.js?v=202612071905';
=======
import { derive } from './engine.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => String.fromCharCode(65 + i);
const ser = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5 + 25569;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function isoWeek(iso) { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); const n = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - n); return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); }
const starOf = o => { const r = Math.round(o * 1e10) / 1e10; return r > .949 ? 5 : r > .9 ? 4 : r === .9 ? 3 : r > .8 ? 2 : r > .749 ? 1 : 0; };

// ---- styles: [font, fill, numFmt, align, wrap] indexes into the lists below
const FONTS = ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>',
  '<font><b/><sz val="22"/><color rgb="FF002060"/><name val="Calibri"/></font>',            // 1 title
  '<font><sz val="12"/><color rgb="FF262626"/><name val="Calibri"/></font>',               // 2 grey text
  '<font><b/><sz val="12"/><color rgb="FF000000"/><name val="Calibri"/></font>',           // 3 bold black
  '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',           // 4 header
  '<font><sz val="12"/><color rgb="FF0000FF"/><name val="Calibri"/></font>',               // 5 entered (blue)
  '<font><sz val="12"/><color rgb="FF000000"/><name val="Calibri"/></font>'];              // 6 formula (black)
const FILLS = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FF002060"/><bgColor indexed="64"/></patternFill></fill>',   // 2 navy
  '<fill><patternFill patternType="solid"><fgColor rgb="FFD6E4FF"/><bgColor indexed="64"/></patternFill></fill>'];  // 3 light blue
const NUMFMT = { 164: 'd-mmm-yy', 165: '#,##0.00;\\(#,##0.00\\)', 166: '#,##0.0%;\\(#,##0.0\\)%', 167: '0.0%', 168: '0', 169: '#,##0.00;\\(#,##0.00\\)' };
const XFS = []; const xf = (font, fill, nf, al, wrap) => { const k = [font, fill, nf, al, wrap].join('|'); let i = XFS.findIndex(x => x.k === k); if (i < 0) { XFS.push({ k, font, fill, nf, al, wrap }); i = XFS.length - 1; } return i; };
const stylesXml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${Object.keys(NUMFMT).length}">${Object.entries(NUMFMT).map(([k, v]) => `<numFmt numFmtId="${k}" formatCode="${X(v)}"/>`).join('')}</numFmts>`
  + `<fonts count="${FONTS.length}">${FONTS.join('')}</fonts><fills count="${FILLS.length}">${FILLS.join('')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="${XFS.length}">${XFS.map(x => `<xf numFmtId="${x.nf}" fontId="${x.font}" fillId="${x.fill}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"${x.al ? ` applyAlignment="1"><alignment horizontal="${x.al}" vertical="center"${x.wrap ? ' wrapText="1"' : ''}/></xf>` : '/>'}`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const c = (ref, s, v, o = {}) => {                       // one cell; o.f = formula, o.str = text
  const f = o.f ? `<f>${X(o.f)}</f>` : '';
  if (v == null || v === '') return f ? `<c r="${ref}" s="${s}">${f}</c>` : `<c r="${ref}" s="${s}"/>`;
  if (o.str) return o.f ? `<c r="${ref}" s="${s}" t="str">${f}<v>${X(v)}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
  return `<c r="${ref}" s="${s}">${f}<v>${v}</v></c>`;
};
function sheetXml(rowsXml, widths, lastRow, lastCol, freezeRow, merges, tab, logo) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="FFD6E3FF"/></sheetPr><dimension ref="A2:${col(lastCol)}${lastRow}"/>`
    + `<sheetViews><sheetView showGridLines="0"${tab ? ' tabSelected="1"' : ''} workbookViewId="0"><pane ySplit="${freezeRow - 1}" topLeftCell="A${freezeRow}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15.6" customHeight="1"/>`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rowsXml}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${logo ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}
const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 25569; };
const titleBlock = (title, sub, lastCol) => {
  const t = xf(1, 0, 0, null), g = xf(2, 0, 0, null), dt = xf(2, 0, 164, 'left'), band = xf(3, 3, 0, 'left');
  return `<row r="2" ht="28.5" customHeight="1">${c('A2', t, title, { str: 1 })}</row><row r="3" ht="16.9" customHeight="1">${c('A3', g, 'Victory Farms', { str: 1 })}</row><row r="4" ht="16.9" customHeight="1">${c('A4', dt, today())}</row>`
    + `<row r="6" ht="16.9" customHeight="1">${c('A6', band, sub, { str: 1 })}${Array.from({ length: lastCol }, (_, i) => c(col(i + 1) + '6', band)).join('')}</row>`;
};

export function volumetricSheet(m, rows, logo) {
  const data = rows.map(r0 => derive(m, { ...r0 })).filter(r => r.date).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.pond).localeCompare(String(b.pond), undefined, { numeric: true }));
  const key = xf(4, 2, 0, 'left'), keyC = xf(4, 2, 0, 'center'), keyT = xf(6, 0, 0, 'center'), hdr = xf(4, 2, 0, 'right', true);
  let x = titleBlock('Egg Volumetric Data', 'Egg volumetric data – egg heights in cm, stage splits in %', 13);
  x += `<row r="7" ht="16.9" customHeight="1">${c('A7', key, 'Star Rating Key', { str: 1 })}${['1 star', '2 stars', '3 stars', '4 stars', '5 stars'].map((t, i) => c(col(i + 1) + '7', keyC, t, { str: 1 })).join('')}</row>`
    + `<row r="8" ht="16.9" customHeight="1">${c('A8', key)}${['75-80%', '80.1-89.9%', '=90%', '90.1-94.9%', '≥95%'].map((t, i) => c(col(i + 1) + '8', keyT, t, { str: 1 })).join('')}</row>`;
  const H = ['Date', 'Month', 'Week', 'Pond ID', 'Incubator No.', 'Eggs Received', 'Total Egg Height (cm)', 'Stage 1 & 2 Height (cm)', 'Stage 3 & 4  Height (cm)', 'Mixed Stages Height (cm)', '% Stage 1 & 2', '% Stage 3 & 4', '% Overall Score', 'Star Rating'];
  x += `<row r="10" ht="33.75" customHeight="1">${H.map((h, i) => c(col(i) + '10', hdr, h, { str: 1 })).join('')}</row>`;
  const dEnt = xf(5, 0, 14, 'right'), tEnt = xf(6, 0, 0, 'left'), nEnt = xf(5, 0, 165, 'right'), iEnt = xf(5, 0, 0, 'right'), fT = xf(6, 0, 0, 'left'), fN = xf(6, 0, 0, 'right'), fP = xf(6, 0, 166, 'right'), fO = xf(6, 0, 167, 'right'), fS = xf(6, 0, 0, 'right');
  data.forEach((r, i) => {
    const n = 11 + i, d = String(r.date).slice(0, 10), t = +r.total_h || 0, s12 = +r.stage12_h || 0, s34 = +r.stage34_h || 0;
    const p12 = t ? s12 / t : 0, p34 = t ? s34 / t : 0, ov = Math.max(p12, p34), inc = r.incubator != null && r.incubator !== '' && /^\d+$/.test(String(r.incubator)) ? +r.incubator : r.incubator;
    x += `<row r="${n}" ht="15.6" customHeight="1">` + c('A' + n, dEnt, ser(d)) + c('B' + n, fT, MONTHS[+d.slice(5, 7) - 1], { str: 1, f: `TEXT(A${n},"mmmm")` }) + c('C' + n, fN, isoWeek(d), { f: `_xlfn.ISOWEEKNUM(A${n})` })
      + c('D' + n, tEnt, r.pond, { str: 1 }) + (typeof inc === 'number' ? c('E' + n, iEnt, inc) : c('E' + n, tEnt, inc, { str: 1 })) + c('F' + n, tEnt, r.eggs_received, { str: 1 })
      + c('G' + n, nEnt, r.total_h == null ? null : +r.total_h) + c('H' + n, nEnt, s12) + c('I' + n, nEnt, s34) + c('J' + n, nEnt, r.mixed_h == null ? 0 : +r.mixed_h)
      + c('K' + n, fP, p12, { f: `IFERROR(H${n}/G${n},0)` }) + c('L' + n, fP, p34, { f: `IFERROR(I${n}/G${n},0)` }) + c('M' + n, fO, ov, { f: `MAX(K${n}:L${n})` })
      + c('N' + n, fS, starOf(ov), { f: `_xlfn.IFS(M${n}>0.949,5,M${n}>0.9,4,M${n}=0.9,3,M${n}>0.8,2,M${n}>0.749,1,M${n}<0.75,0)` }) + '</row>';
  });
  return { name: 'Egg Volumetric Data', xml: sheetXml(x, [18, 14.1, 9.9, 14, 10.1, 18, 16.1, 18, 18, 18, 14, 14, 16, 12], 10 + data.length, 13, 11, ['A7:A8'], true, logo), n: data.length, lastCol: 13 };
}
export function ratingsSheet(m, rows, logo) {
  const data = rows.map(r0 => derive(m, { ...r0 })).filter(r => r.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const hdr = xf(4, 2, 0, 'right', true), key = xf(2, 0, 0, null), bold = xf(3, 0, 0, null);
  let x = titleBlock('Egg Separation Ratings', 'Egg stage separation ratings – ratings on a 1–5 scale, variance in %', 6);
  x += `<row r="7" ht="16.9" customHeight="1">${c('A7', key, 'Score Key: ≥95%  = 5;          ≥ 90<95% = 4.5        ≥ 85<90% = 4;          ≥80<85%= 3.5;         ≥ 75<80% = 3;        ≥ 70<75%=2.5;         ≥ 65<70% = 2;          ≥60<65%=1.5       ≥ 55<60% = 1', { str: 1 })}</row>`
    + `<row r="8" ht="16.9" customHeight="1">${c('A8', bold, 'Egg Stage Separation Rating', { str: 1 })}</row>`;
  const H = ['Egg Collection Date', 'Month', 'Week #', 'Incubation Rating (1-5)', ' Aqua Best Practice Rating (1-5)', 'Variance (%)', 'Comments'];
  x += `<row r="9" ht="50.85" customHeight="1">${H.map((h, i) => c(col(i) + '9', hdr, h, { str: 1 })).join('')}</row>`;
  const dEnt = xf(5, 0, 14, 'right'), nEnt = xf(5, 0, 169, 'right'), fT = xf(6, 0, 0, 'left'), fN = xf(6, 0, 168, 'right'), fP = xf(6, 0, 166, 'right'), tx = xf(6, 0, 0, 'left'), fD = xf(6, 0, 169, 'right');
  data.forEach((r, i) => {
    const n = 10 + i, d = String(r.date).slice(0, 10), inc = r.incubation_rating == null ? null : +r.incubation_rating, abp = r.abp_rating == null ? null : +r.abp_rating;
    const vr = inc == null && abp == null ? null : ((inc || 0) - (abp || 0)) / (inc == null ? abp : abp == null ? inc : (inc + abp) / 2);
    x += `<row r="${n}" ht="15.6" customHeight="1">` + c('A' + n, dEnt, ser(d)) + c('B' + n, fT, MONTHS[+d.slice(5, 7) - 1].slice(0, 3), { str: 1, f: `TEXT(A${n},"mmm")` }) + c('C' + n, fN, isoWeek(d), { f: `_xlfn.ISOWEEKNUM(A${n})` })
      + c('D' + n, nEnt, inc) + c('E' + n, nEnt, abp) + c('F' + n, fP, vr, { f: `IFERROR((D${n}-E${n})/AVERAGE(D${n},E${n}),"")` }) + c('G' + n, tx, r.comments, { str: 1 }) + '</row>';
  });
  return { name: 'Egg Separation Ratings', xml: sheetXml(x, [18, 14, 10, 14.5, 16, 13, 45], 9 + data.length, 6, 10, [], false, logo), n: data.length, lastCol: 6 };
}
export async function buildEggParentXlsx(JSZip, volM, volRows, ratM, ratRows, logo) {
  XFS.length = 0; xf(0, 0, 0, null);
  const sheets = [volumetricSheet(volM, volRows, logo), ratingsSheet(ratM, ratRows, logo)], zip = new JSZip();
  sheets.forEach((s, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, s.xml);
    if (!logo) return;       // fish logo to the right of the table, square, same size as the other Victory Farms exports
    zip.file(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`);
    zip.file(`xl/drawings/drawing${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>${s.lastCol + 1}</xdr:col><xdr:colOff>277936</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>88668</xdr:rowOff></xdr:from><xdr:ext cx="749990" cy="749990"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Victory Farms logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="749990" cy="749990"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>`);
  });
  if (logo) zip.file('xl/media/logo.png', logo);
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${logo ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ''}`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${X(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', stylesXml());
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
