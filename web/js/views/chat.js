// WhatsApp tab: paste a chat, clean it, route every message to its form, review and correct, then import through the normal review card.
<<<<<<< HEAD
import { h, clear, toast, sha256 } from '../util.js?v=202612071905';
import { S } from '../state.js?v=202612071905';
import { db, isDemo } from '../db.js?v=202612071905';
import { parseChat, anonymise, classify, extract } from '../chatparse.js?v=202612071905';
import { cardFrom } from './import.js?v=202612071905';
=======
import { h, clear, toast, sha256 } from '../util.js?v=202612071905';
import { S } from '../state.js?v=202612071905';
import { db, isDemo } from '../db.js?v=202612071905';
import { parseChat, anonymise, classify, extract } from '../chatparse.js?v=202612071905';
import { cardFrom } from './import.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)

const entryFields = m => m.fields.filter(f => !f.derived && !f.virtual && f.type !== 'stages');
const shown = m => { const a = entryFields(m); return [...a.filter(f => f.req), ...a.filter(f => !f.req)].slice(0, 8); };
let recs = [], msgs = [], text0 = '';

async function callAI(list) {
  const mods = S.reg.modules.map(m => ({ key: m.key, label: m.label, fields: entryFields(m).map(f => ({ name: f.name, type: f.type, hint: f.type === 'date' ? 'yyyy-mm-dd' : undefined })) }));
  const out = []; let note = '';
  for (let i = 0; i < list.length; i += 80) {
    const part = list.slice(i, i + 80).map(x => ({ id: x.id, date: x.date, text: anonymise(x.text) }));
    const r = await fetch(db.base + '/functions/v1/bpm-chat-extract', { method: 'POST', headers: db._h(), body: JSON.stringify({ messages: part, modules: mods }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { note = j.error === 'no_key' ? 'The AI key is not set up yet, so the built-in rules were used.' : 'The AI step failed (' + (j.message || r.status) + '), so the built-in rules were used.'; return { out: null, note }; }
    out.push(...(j.results || []));
  }
  return { out, note };
}
function build(ai) {
  recs = [];
  for (const x of msgs) {
    const a = (ai || []).filter(r => r.id === x.id);
    if (a.length) {
      for (const r of a) { const m = r.module && S.reg.modules.find(q => q.key === r.module); recs.push({ id: x.id, msg: x.text, date: x.date, module: m ? m.key : null, conf: Number(r.confidence) || 0, fields: m ? { ...r.fields } : {}, include: !!m, src: 'AI' }); }
    } else {
      const c = classify(x.text), m = c.module && S.reg.modules.find(q => q.key === c.module);
      recs.push({ id: x.id, msg: x.text, date: x.date, module: m ? m.key : null, conf: c.conf, fields: m ? extract(m, x.text, x.date) : {}, include: !!m, src: 'Rules' });
    }
  }
}
export async function render({ view }) {
  const ta = h('textarea', { rows: 9, placeholder: 'Paste the WhatsApp chat here (or load an exported .txt file)…', 'aria-label': 'WhatsApp chat' });
  const file = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: async () => { const f = file.files[0]; if (f) ta.value = await f.text(); } });
  const useAI = h('input', { type: 'checkbox', checked: !isDemo() }); useAI.disabled = isDemo();
  const status = h('div', { class: 'muted mt' }), out = h('div', {}), cards = h('div', {});
  const go = h('button', { class: 'btn', type: 'button' }, 'Clean and categorise');
  go.onclick = async () => {
    text0 = ta.value; msgs = parseChat(text0); clear(out); clear(cards);
    if (!msgs.length) { status.textContent = 'No messages found. Paste the chat exactly as WhatsApp exports it, with the date and time at the start of each message.'; return; }
    go.disabled = true; status.textContent = `${msgs.length} messages found. Sorting…`;
    let ai = null, note = '';
    if (useAI.checked && !isDemo()) { try { ({ out: ai, note } = await callAI(msgs)); } catch (e) { note = 'The AI step could not be reached, so the built-in rules were used.'; } }
    build(ai); go.disabled = false; status.textContent = note || (ai ? 'Sorted with AI.' : 'Sorted with the built-in rules.'); draw();
  };
  const draw = () => {
    clear(out);
    const by = {}; for (const r of recs) (by[r.module || ''] ||= []).push(r);
    const inc = recs.filter(r => r.include && r.module).length;
    out.append(h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, msgs.length), h('div', { class: 'l' }, 'Messages read')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, inc), h('div', { class: 'l' }, 'Records to import')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, (by[''] || []).length), h('div', { class: 'l' }, 'Unsorted'))));
    const modSel = (r) => { const s = h('select', { 'aria-label': 'Form' }, h('option', { value: '' }, '- not a record -'), ...S.reg.modules.map(m => h('option', { value: m.key }, m.label))); s.value = r.module || '';
      s.onchange = () => { r.module = s.value || null; r.include = !!r.module; if (r.module) { const m = S.reg.modules.find(q => q.key === r.module); r.fields = { ...extract(m, r.msg, r.date), ...Object.fromEntries(Object.entries(r.fields).filter(([k]) => m.fields.some(f => f.name === k))) }; } draw(); }; return s; };
    for (const [k, list] of Object.entries(by).filter(([k]) => k).sort()) {
      const m = S.reg.modules.find(q => q.key === k), cols = shown(m);
      out.append(h('div', { class: 'imp' }, h('h3', {}, `${m.label} · ${list.length}`), h('div', { class: 'tw' }, h('table', { class: 't' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Use'), h('th', {}, 'Message'), ...cols.map(f => h('th', {}, f.label)), h('th', {}, 'Form'), h('th', {}, 'Sure'))),
        h('tbody', {}, ...list.map(r => h('tr', { class: r.conf < 0.6 ? 'low' : '', style: r.conf < 0.6 ? 'background:#fff7e0' : '' },
          h('td', {}, h('input', { type: 'checkbox', checked: r.include, onchange: e => { r.include = e.target.checked; draw(); } })),
          h('td', { style: 'max-width:260px;white-space:pre-wrap;font-size:12px' }, r.msg.slice(0, 220)),
          ...cols.map(f => { const i = h('input', { value: r.fields[f.name] ?? '', 'aria-label': f.label, style: 'width:' + (f.type === 'date' ? '9' : '6') + 'em', onchange: () => { r.fields[f.name] = i.value === '' ? null : i.value; } }); return h('td', {}, i); }),
          h('td', {}, modSel(r)), h('td', {}, Math.round(r.conf * 100) + '%')))))), h('p', { class: 'muted' }, 'Highlighted rows are low confidence: check them. Untick a row to leave it out.')));
    }
    const un = by[''] || [];
    if (un.length) out.append(h('details', {}, h('summary', {}, `${un.length} unsorted message${un.length > 1 ? 's' : ''} (chat, questions, or not recognised). Pick a form to rescue one.`),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('tbody', {}, ...un.map(r => h('tr', {}, h('td', { style: 'font-size:12px;white-space:pre-wrap' }, r.msg.slice(0, 260)), h('td', {}, modSel(r)))))))));
    if (inc) out.append(h('div', { class: 'row mt' }, h('button', { class: 'btn', type: 'button', onclick: prepare }, `Check ${inc} record${inc > 1 ? 's' : ''} and prepare import`), h('span', { class: 'muted' }, 'The next step validates every row and lets you accept, correct or skip problem rows. Nothing is saved until you press Import.')));
  };
  async function prepare() {
    clear(cards); const sha = await sha256(text0);
    const by = {}; for (const r of recs.filter(r => r.include && r.module)) (by[r.module] ||= []).push(r);
    for (const [k, list] of Object.entries(by)) {
      const m = S.reg.modules.find(q => q.key === k);
      const rows = list.map((r, i) => ({ rowNo: i + 1, raw: Object.fromEntries(Object.entries(r.fields).filter(([f, v]) => v != null && v !== '' && m.fields.some(x => x.name === f))) }));
      const parsed = { rows, reqMissing: [], errs: {}, read: rows.length };
      cards.append(await cardFrom('WhatsApp chat', sha, m, { sheet: 'WhatsApp' }, parsed));
    }
    cards.scrollIntoView({ behavior: 'smooth' });
  }
  view.append(h('div', { class: 'card' }, h('h2', {}, 'Import from a WhatsApp chat'),
    h('p', { class: 'muted' }, 'Paste the chat. The app removes system lines, media notes and deleted messages, joins multi-line messages, routes each message to its form and fills the fields. You review and correct, then import. Phone numbers are removed and sender names are never sent anywhere.'),
    ta, h('div', { class: 'row mt' }, h('button', { class: 'btn sec', type: 'button', onclick: () => file.click() }, 'Load .txt file'), file, h('label', { class: 'row' }, useAI, ' Use AI to read the messages'), h('span', { class: 'sp' }), go), status), out, cards);
}
