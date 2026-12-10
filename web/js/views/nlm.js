// NotebookLM hand-off: a source pack of an approved report (text + slide pictures), and a place to upload the Audio or Video Overview NotebookLM makes from it.
import { h, clear, toast, weekRange, fmtDate, download } from '../util.js?v=202612100837';
import { db } from '../db.js?v=202612100837';
import { rasterize } from '../rasterize.js?v=202612100837';

const NLM_URL = 'https://notebooklm.google.com/';
const mb = n => (n / 1048576).toFixed(1) + ' MB';

// the text of a slide: written comments, then every table as a Markdown table, then any other words on it
function slideText(s) {
  const root = s.node.cloneNode(true), tables = [...root.querySelectorAll('table')].map(t => {
    const rows = [...t.querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent.replace(/\s+/g, ' ').trim().replace(/\|/g, '/')));
    if (!rows.length) return ''; const w = Math.max(...rows.map(r => r.length)), pad = r => { while (r.length < w) r.push(''); return '| ' + r.join(' | ') + ' |'; };
    return [pad(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(pad)].join('\n');
  }).filter(Boolean);
  root.querySelectorAll('table,svg,script,style,.sbox,img,.slogo,.sfoot,.sno').forEach(e => e.remove());
  const other = [...new Set(root.innerText?.split('\n') ?? root.textContent.split('\n'))].map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !x.includes(s.title) && x.length > 2 && !/untick|tick to|added from|drag |click /i.test(x));
  return { tables, other };
}
export function markdownPack(deck, rep) {
  const y = rep.iso_year, w = rep.iso_week, r = weekRange(y, w);
  const L = [`# Victory Farms hatchery: Aqua Best Practice weekly report, Week ${w}, ${y}`, '', `Period: ${fmtDate(r.monIso)} to ${fmtDate(r.sunIso)}. Source: BP Master (approved report, ${deck.slides.length} slides). Figures are the audit results of the week against the targets.`, '',
    '## How to present this', 'Present it as a short briefing to farm and hatchery managers: start with the headline of the week, go topic by topic, say whether each result is above or below target and by how much, name the main reasons given in the comments, and end with the actions that follow. Use the numbers exactly as written.', ''];
  deck.slides.forEach((s, i) => {
    const t = slideText(s); L.push(`## Slide ${i + 1}: ${s.title}`, '');
    if (s.lines.length) L.push('Comments of the auditors:', ...s.lines.map(x => '- ' + x), ''); else if (!s.photos) L.push('No written comment on this slide.', '');
    if (s.photos) L.push('This slide shows photos from the week (see the slide pictures).', '');
    t.tables.forEach(x => L.push(x, '')); if (t.other.length) L.push('Also on the slide: ' + t.other.join('; '), '');
  });
  return L.join('\n');
}

// a PDF of the slide pictures (one JPEG per page), written by hand so no library is needed
export function pdfOf(jpegs) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0; const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, fn) => { offs[id] = len; push(`${id} 0 obj\n`); fn(); push('endobj\n'); }, n = jpegs.length;
  push('%PDF-1.4\n'); obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>\n')); obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>\n`));
  jpegs.forEach((j, i) => {
    const p = 3 + i * 3, c = p + 1, im = p + 2, cs = 'q 960 0 0 540 0 0 cm /Im0 Do Q';
    obj(p, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>\n`));
    obj(c, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream\n`));
    obj(im, () => { push(`<< /Type /XObject /Subtype /Image /Width 1280 /Height 720 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`); push(j); push('\nendstream\n'); });
  });
  const xref = len, total = 3 + n * 3; push(`xref\n0 ${total}\n0000000000 65535 f \n`); for (let id = 1; id < total; id++) push(String(offs[id]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}

export async function nlmCard({ reports, canMake, isAdmin, onVideoChange }) {
  if (!reports.length) return h('div', {});
  const sel = h('select', { 'aria-label': 'Approved report' }, reports.map((r, i) => h('option', { value: i }, `Week ${r.iso_week}, ${r.iso_year}`)));
  const msg = h('div', { class: 'muted small' }), list = h('div', {});
  const cur = () => reports[+sel.value];
  const busy = async (btn, label, fn) => { const t = btn.textContent; btn.disabled = true; try { await fn(m => { btn.textContent = m; }); } catch (e) { console.error(e); toast(`${label} failed: ${e.message}`, true); } btn.textContent = t; btn.disabled = false; };
  const deckOf = async () => { const { deckFor } = await import('./reports.js?v=202612100837'); const rep = cur(), d = await deckFor(rep.iso_year, rep.iso_week); if (!d?.slides?.length) throw new Error('this report has no slides'); return { deck: d, rep }; };
  const bMd = h('button', { class: 'btn', onclick: () => busy(bMd, 'The source pack', async () => { const { deck, rep } = await deckOf(); download(`VF_BP_Week_${rep.iso_week}_${rep.iso_year}_NotebookLM_source.md`, new Blob([markdownPack(deck, rep)], { type: 'text/markdown' })); }) }, '⬇ Source text (.md)');
  const bPdf = h('button', { class: 'btn', onclick: () => busy(bPdf, 'The slide PDF', async set => { const { deck, rep } = await deckOf(); const jp = []; for (let i = 0; i < deck.slides.length; i++) { set(`Slide ${i + 1} of ${deck.slides.length}…`); jp.push(new Uint8Array(await (await rasterize(deck.slides[i].node, 'full')).arrayBuffer())); } download(`VF_BP_Week_${rep.iso_week}_${rep.iso_year}_slides.pdf`, pdfOf(jp)); }) }, '⬇ Slides (.pdf)');
  const file = h('input', { type: 'file', accept: 'audio/*,video/mp4,.m4a,.mp3,.wav,.mp4', hidden: true, onchange: async () => {
    const f = file.files[0]; file.value = ''; if (!f) return; const rep = cur(), isVid = /^video\//.test(f.type) || /\.mp4$/i.test(f.name);
    if (f.size > 50 * 1048576) return toast(`That file is ${mb(f.size)}; the limit is 50 MB. Download the audio in a smaller form from NotebookLM (or shorten the overview).`, true);
    up.disabled = true; msg.textContent = `Uploading ${f.name} (${mb(f.size)})…`;
    try { if (isVid) { await db.videoPut(`nlm-week-${rep.iso_year}-${rep.iso_week}.mp4`, f); await onVideoChange?.(); } else { const ext = (f.name.split('.').pop() || 'm4a').toLowerCase(); await db.audioPut(rep.iso_year, rep.iso_week, 'notebooklm', f.type ? f : new Blob([f], { type: ext === 'wav' ? 'audio/wav' : ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4' }), ext); } toast('NotebookLM overview saved with the report.'); msg.textContent = ''; await show(); }
    catch (e) { console.error(e); toast('Upload failed: ' + e.message, true); msg.textContent = ''; }
    up.disabled = false;
  } });
  const up = h('button', { class: 'btn', disabled: !canMake, title: canMake ? '' : 'Your role cannot upload', onclick: () => file.click() }, '⬆ Upload NotebookLM overview');
  async function show() {
    clear(list); const rep = cur(); let items = [];
    try { items = (await db.audioList(rep.iso_year, rep.iso_week)).filter(o => o.key === 'notebooklm'); } catch { }
    if (!items.length) { list.append(h('div', { class: 'muted small' }, 'No NotebookLM audio for this week yet. (A NotebookLM video overview shows in the Made videos list above.)')); return; }
    for (const o of items) {
      const box = h('div', {}), play = h('button', { class: 'btn sec', onclick: async () => { if (box.firstChild) return clear(box); play.disabled = true; try { clear(box); box.append(h('audio', { src: URL.createObjectURL(await db.audioBlob(o.path)), controls: true, autoplay: true, style: 'width:100%;margin-top:8px' })); } catch (e) { toast(e.message, true); } play.disabled = false; } }, '▶ Play');
      const dl = h('button', { class: 'btn', onclick: async () => { try { download(`VF_BP_Week_${rep.iso_week}_${rep.iso_year}_NotebookLM_audio.${o.name.split('.').pop()}`, await db.audioBlob(o.path)); } catch (e) { toast(e.message, true); } } }, '⬇ Download');
      const del = isAdmin ? h('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Delete this NotebookLM audio?')) return; try { await db.audioDelete(o.path); show(); } catch (e) { toast(e.message, true); } } }, 'Delete') : null;
      list.append(h('div', { class: 'card vitem' }, h('div', { class: 'row' }, h('b', {}, `NotebookLM audio overview, Week ${rep.iso_week}`), h('span', { class: 'sp' }), play, dl, del), box));
    }
  }
  sel.onchange = show; await show();
  return h('div', { class: 'card', style: 'margin-top:16px' }, h('h3', { style: 'margin:0 0 6px' }, 'NotebookLM'),
    h('p', { class: 'muted' }, 'Let Google NotebookLM turn an approved report into a produced presentation: a two-host Audio Overview or a Video Overview. BP Master prepares the sources, you create the overview in NotebookLM, then upload it here so it stays with the report.'),
    h('ol', { class: 'muted', style: 'margin:6px 0 10px 18px;line-height:1.6' },
      h('li', {}, 'Choose the approved report and download the two source files below.'),
      h('li', {}, 'Open NotebookLM, create a notebook and add both files as sources.'),
      h('li', {}, 'In Studio choose Audio Overview or Video Overview. Under Customize, type: “Present this as a briefing for farm and hatchery managers: headline first, then each topic, compare with targets, end with actions.”'),
      h('li', {}, 'Download the result and upload it here.')),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, sel, bMd, bPdf, h('a', { class: 'btn sec', href: NLM_URL, target: '_blank', rel: 'noopener noreferrer' }, '↗ Open NotebookLM'), up, file), msg, list);
}
