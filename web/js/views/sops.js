// SOPs tab: the company SOP behind each audit, with its objective (the SOP's own stated purpose), what is checked, the standards and the records.
import { h, clear } from '../util.js?v=202612080652';
import { modByKey } from '../state.js?v=202612080652';
import { SOPS } from '../sops-data.js?v=202612080652';

const tbl = (head, rows) => h('div', { class: 'tw' }, h('table', { class: 't' }, head ? h('thead', {}, h('tr', {}, head.map(x => h('th', {}, x)))) : null, h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', {}, c)))))));
const list = a => h('ul', { class: 'sop-list' }, a.map(x => h('li', {}, x)));
const sec = (t, ...k) => h('div', { class: 'sop-sec' }, h('h4', {}, t), ...k);

function sopCard(s, open) {
  const names = s.audits.map(k => modByKey(k)?.label).filter(Boolean);
  return h('details', { class: 'card sop', open }, h('summary', {}, h('span', { class: 'sop-t' }, s.title), h('span', { class: 'muted sop-m' }, `${s.no !== '—' ? 'SOP ' + s.no + ' · ' : ''}${s.stage}`)),
    h('div', { class: 'plain' }, h('b', {}, 'Objective: '), s.purpose),
    sec('Scope', h('p', {}, s.scope)), sec('Who is responsible', h('p', {}, s.owner)),
    sec('What is checked', list(s.checks)),
    s.standards.length ? sec('Standards to meet', tbl(null, s.standards)) : null,
    ...(s.tables || []).map(t => sec(t.title, tbl(t.head, t.rows))),
    s.rules.length ? sec('Key rules', list(s.rules)) : null,
    sec('Records and reporting', h('p', {}, s.records)),
    sec('Audits in this app that follow this SOP', names.length ? h('div', { class: 'chips' }, names.map(n => h('span', { class: 'chip' }, n))) : h('p', { class: 'muted' }, 'None yet.')),
    h('p', { class: 'muted' }, `Department: ${s.dept}${s.ver !== '—' ? ' · Version ' + s.ver : ''}${s.eff !== '—' ? ' · Effective ' + s.eff : ''}`));
}
export async function render({ view, ctx }) {
  clear(view); if (ctx) clear(ctx);
  const q = h('input', { type: 'search', placeholder: 'Search SOPs (e.g. temperature, parasite, drying)…', 'aria-label': 'Search SOPs' }), box = h('div', {});
  const draw = () => { const t = q.value.trim().toLowerCase(), hit = SOPS.filter(s => !t || JSON.stringify(s).toLowerCase().includes(t)); clear(box); box.append(...(hit.length ? hit.map((s, i) => sopCard(s, !!t && hit.length < 4 || (!t && i === 0))) : [h('div', { class: 'note' }, 'No SOP matches that search.')])); };
  q.oninput = draw;
  view.append(h('div', { class: 'card' }, h('h2', {}, 'Standard Operating Procedures'), h('p', { class: 'muted' }, `${SOPS.length} SOPs. Each audit in the app follows one of them. The objective shown is the purpose written in the SOP itself.`), q), box); draw();
}
