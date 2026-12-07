<<<<<<< HEAD
import { h, clear, num, download } from '../util.js?v=202612070438';
import { openWorkbook, zipLib } from '../xlsx.js?v=202612070438';
import { buildXlsx, moduleSheet } from '../xlsxwrite.js?v=202612070438';
import { modByKey } from '../state.js?v=202612070438';
import { toast } from '../util.js?v=202612070438';
import { detectModules, parseSheet, validate, withHashes, canAcceptHeld, releaseHeld } from '../engine.js?v=202612070438';
import { S, invalidate } from '../state.js?v=202612070438';
import { db } from '../db.js?v=202612070438';
import { sha256 } from '../util.js?v=202612070438';
=======
import { h, clear, num, download } from '../util.js?v=202612070438';
import { openWorkbook, zipLib } from '../xlsx.js?v=202612070438';
import { buildXlsx, moduleSheet } from '../xlsxwrite.js?v=202612070438';
import { modByKey } from '../state.js?v=202612070438';
import { toast } from '../util.js?v=202612070438';
import { detectModules, parseSheet, validate, withHashes, canAcceptHeld, releaseHeld } from '../engine.js?v=202612070438';
import { S, invalidate } from '../state.js?v=202612070438';
import { db } from '../db.js?v=202612070438';
import { sha256 } from '../util.js?v=202612070438';
>>>>>>> b12691c (Forecast: chance the trend is upward and chance each forecast week ends above the latest value)

const SEV = { error: 'err', warning: 'warn', info: 'info' };
// Excel import: drop any number of audit workbooks; every recognised sheet becomes a reviewable card.
export function importPanel(onlyKey) {
  const root = h('div', {}); const results = h('div', {}); const status = h('div', { class: 'muted mt' });
  const input = h('input', { type: 'file', accept: '*/*', multiple: true, hidden: true });
  const drop = h('div', { class: 'drop', tabindex: 0, role: 'button', onclick: () => input.click(), onkeydown: e => e.key === 'Enter' && input.click() },
    h('b', {}, 'Drop Excel files here, or click to choose'), h('div', { class: 'muted' }, onlyKey ? 'Sheets for this form are picked out automatically.' : 'All audit files at once: each sheet is recognised and routed to its form automatically.'),
    h('div', { class: 'muted' }, 'Files are read in your browser. Nothing is uploaded until you press “Import”. Re-importing the same data is safe: duplicates are skipped.'));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); handle([...e.dataTransfer.files]); });
  input.onchange = () => handle([...input.files]);
  async function handle(files) {
    files = files.filter(f => /\.(xlsx|xlsm|xlsb|xls|csv)$/i.test(f.name)); if (!files.length) return toast('Choose an Excel workbook (.xlsx, .xlsm, .xlsb, .xls) or the volumetric separation .csv.');
    for (const f of files) {
      status.textContent = `Reading ${f.name}…`;
      try {
        const buf = await f.arrayBuffer(); const sha = await sha256Buf(buf); const wb = await openWorkbook(buf);
        let det = await detectModules(wb, S.reg); if (onlyKey) det = det.filter(d => d.m.key === onlyKey);
        if (!det.length) { results.prepend(h('div', { class: 'imp' }, h('h3', {}, f.name), h('div', { class: 'muted' }, 'No recognised audit sheets' + (onlyKey ? ' for this form.' : '. Check the sheet names/headers match the standard audit files.')))); continue; }
        const cards = [];
        for (const { m, spec } of det) { const c = await card(f.name, sha, wb, m, spec); cards.push(c); results.prepend(c); }
        if (cards.length > 1) {   // one workbook, several sheets: offer a single button so no sheet is missed
          const all = h('button', { class: 'btn' }, `Import all ${cards.length} sheets from ${f.name}`);
          const note = h('span', { class: 'muted' }, 'Each sheet is also listed below with its own button.');
          const finished = b => new Promise(r => { const t = setInterval(() => { if (!/Importing/.test(b.textContent)) { clearInterval(t); r(); } }, 150); });
          all.onclick = async () => {
            all.disabled = true; all.textContent = 'Importing…';
            for (const c of cards) { const b = c.querySelector('button.btn'); if (b && !b.disabled && /^Import \d/.test(b.textContent)) { b.click(); await finished(b); } }
            const left = cards.filter(c => { const b = c.querySelector('button.btn'); return b && /^(Import \d|Retry)/.test(b.textContent); }).length;
            all.textContent = left ? `${left} sheet(s) need attention, see below` : 'All sheets imported ✓'; all.disabled = !!left ? false : true;
          };
          results.prepend(h('div', { class: 'imp row' }, all, note));
        }
      } catch (e) { console.error(e); results.prepend(h('div', { class: 'imp' }, h('h3', {}, f.name), h('div', { class: 'err-msg' }, 'Could not read this file: ' + e.message))); }
    }
    status.textContent = '';
  }
  const toast = m => status.textContent = m;
  root.append(drop, input, status, results); return root;
}
async function sha256Buf(buf) { const d = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }

async function card(fname, sha, wb, m, spec) {
  const rows = await wb.rows(spec.sheet); const parsed = parseSheet(m, spec, rows); const v = validate(m, spec, parsed);
  const body = h('div', {}); const btn = h('button', { class: 'btn', disabled: !v.valid.length }, `Import ${v.valid.length.toLocaleString()} rows`);
  // Rows that failed a check are not dropped: the analyst accepts them as they are, corrects them, or skips them.
  const held = (v.held || []).map(hh => ({ hh, ok: canAcceptHeld(m, hh), mode: hh.kind === 'missing' && canAcceptHeld(m, hh) ? 'accept' : 'skip', edits: {} }));
  const released = () => { const out = [], errs = []; for (const d of held) { if (d.mode === 'skip') continue; const r = releaseHeld(m, d.hh, d.mode === 'edit' ? d.edits : {}); if (r.error) errs.push(`Row ${d.hh.rowNo}: ${r.error}`); else out.push(r); } return { out, errs }; };
  const refresh = () => { const { out } = released(), n = v.valid.length + out.length; btn.disabled = !n; btn.textContent = `Import ${n.toLocaleString()} rows`; };
  const reviewBox = !held.length ? null : (() => {
    const keyCols = m.fields.filter(f => !f.derived && !f.virtual && f.type !== 'stages').slice(0, 5);
    const rowsEl = held.map(d => {
      const sel = h('select', { 'aria-label': `Decision for row ${d.hh.rowNo}` }, h('option', { value: 'skip' }, 'Skip this row'), d.ok ? h('option', { value: 'accept' }, 'Accept as it is') : null, h('option', { value: 'edit' }, 'Correct the value'));
      sel.value = d.mode; const edit = h('span', { class: 'row' }); const draw = () => { edit.replaceChildren(...(d.mode === 'edit' ? [...new Set([...d.hh.fields, ...(d.hh.kind === 'date' ? [] : [])])].map(k => { const f = m.fields.find(x => x.name === k); const inp = h('input', { type: f?.type === 'date' ? 'date' : 'text', value: d.edits[k] ?? d.hh.row[k] ?? '', 'aria-label': f?.label || k, placeholder: f?.label || k }); inp.oninput = () => { d.edits[k] = inp.value; refresh(); }; if (d.edits[k] == null) d.edits[k] = inp.value; return h('label', { class: 'muted' }, (f?.label || k) + ' ', inp); }) : [])); };
      sel.onchange = () => { d.mode = sel.value; draw(); refresh(); }; draw();
      return h('tr', {}, h('td', {}, String(d.hh.rowNo)), h('td', {}, d.hh.why), ...keyCols.map(f => h('td', {}, d.hh.row[f.name] ?? '')), h('td', {}, sel, edit));
    });
    const setAll = mode => { for (const d of held) { d.mode = mode === 'accept' && !d.ok ? 'skip' : mode; } reviewBox.querySelectorAll('select').forEach((el, i) => { el.value = held[i].mode; el.dispatchEvent(new Event('change')); }); };
    const box = h('details', { open: true, class: 'review' }, h('summary', {}, h('b', {}, `${held.length} row${held.length > 1 ? 's' : ''} need your decision`), h('span', { class: 'muted' }, '  accept as they are, correct them, or skip them')),
      h('div', { class: 'row mt' }, h('button', { class: 'btn sec', type: 'button', onclick: () => setAll('accept') }, 'Accept all that can be accepted'), h('button', { class: 'btn sec', type: 'button', onclick: () => setAll('skip') }, 'Skip all')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Row'), h('th', {}, 'Problem'), ...keyCols.map(f => h('th', {}, f.label)), h('th', {}, 'Decision'))), h('tbody', {}, rowsEl))));
    return box;
  })();
  if (held.length) queueMicrotask(refresh);
  const wrap = h('div', { class: 'imp' });
  const cols = m.fields.filter(f => !f.derived && !f.virtual && f.type !== 'stages').slice(0, 7);
  wrap.append(h('div', { class: 'row' }, h('h3', {}, m.label), h('span', { class: 'pill' }, `${fname} › ${spec.sheet}`), h('span', { class: 'sp' }),
    h('span', { class: 'pill ok' }, `${v.valid.length.toLocaleString()} valid`), v.rejected ? h('span', { class: 'pill err' }, `${v.rejected} need a decision`) : null, v.pending ? h('span', { class: 'pill info' }, `${v.pending} incomplete (skipped)`) : null),
    h('ul', { class: 'issues' }, v.issues.map(i => h('li', {}, h('span', { class: 'pill ' + SEV[i.severity] }, i.severity), ' ', i.message))),
    reviewBox,
    v.valid.length ? h('details', {}, h('summary', { class: 'muted' }, 'Preview first rows'), h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, cols.map(f => h('th', {}, f.label)))), h('tbody', {}, v.valid.slice(0, 8).map(r => h('tr', {}, cols.map(f => h('td', {}, r.row[f.name] ?? '')))))))) : null,
    h('div', { class: 'row mt' }, btn, h('span', { class: 'muted' }, 'Safe to re-run: rows already stored are skipped.')), body);
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Importing…';
    try {
      const { out, errs } = released(); if (errs.length) { btn.disabled = false; refresh(); body.replaceChildren(h('div', { class: 'err-msg' }, 'Fix or skip these rows first: ' + errs.slice(0, 5).join('; ') + (errs.length > 5 ? ` and ${errs.length - 5} more` : ''))); return; }
      const recs = await withHashes(m, [...v.valid, ...out]); const r = await db.insert(m.key, recs, { merge: !!m.natural });
      const rejected = v.rejected - out.length;
      const fresh = await db.recordBatch({ module: m.key, filename: `${fname} › ${spec.sheet}`.slice(0, 200), file_sha256: sha + ':' + spec.sheet, rows_read: v.read, rows_loaded: r.inserted, rows_rejected: rejected, issues: v.issues.map(i => ({ s: i.severity, m: i.message })) });
      await db.audit('import', m.key, sha.slice(0, 12), { rows: r.inserted, skipped: r.skipped, file: fname });
      invalidate(m.key);
      btn.textContent = 'Imported ✓'; body.replaceChildren(h('div', { class: 'note' }, `${r.inserted.toLocaleString()} new rows stored${r.updated ? ` · ${r.updated.toLocaleString()} existing rows updated` : ''} · ${r.skipped.toLocaleString()} already present and skipped${fresh ? '' : ' · this exact file was imported before'}.`));
    } catch (e) { btn.disabled = false; btn.textContent = 'Retry import'; body.replaceChildren(h('div', { class: 'err-msg' }, 'Import failed: ' + e.message)); }
  };
  return wrap;
}
export async function batchesPanel() {
  const b = await db.batches();
  return h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['When', 'Form', 'File', 'Read', 'Loaded', 'Rejected', 'Export'].map(x => h('th', {}, x)))),
    h('tbody', {}, b.length ? b.slice(0, 40).map(x => h('tr', {}, h('td', {}, (x.created_at || '').slice(0, 16).replace('T', ' ')), h('td', {}, x.module), h('td', {}, x.filename), h('td', { class: 'num' }, x.rows_read), h('td', { class: 'num' }, x.rows_loaded), h('td', { class: 'num' }, x.rows_rejected), h('td', {}, exportBatchBtn(x)))) : [h('tr', {}, h('td', { colspan: 7, class: 'empty' }, 'No imports yet'))])));
}

// Export the rows that one imported file loaded, in the Victory Farms template style.
function exportBatchBtn(x) {
  const m = modByKey(x.module); if (!m) return '';
  const b = h('button', { class: 'btn sec sm', type: 'button', onclick: async () => {
    b.disabled = true; const old = b.textContent; b.textContent = '…';
    try {
      const rows = (await db.load(m.key)).filter(r => r.batch_id === x.id);
      if (!rows.length) { toast('No stored rows for this import (nothing was loaded, or the data was removed)', true); return; }
      const logo = await fetch('assets/vf-icon.png').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
      download(`${String(x.filename || m.key).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9]+/g, '_')}_${m.key}.xlsx`, await buildXlsx(await zipLib(), [moduleSheet(m, rows)], logo));
    } catch (e) { toast('Export failed: ' + e.message, true); } finally { b.disabled = false; b.textContent = old; }
  } }, 'Export');
  return b;
}
