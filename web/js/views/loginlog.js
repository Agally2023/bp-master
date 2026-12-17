// Settings (administrators): who signed in to BP Master, when, and from what device.
import { h, clear, loader, download } from '../util.js?v=202612170357';
import { db } from '../db.js?v=202612170357';
const EV = { sign_in: 'Signed in', session_resumed: 'Reopened (after an app update)', sign_out: 'Signed out', idle_sign_out: 'Signed out (inactive)' };
const SPAN = [[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']];
const nai = iso => { const d = new Date(new Date(iso).getTime() + 3 * 36e5); return d.toISOString().slice(0, 10) + ' ' + d.toISOString().slice(11, 16); };   // Africa/Nairobi, UTC+3
const dayKey = iso => new Date(new Date(iso).getTime() + 3 * 36e5).toISOString().slice(0, 10);
const ago = iso => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
export function loginLogCard() {
  let days = 7, who = '', ev = 'in', rows = [];
  const body = h('div', {}), selSpan = h('select', { 'aria-label': 'Period', style: 'width:auto', onchange: e => { days = +e.target.value; load(); } }, ...SPAN.map(([v, t]) => h('option', { value: v, selected: v === days }, t)));
  const selUser = h('select', { 'aria-label': 'User', style: 'width:auto', onchange: e => { who = e.target.value; draw(); } });
  const selEv = h('select', { 'aria-label': 'Activity', style: 'width:auto', onchange: e => { ev = e.target.value; draw(); } }, h('option', { value: 'in', selected: true }, 'Sign-ins only'), h('option', { value: 'all' }, 'All activity'));
  const since = () => { const t = new Date(Date.now() + 3 * 36e5); t.setUTCHours(0, 0, 0, 0); return new Date(t.getTime() - 3 * 36e5 - (days - 1) * 864e5).toISOString(); };
  const draw = () => {
    clear(body); const key = r => r.email || r.user_id, names = [...new Set(rows.map(key))].sort();
    selUser.replaceChildren(h('option', { value: '' }, 'Everyone'), ...names.map(n => h('option', { value: n, selected: n === who }, n)));
    const ins = rows.filter(r => r.event === 'sign_in' || r.event === 'session_resumed'), view = rows.filter(r => (!who || key(r) === who) && (ev === 'all' || r.event === 'sign_in' || r.event === 'session_resumed'));
    const today = dayKey(new Date().toISOString()), per = new Map(); for (const r of ins) { const k = key(r), o = per.get(k) || { name: r.full_name || k, email: r.email, role: r.role, n: 0, last: r.at, device: r.device }; o.n++; if (r.at > o.last) { o.last = r.at; o.device = r.device; } per.set(k, o); }
    body.append(h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(ins.filter(r => dayKey(r.at) === today).length)), h('div', { class: 'l' }, 'Sign-ins today')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(ins.length)), h('div', { class: 'l' }, 'Sign-ins in this period')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(per.size)), h('div', { class: 'l' }, 'People who signed in'))),
      per.size ? h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Person', 'Role', 'Sign-ins', 'Last sign-in', 'Last device'].map(c => h('th', {}, c)))), h('tbody', {}, ...[...per.values()].sort((a, b) => b.last.localeCompare(a.last)).map(o => h('tr', {}, h('td', {}, h('b', {}, o.name), h('div', { class: 'muted small' }, o.email || '')), h('td', {}, o.role || ''), h('td', {}, o.n), h('td', {}, nai(o.last), h('div', { class: 'muted small' }, ago(o.last))), h('td', {}, o.device || '')))))) : h('p', { class: 'muted' }, 'No sign-ins recorded in this period.'),
      h('h3', {}, 'Activity log'), view.length ? h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Date and time (Nairobi)', 'Person', 'Activity', 'Device'].map(c => h('th', {}, c)))), h('tbody', {}, ...view.slice(0, 200).map(r => h('tr', {}, h('td', {}, nai(r.at)), h('td', {}, r.full_name || r.email || r.user_id), h('td', {}, EV[r.event] || r.event), h('td', {}, r.device || '')))))) : h('p', { class: 'muted' }, 'Nothing to show for this selection.'),
      ...(view.length > 200 ? [h('p', { class: 'muted small' }, `Showing the latest 200 of ${view.length}. Use Download for all of them.`)] : []));
  };
  const load = async () => {
    clear(body); body.append(loader('Loading sign-in activity'));
    try { rows = await db.loginLog(since()); draw(); }
    catch (e) { clear(body); body.append(h('p', { class: 'muted' }, 'The sign-in log could not be loaded. If this is the first time, the administrator must add the sign-in log table to the database (migration 0023). ' + e.message)); }
  };
  const csv = () => { const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', lines = [['Date and time (Nairobi)', 'Name', 'Email', 'Role', 'Activity', 'Device'].join(',')]; for (const r of rows) lines.push([nai(r.at), r.full_name, r.email, r.role, EV[r.event] || r.event, r.device].map(q).join(',')); download('bpm-sign-in-activity.csv', new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })); };
  load();
  return h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Sign-in activity'), h('span', { class: 'sp' }), h('button', { class: 'btn sec', type: 'button', onclick: csv }, 'Download')),
    h('p', { class: 'muted' }, 'Who signed in to BP Master, when, and from what device. Only administrators can see this. Times are Nairobi time.'), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, selSpan, selUser, selEv), body);
}
