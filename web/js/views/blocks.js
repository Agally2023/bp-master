import { h, pct } from '../util.js?v=202612311200';
import { lineChart, barChart, depthChart } from '../charts.js?v=202612311200';
import { table, kpi, card, noData } from './common.js?v=202612311200';
import * as A from '../analytics.js?v=202612311200';
// Blocks shared by the dashboard and the report preview.
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const has = a => (a || []).some(v => v != null);
const pc0 = v => (v * 100).toFixed(0) + '%';
export function sinkersBlock(sk, o = {}) {
  if (!has(sk.nursery.trend) && !has(sk.broodstock.trend)) return null;
  return lineChart({ labels: sk.labels, series: [{ name: 'Nursery (PNS), 4 sinkers', values: sk.nursery.trend, color: '#CB8306' }, { name: 'Broodstock (BS), 10 sinkers', values: sk.broodstock.trend, color: '#0E812E' }, { name: 'Standard (100%)', values: sk.labels.map(() => 1), color: '#C0392B' }], xTitle: 'Week', yTitle: 'Sinkers vs standard (%)', min: 0, max: 1.1, joinGaps: true, fmt: pc0, h: o.h });
}
export function srEffBlock(a, o = {}) {
  if (!has(a.trend)) return [null];
  return [lineChart({ labels: a.labels, series: [{ name: '% males', values: a.trend, color: '#0E812E' }, { name: `Target (${pc0(A.SR_TARGET)})`, values: a.labels.map(() => A.SR_TARGET), color: '#C0392B' }], xTitle: 'Week', yTitle: 'Males (% of sample)', min: 0.5, max: 1, joinGaps: true, fmt: pc0, h: o.h }),
    a.current.length ? table(['Cage', 'Batch', 'DOC', 'ABW (g)', 'Samples', 'Females', '% males'], a.current.slice(0, 10).map(r => [r.cage_no, r.batch_code, r.doc, r.abw_g, r.samples, r.females, { v: pct(r.pct_males, 1), cls: r.pct_males < A.SR_TARGET ? 'redtxt' : '' }]), { num: [2, 3, 4, 5, 6] }) : null];
}
export function srFeedBlock(a, o = {}) {
  if (!a.total) return [null];
  return [barChart({ labels: a.labels, series: [{ name: 'Feed prepared (kg)', values: a.prepared, color: '#0E812E' }], xTitle: 'Week', yTitle: 'Feed prepared (kg)', min: 0, fmt: v => String(Math.round(v)), h: o.h }),
    barChart({ labels: a.labels, series: [{ name: 'Hormone used (kg)', values: a.hormone, color: '#CB8306' }], xTitle: 'Week', yTitle: 'Hormone used (kg)', min: 0, fmt: v => v.toFixed(1), h: o.h }),
    table(['Date', 'Feed type', 'Prepared (kg)', 'Hormone (kg)', 'Hygiene', 'Feed quality', 'SOP followed'], a.rows.map(r => [r.date, r.feed_type, r.feed_prepared_kg, r.hormone_qty, r.hygiene, r.feed_quality, { v: r.sop_followed, cls: /^n/i.test(String(r.sop_followed || '')) ? 'redtxt' : '' }]), { num: [2, 3] })];
}
export function washBlock(a, o = {}) {
  if (!a.sizes.length) return [null];
  const n = x => x == null ? '–' : Math.round(x).toLocaleString(), rows = a.tab.slice(-12);
  const gap = r => r.gap == null ? '–' : { v: (r.gap > 0 ? '+' : '') + Math.round(r.gap), cls: Math.abs(r.pct) > .2 ? 'late' : '' };
  return [barChart({ labels: a.labels, series: [{ name: 'Washed', values: a.washed, color: '#0E812E' }, { name: 'Dispatched', values: a.dispatched, color: '#CB8306' }, { name: 'Installed', values: a.installed, color: '#9B59D0' }, { name: 'Exchanged', values: a.exchanged, color: '#00BDF0' }], xTitle: 'Week', yTitle: 'Hapas (no.)', min: 0, fmt: v => String(Math.round(v)), legend: true, h: o.h }),
    h('div', {}, h('h4', {}, 'Dispatched = exchanged + installed'), table(['Week', 'Dispatched', 'Exchanged', 'Installed', 'Gap', 'Gap %'], rows.map(r => [r.label, n(r.dispatched), n(r.exchanged), n(r.installed), gap(r), r.pct == null ? '–' : (r.pct * 100).toFixed(1) + '%']), { num: [1, 2, 3, 4, 5] }),
      h('h4', { class: 'mt' }, 'Amount paid (washed × rate)'), table(['Week', 'Washed', 'Amount paid', 'Per hapa'], rows.map(r => [r.label, n(r.washed), n(r.amount), r.washed - r.unpriced > 0 ? (r.amount / (r.washed - r.unpriced)).toFixed(1) : '–']), { num: [1, 2, 3] }),
      h('h4', { class: 'mt' }, 'By hapa size, in view'), table(['Hapa size', 'Washed', 'Dispatched', 'Installed', 'Amount paid'], a.sizes.map(r => [r.size, r.washed, r.dispatched, r.installed, Math.round(r.amount).toLocaleString()]), { num: [1, 2, 3, 4] }))];
}
// "Ponds - In days": stage x pond days taken, for every pond whose flip started in the latest 3 weeks (as in the Excel flipping file).
// Days above the stage's expected days are dark red, the Drying Period row is tinted green, 0 shows as 0, a stage not reached yet is blank.
export function flipMatrixBlocks(fl) {
  return [['broodstock', 'Broodstock'], ['nursery', 'Nursery']].map(([k, label]) => {
    const { st, all, total, windowText } = fl.matrix[k];
    if (!all.length) return h('div', { class: 'note' }, `${label}: no flips started in the ${windowText}.`);
    const parts = chunks(all, 10), delayed = all.filter(r => st.some(x => (r.stage_days?.[x.name] ?? -1) > x.expected)).length;
    return h('div', {}, ...parts.map((P, i) => h('div', { class: i ? 'mt xl' : 'xl' }, h('div', { class: 'xlbar' }, `${label} Ponds - In days` + (parts.length > 1 ? ` (${i + 1}/${parts.length})` : '')),
      table(['Stage', ...P.map(r => r.pond)], st.map(x => { const dry = /drying/i.test(x.name), tint = dry ? 'xlgreen' : '';
        return [{ v: x.name, cls: tint }, ...P.map(r => { const v = r.stage_days?.[x.name]; return v == null ? { v: '', cls: tint } : { v: Math.max(0, v), cls: (v > x.expected ? 'xllate' : 'xlnum') + ' ' + tint }; })]; }), { num: P.map((_, j) => j + 1) }))),
      h('div', { class: 'note' }, `${label}: ${total} pond${total === 1 ? '' : 's'} whose flip started in the ${windowText}, ${delayed} with at least one stage above its expected days (shaded dark red).`));
  });
}
// Summary tiles (same figures as the dashboard) shown above the report slides.
export function summaryKpis(data, y, w, ras = 'RAS2', by = 'stage') {
  const ws = A.workstation(data, y, w), bio = A.biosecurity(data, y, w), par = A.parasitology(data, y, w, ras, by), d3 = A.day3(data, y, w), eg = A.eggs(data, y, w), hx = A.hapaExchange(data, y, w), sk = A.sinkers(data, y, w);
  const sink = (nm, u) => kpi('Sinkers: ' + nm, u.last ? pct(u.last.v, 1) : '–', { cls: 'cyan', note: u.last ? `avg ${u.last.avg.toFixed(1)} of ${u.std}/hapa` : 'no counts' });
  return h('div', { class: 'kpis' },
    kpi('Workstation compliance', pct(ws.current, 1), { note: ws.nc.length + ' non-compliant audit(s)', good: ws.nc.length === 0 }),
    kpi('Biosecurity score', pct(bio.current, 1), { cls: 'gold' }),
    kpi('3-day survival (avg)', pct(d3.avg, 1), { cls: 'cyan', note: d3.total ? `${d3.failed}/${d3.total} below 97%` : '', good: d3.failed === 0 }),
    kpi('Parasite prevalence', pct(par.prevalence, 1), { cls: 'red' }),
    kpi('Egg separation (ABP)', eg.current == null ? '–' : eg.current.toFixed(2), { note: eg.low.length + ' jar(s) at 0–2 stars' }),
    kpi('Hapa exchange: Nursery', pct(hx.nursery.current, 1), { cls: 'gold' }), kpi('Hapa exchange: Broodstock', pct(hx.broodstock.current, 1), { cls: 'gold' }),
    sink('Nursery (4)', sk.nursery), sink('Broodstock (10)', sk.broodstock));
}

// Salt bath and terminal survival tiles (dashboard): one card per analysis, each with a graph and a one-line reading.
export function saltBlocks(a) {
  const pc = v => v == null ? '–' : (v * 100).toFixed(1) + '%', G = '#0E812E', R = '#CB8306', B = '#00BDF0', out = [];
  const pctChart = (o) => barChart({ ...o, fmt: v => (v * 100).toFixed(0) + '%', min: 0 });
  if (a.sites.length) out.push(card('Salt bath: parasite prevalence before and after',
    h('div', { class: 'kpis' }, kpi('Salt bath: prevalence before', pc(a.before), { cls: 'red' }), kpi('Salt bath: prevalence after', pc(a.after), { cls: 'green' }), kpi('Salt bath: reduction', a.red == null ? '–' : (a.red * 100).toFixed(0) + '%'), kpi('Salt bath: hapas sampled', `${a.nPaired} (${a.nPonds} ponds)`)),
    h('div', { class: 'note' }, a.cur.nPaired ? `Selected period: prevalence ${pc(a.cur.before)} before and ${pc(a.cur.after)} after the bath (${a.cur.nPaired} hapas). The figures above are the year to date.` : 'No hapas were sampled before and after the bath in the selected period; the figures above are the year to date.'),
    pctChart({ labels: a.sites.map(s => s.lab), series: [{ name: 'Before bath', values: a.sites.map(s => s.before), color: R }, { name: 'After bath', values: a.sites.map(s => s.after), color: G }], xTitle: 'Parasite and site', yTitle: 'Mean prevalence (%)' }),
    h('div', { class: 'note' }, a.nPaired < 10 ? `Only ${a.nPaired} hapas have parasite counts before and after the bath, so read this as an indication, not a conclusion.` : 'Mean prevalence of the sampled hapas, before and after the salt bath.')));
  if (a.per.before.some(v => v != null)) out.push(card('Parasite prevalence before and after the bath, by period',
    lineChart({ labels: a.per.labels, series: [{ name: 'Before bath', values: a.per.before, color: R }, { name: 'After bath', values: a.per.after, color: G }], xTitle: 'Week', yTitle: 'Mean prevalence (%)', fmt: v => (v * 100).toFixed(0) + '%', min: 0 }),
    h('div', { class: 'note' }, 'Mean prevalence of the hapas treated in each day, week or month (the Daily, Weekly and Monthly buttons above change the period).')));
  if (a.hapas.some(x => x.c != null)) out.push(card('Salt concentration and parasite prevalence',
    pctChart({ labels: a.hapas.map(x => `${x.id} · ${x.c ?? '?'}`), series: [{ name: 'Before bath', values: a.hapas.map(x => x.b), color: R }, { name: 'After bath', values: a.hapas.map(x => x.a), color: G }], xTitle: 'Hapa · salt concentration (ppt)', yTitle: 'Mean prevalence (%)' }),
    table(['Hapa', 'Concentration (ppt)', 'Before', 'After', 'Reduction'], a.hapas.map(x => [x.id, x.c ?? '–', pc(x.b), pc(x.a), x.b ? pc((x.b - x.a) / x.b) : '–']), { num: [1, 2, 3, 4] })));
  if (a.bands.length) out.push(card('Salt concentration and terminal survival',
    pctChart({ labels: a.bands.map(x => `${x.band} (n=${x.n})`), series: [{ name: 'Mean terminal survival', values: a.bands.map(x => x.mean), color: G }], xTitle: 'Salt concentration band (ppt)', yTitle: 'Terminal survival (%)' }),
    h('div', { class: 'note' }, 'Terminal (22-day) survival of the hapas that had a salt bath, grouped by the concentration used.')));
  return out;
}

// 22-day (terminal) survival curves: pond-hapas of the selected period and the trend per period, both as lines
export function terminalCurveCard(a) {
  const pc = v => (v * 100).toFixed(0) + '%', has = a.trend.some(v => v != null);
  return card('Terminal (22-day) survival curve', h('div', {},
    a.total ? lineChart({ labels: a.units, series: [{ name: '22-day survival', values: a.values }], xTitle: 'Pond-hapa transferred to the lake in the selected period', yTitle: '22-day survival (%)', min: 0, max: 1, fmt: pc, valueLabels: a.total <= 30, maxLabels: 40, joinGaps: true }) : noData('No pond-hapas with a 22-day survival were transferred to the lake in this period'),
    h('div', { class: 'note' }, a.total ? `${a.total} pond-hapas, average ${(a.avg * 100).toFixed(1)}%.` : ''),
    has ? lineChart({ labels: a.trendLabels, series: [{ name: 'Average 22-day survival', values: a.trend }], xTitle: 'Period of transfer to the lake', yTitle: 'Average 22-day survival (%)', min: 0, max: 1, fmt: pc, joinGaps: true, valueLabels: true }) : noData(),
    h('div', { class: 'note' }, 'Source: VF Hatchery Masterfile, Fingerling Transfer Worksheet tab (22-day survival only; the salt-bath file fills in hapas that are not in the Masterfile yet). Survival above 100% excluded.')));
}

// Dirty hapas on the dyke: hours between hapa exchange and collection against the 24-hour maximum
export function dykeBlocks(a) {
  const f1 = v => v == null ? '–' : v.toFixed(1), hm = v => { const t = Math.round(v * 60); return `${Math.floor(t / 60)}h ${String(t % 60).padStart(2, '0')}m`; }, dm = s => { const d = String(s).slice(8, 10), m = String(s).slice(5, 7); return s ? `${+d}/${+m} ${String(s).slice(11, 16)}` : '–'; };
  const st = a.st, has = a.cur.length > 0;
  const kp = has ? h('div', { class: 'kpis' },
    kpi('Dirty hapas collected within ' + a.target + ' h', st.pct == null ? '–' : (st.pct * 100).toFixed(1) + '%', { note: `${st.within} of ${st.hapas} hapas`, good: st.pct >= 0.9 }),
    kpi('Dirty hapas: average hours on dyke', f1(st.avg) + ' h', { cls: 'gold', note: `per hapa · maximum ${a.target} h` }),
    kpi('Dirty hapas: longest stay', f1(st.max) + ' h', { cls: 'cyan', note: st.max > a.target ? `${(st.max - a.target).toFixed(1)} h over the maximum` : 'within the maximum' }),
    kpi('Dirty hapas: ponds over ' + a.target + ' h', String(st.late.length), { note: `of ${st.batches} collected`, good: st.late.length === 0 })) : null;
  const curve = has ? lineChart({ labels: a.labels, series: [{ name: 'Hours on dyke', values: a.values }], xTitle: 'Pond (in order of collection)', yTitle: 'Hours on the dyke before collection', min: 0, target: a.target, targetLabel: a.target + ' h maximum', fmt: v => String(Math.round(v * 10) / 10), valueLabels: a.values.length <= 16, maxLabels: 40, w: Math.max(520, a.values.length * 18) }) : null;
  const trend = a.avgTrend.some(v => v != null) ? barChart({ labels: a.trendLabels, series: [{ name: 'Average hours on dyke', values: a.avgTrend }], xTitle: 'Week', yTitle: 'Average hours on the dyke', min: 0, target: a.target, targetLabel: a.target + ' h maximum', fmt: v => String(Math.round(v * 10) / 10), valueLabels: true }) : null;
  const late = st.late.length ? table(['Pond', 'Hapas', 'Exchanged', 'Collected', 'Hours on dyke', 'Over by (h)', 'Reason'], st.late.map(r => [r.pond, r.n, dm(r.ex), dm(r.co), { v: f1(r.h), cls: 'poor' }, f1(r.h - r.t), r.why || '–']), { num: [1, 4, 5] }) : null;
  const why = a.reasons.length ? table(['Reason for staying over ' + a.target + ' h', 'Ponds', 'Hapas', 'Average over (h)'], a.reasons.map(r => [r.why, r.batches, r.hapas, r.avgOver.toFixed(1)]), { num: [1, 2, 3] }) : null;
  return [card('Hapas on the dyke before collection (hours since exchange)', has ? h('div', {}, kp, curve) : noData('No dirty hapas were collected in this period'),
      h('div', { class: 'note' }, has ? `Hours are counted from the hapa exchange to collection. The maximum is ${a.target} hours; hapa-weighted: ${st.hapas} hapas from ${st.batches} ponds. Source: Dirty Hapas Tracking file.` : '')),
    card('Average hours on the dyke per period', trend || noData(), h('div', { class: 'note' }, 'Average per hapa for every period to date, against the ' + a.target + '-hour maximum.')),
    has && late ? card(`Ponds that stayed longer than ${a.target} hours (${st.late.length})`, late, why) : null];
}

// Pond depth audit: highlight tiles, the bell-curve chart (normal curve about the 1.4 m standard), a pond table coloured by band, and the trend of ponds at standard depth
export function depthBlocks(a) {
  const has = a.n > 0, nm = l => l.length ? l.map(p => p.pond).join(', ') : '', pc0 = v => v == null ? '–' : (v * 100).toFixed(0) + '%';
  const kp = has ? h('div', { class: 'kpis' },
    kpi('Pond depth: green band (standard ' + a.std + ' m)', pc0(a.pct.Green), { cls: 'hl-green', note: `${a.cnt.Green} of ${a.n} ponds · no top-up needed` }),
    kpi('Pond depth: blue band (1.3 m)', pc0(a.pct.Blue), { cls: 'hl-blue', note: a.cnt.Blue ? `${nm(a.ponds.filter(p => p.band === 'Blue'))} · low urgency` : 'none' }),
    kpi('Pond depth: red band (below 1.3 m)', String(a.cnt.Red), { cls: a.cnt.Red ? 'hl-red' : 'hl-green', note: a.cnt.Red ? `top up now: ${nm(a.high)}` : 'no pond needs an urgent top-up', good: a.cnt.Red === 0 }),
    kpi('Pond depth: average gauge reading', a.mean == null ? '–' : a.mean.toFixed(2) + ' m', { cls: 'hl-gold', note: `standard ${a.std} m · spread ±${a.sd.toFixed(2)} m` }),
    kpi('Pond depth: gauge problems', String(a.noGauge.length + a.wrongGauge.filter(p => !p.nogauge).length), { cls: a.noGauge.length || a.wrongGauge.length ? 'hl-amber' : 'hl-green', note: [a.noGauge.length ? `no gauge: ${nm(a.noGauge)}` : '', a.wrongGauge.filter(p => !p.nogauge).length ? `wrong position: ${nm(a.wrongGauge.filter(p => !p.nogauge))}` : ''].filter(Boolean).join(' · ') || 'all gauges in order', good: !a.noGauge.length && !a.wrongGauge.length })) : null;
  const bandCls = { Green: 'good', Blue: 'bandblue', Red: 'poor' };
  const tab = has ? table(['Pond', 'Gauge reading (m)', 'Band', 'Top-up urgency', 'Remark'], a.ponds.map(p => [p.pond, p.gauge == null ? 'No gauge' : p.gauge.toFixed(1), { v: p.band, cls: bandCls[p.band] }, { v: p.urgency, cls: bandCls[p.band] }, [p.issue, p.mismatch ? `gauge shows ${A.depthBand(p.gauge)}, band recorded differently` : '', p.why].filter(Boolean).join('; ') || '–']), { num: [1] }) : null;
  const tr = a.greenTrend.filter(v => v != null).length > 1 ? lineChart({ labels: a.trendLabels, series: [{ name: 'Ponds at standard depth (green)', values: a.greenTrend }], xTitle: 'Week', yTitle: 'Ponds at standard depth (%)', min: 0, max: 1, fmt: v => (v * 100).toFixed(0) + '%', valueLabels: true, joinGaps: true }) : null;
  return [card('Pond depth audit: distribution of water depth against the normal curve', has ? h('div', {}, kp, depthChart(a)) : noData('No pond depth audit recorded yet'),
      h('div', { class: 'note' }, has ? `${a.n} ponds audited${a.week ? ' (week ' + a.week + ')' : ''}. Bars are the % of ponds at each depth; the black curve is the normal distribution centred on the ${a.std} m standard (spread ${a.sd.toFixed(2)} m). Green = ${a.std} m, no top-up; blue = 1.3 m, low urgency; red = below 1.3 m, high urgency. A pond without a gauge is placed by its band colour.` : '')),
    has ? card('Pond depth by pond', tab) : null,
    tr ? card('Ponds at standard depth, by week', tr) : null];
}
