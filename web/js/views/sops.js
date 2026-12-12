// SOPs tab: the company SOP behind each audit, with its objective (the SOP's own stated purpose), what is checked, the standards and the records.
import { h, clear } from '../util.js?v=202612120633';
import { modByKey } from '../state.js?v=202612120633';
import { SOPS } from '../sops-data.js?v=202612120633';
import { PCS, RATE, TNAME, SOP_TARGETS } from '../targets-data.js?v=202612120633';
import { loadCfg, load as kload, compute, auditDetail } from '../kpi.js?v=202612120633';
import { S } from '../state.js?v=202612120633';
const N = v => v == null ? '–' : Math.round(v).toLocaleString('en-GB'), P = v => v == null ? '–' : (v * 100).toFixed(1) + '%';
let MONTH = null, ACT = null;   // selected month and the app's actuals for it
// target, actual, gap for one target key in the chosen month. Rates are fractions; actual from the app's own data.
function tv(key) {
  const t = PCS[MONTH]?.[key] ?? RATE[MONTH]?.[key], rate = ['hatch', 'pond', 'nursery'].includes(key);
  const a = !ACT ? null : key === 'lake' ? ACT.lake : key === 'hatch' ? ACT.hatch : key === 'nursery' ? ACT.surv : key === 'pond' ? ACT.d3 : null;
  return { t, a, rate, f: rate ? P : N };
}
function lever(key) {   // quantitative meaning of one point, from this month's targets
  const p = PCS[MONTH]?.ponds, l = PCS[MONTH]?.lake;
  if (key === 'pond' && p) return `One point of pond survival is worth about ${N(p * 0.01)} fry (1% of the ${N(p)} stocked to ponds).`;
  if (key === 'lake' && p && l) return `To reach ${N(l)} at the lake from ${N(p)} stocked, overall survival to the lake must be ${P(l / p)}.`;
  if (key === 'hatch' && p && RATE[MONTH]) return `One point of hatch rate is about ${N(p / RATE[MONTH].hatch * 0.01)} fry (stock to ponds ÷ hatch target × 1%).`;
  return '';
}
const targetBlock = s => { const L = SOP_TARGETS[s.id]; if (!L) return null; return sec('Monthly targets this SOP helps achieve (' + MONTH + ')', h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Target', 'Month target', 'Actual so far', 'Gap', 'How this SOP helps'].map(x => h('th', {}, x)))), h('tbody', {}, L.map(([k, why]) => { const o = tv(k), g = o.t != null && o.a != null ? o.a - o.t : null; return h('tr', {}, h('th', {}, TNAME[k]), h('td', {}, o.t == null ? 'not set' : o.f(o.t)), h('td', {}, o.f(o.a)), h('td', { class: g == null ? '' : g >= 0 ? 'good' : 'poor' }, g == null ? '–' : (g >= 0 ? '+' : '') + (o.rate ? (g * 100).toFixed(1) + ' pts' : N(g))), h('td', {}, why, ' ', h('span', { class: 'muted' }, lever(k)))); })))),
  h('p', { class: 'muted' }, 'Audit days this month: ' + (s.audits.map(k => `${modByKey(k)?.label || k} ${ACT?.aud?.[k] ?? 0}`).join(' · ') || 'none'))); };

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
    targetBlock(s),
    sec('Audits in this app that follow this SOP', names.length ? h('div', { class: 'chips' }, names.map(n => h('span', { class: 'chip' }, n))) : h('p', { class: 'muted' }, 'None yet.')),
    h('p', { class: 'muted' }, `Department: ${s.dept}${s.ver !== '—' ? ' · Version ' + s.ver : ''}${s.eff !== '—' ? ' · Effective ' + s.eff : ''}`));
}
export async function render({ view, ctx }) {
  clear(view); if (ctx) clear(ctx);
  const q = h('input', { type: 'search', placeholder: 'Search SOPs (e.g. temperature, parasite, drying)…', 'aria-label': 'Search SOPs' }), box = h('div', {});
  const months = Object.keys(PCS), now = new Date().toISOString().slice(0, 7); MONTH ||= months.includes(now) ? now : months.at(-1);
  const ms = h('select', { 'aria-label': 'Month' }, months.map(m => h('option', { value: m, selected: m === MONTH }, m))), sum = h('div', {});
  const refresh = async () => { MONTH = ms.value; try { const cfg = { ...loadCfg(), basis: 'tl' }; await kload(cfg); const c = compute(cfg), a = c.aud; const c3 = compute({ ...cfg, basis: 'd3' }); ACT = { d3: (c3.surv[MONTH] ?? null) / 100 || null, surv: (c.surv[MONTH] ?? null) / 100 || null, hatch: c.hatch[MONTH] != null ? c.hatch[MONTH] / 100 : null, aud: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v[MONTH] || 0])), lake: (S.data.transfer_to_lake || []).filter(r => String(r.date_stocked_to_lake).slice(0, 7) === MONTH).reduce((x, r) => x + (Number(r.pcs_to_lake) || 0), 0) || null }; } catch { ACT = null; } draw(); };
  ms.onchange = refresh;
  const draw = () => { const t = q.value.trim().toLowerCase(), hit = SOPS.filter(s => !t || JSON.stringify(s).toLowerCase().includes(t)); clear(box); clear(sum); sum.append(h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Monthly target', MONTH, 'Actual (app)'].map(x => h('th', {}, x)))), h('tbody', {}, ['eggs', 'ponds', 'lake', 'hatch', 'pond', 'nursery', 'prod'].map(k => { const o = tv(k); return h('tr', {}, h('th', {}, TNAME[k]), h('td', {}, o.t == null ? 'not set' : o.f(o.t)), h('td', {}, o.f(o.a))); }))))); box.append(...(hit.length ? hit.map((s, i) => sopCard(s, !!t && hit.length < 4 || (!t && i === 0))) : [h('div', { class: 'note' }, 'No SOP matches that search.')])); };
  q.oninput = draw;
  view.append(h('div', { class: 'card' }, h('h2', {}, 'Standard Operating Procedures'), h('p', { class: 'muted' }, `${SOPS.length} SOPs. Each audit in the app follows one of them. The objective is the purpose written in the SOP itself; each SOP also shows the monthly targets it helps achieve, with this month's target and the app's actual.`), q, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Monthly targets from the KPI Pull workbook. Month: '), ms), sum), box); refresh();
}
