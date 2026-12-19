// Candlestick cards: where many readings fall inside each day or week, one candle shows where the period started, where it ended, and its highest and lowest reading.
//  - Dissolved oxygen and temperature (drone and MIS truck checks): first reading of the period (before first use) to the last (second use), lows and highs over all readings.
//  - Hatch rate and survival by batch: the first batch of the week to the last, and the best and worst batch.
import { h, clear, loader } from './util.js?v=202612190312';
import { S, ensure } from './state.js?v=202612190312';
import { candleChart, violinChart } from './charts.js?v=202612190312';
import { targetFor, terminalItems } from './kpi.js?v=202612190312';
const D = s => new Date(s + 'T00:00:00Z'), add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monday = s => add(s, 1 - (D(s).getUTCDay() || 7));
const num = v => v == null || v === '' || !Number.isFinite(+v) ? null : +v;
const ok = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d/.test(d);
const lab = (k, weekly) => weekly ? 'Wk ' + isoWeek(k) : D(k).toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const isoWeek = m => { const d = D(add(m, 3)), y = d.getUTCFullYear(); return Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); };
// group readings [{d, v}] (v sorted by d) into candles per day or week; the last `keep` periods that have data
function candles(items, weekly, keep) {
  const g = new Map(); for (const it of items.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0)) { const k = weekly ? monday(it.d) : it.d; (g.get(k) || g.set(k, []).get(k)).push(it); }
  const keys = [...g.keys()].sort().slice(-keep);
  return { keys, cs: keys.map(k => { const r = g.get(k), first = r.filter(x => x.o != null), last = r.filter(x => x.c != null), all = r.flatMap(x => x.all || [x.v]).filter(v => v != null); const mean = l => l.reduce((s, v) => s + v, 0) / l.length;
    const o = first.length ? mean(first.map(x => x.o)) : all[0], c = last.length ? mean(last.map(x => x.c)) : all.at(-1); return all.length ? { o, c, h: Math.max(...all), l: Math.min(...all), n: all.length } : null; }) };
}
// DO / temperature readings from the drone and MIS truck checks. A row holds the readings in order of use: before first use, first use, before second use, second use.
function doTemp(kind, src) {
  const f = kind === 'do' ? ['do_before_first_use', 'do_first_use', 'do_before_second_use', 'do_before_second_use_2', 'do_second_use'] : ['temp_before_first_use', 'temp_first_use', 'temp_before_second_use', 'temp_before_second_use_2', 'temperature_second_use'];
  const out = []; for (const t of src) for (const r of S.data[t] || []) { const d = String(r.date || '').slice(0, 10); if (!ok(d)) continue; const v = f.map(k => num(r[k])).filter(x => x != null && x > 0); if (!v.length) continue; out.push({ d, o: v[0], c: v.at(-1), all: v, v: v[0], s: t === 'do_temp_drone' ? 'Drone' : 'MIS truck' }); }
  return out;
}
const pct = v => v == null ? null : v <= 1.5 ? v * 100 : v;
const hatchItems = () => (S.data.transfer_to_lake || []).map(r => ({ d: String(r.date_stocked || r.date_stocked_to_lake || '').slice(0, 10), v: pct(num(r.hatch_rate)) })).filter(x => ok(x.d) && x.v != null && x.v > 0 && x.v <= 100.5);
const survItems = kind => kind === 'term' ? terminalItems().map(x => ({ d: x.d, v: x.v * 100 })).filter(x => x.v >= 0 && x.v <= 130)
  : (S.data.day3_recounts || []).map(r => { const a = num(r.recount_pcs), b = num(r.in_fish_no); return { d: String(r.recount_date || '').slice(0, 10), v: a != null && b > 0 ? a / b * 100 : null }; }).filter(x => ok(x.d) && x.v != null && x.v >= 0 && x.v <= 130);

// One card with a metric picker. `which` limits the choices (AQUALAB: water quality and production; Statistics: spread of production measures).
export function candleCard(which = ['do', 'temp', 'hatch', 'surv3', 'survT'], title = 'Candlestick view: spread within each week') {
  const MET = {
    do: { t: 'Dissolved oxygen', u: 'mg/L', note: 'Drone and MIS truck checks: first reading of the period to the last, with the lowest and highest. Low oxygen is the one to watch.', low: true, pick: true },
    temp: { t: 'Water temperature', u: '°C', note: 'Drone and MIS truck checks: first reading of the period to the last, with the lowest and highest.', pick: true },
    hatch: { t: 'Hatch rate by batch', u: '%', note: 'Batches stocked in the week: the first batch to the last, with the best and worst batch. A long lower wick is an inconsistent week even when the average looks fine.', kpi: 'hatch', low: true },
    surv3: { t: 'Day-3 survival by recount', u: '%', note: 'Recounts done in the week: first to last, with the best and worst recount.' },
    survT: { t: 'Terminal survival by batch', u: '%', note: 'Batches transferred to the lake in the week: first to last, with the best and worst batch.', kpi: 'survival', low: true },
  };
  let met = which[0], weekly = true, src = ['do_temp_drone', 'do_temp_mis_truck'];
  const card = h('div', { class: 'card' }), out = h('div', {});
  const draw = () => {
    const M = MET[met], keep = weekly ? 16 : 30;
    const items = met === 'do' || met === 'temp' ? doTemp(met, src) : met === 'hatch' ? hatchItems() : survItems(met === 'surv3' ? 'd3' : 'term');
    const { keys, cs } = candles(items, weekly, keep), nz = cs.filter(Boolean).length;
    const sel = h('select', { 'aria-label': 'Measure', onchange: e => { met = e.target.value; draw(); } }, ...which.map(k => h('option', { value: k, selected: k === met }, MET[k].t)));
    const per = h('select', { 'aria-label': 'Period', onchange: e => { weekly = e.target.value === 'w'; draw(); } }, h('option', { value: 'w', selected: weekly }, 'Per week'), h('option', { value: 'd', selected: !weekly }, 'Per day'));
    const row = [sel, per]; if (M.pick) row.push(h('select', { 'aria-label': 'Source', onchange: e => { src = e.target.value === 'both' ? ['do_temp_drone', 'do_temp_mis_truck'] : [e.target.value]; draw(); } }, h('option', { value: 'both', selected: src.length === 2 }, 'Drone and MIS truck'), h('option', { value: 'do_temp_drone', selected: src[0] === 'do_temp_drone' && src.length === 1 }, 'Drone'), h('option', { value: 'do_temp_mis_truck', selected: src[0] === 'do_temp_mis_truck' && src.length === 1 }, 'MIS truck')));
    const tg = M.kpi && keys.length ? targetFor(M.kpi, keys.at(-1).slice(0, 7)) : null;
    clear(out); out.append(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:6px 0' }, ...row), h('p', { class: 'muted small' }, M.note));
    if (nz < 2) { out.append(h('p', { class: 'muted' }, `Not enough readings yet for ${M.t.toLowerCase()}: candles need at least two periods with records. Import or enter more data, then press Refresh.`)); return; }
    out.append(candleChart({ title: `${M.t}, ${weekly ? 'weekly' : 'daily'} candles`, name: M.t, labels: keys.map(k => lab(k, weekly)), candles: cs, yTitle: M.u === '%' ? M.t + ' (%)' : `${M.t} (${M.u})`, xTitle: weekly ? 'Week' : 'Day', target: tg, lowIsBad: !!M.low, maxLabels: weekly ? 16 : 15, fmt: v => v.toFixed(M.u === '%' ? 0 : 1), h: 270 }));
    const last = cs.filter(Boolean).at(-1), prev = cs.filter(Boolean).at(-2);
    out.append(h('p', { class: 'plain' }, `${weekly ? 'Latest week' : 'Latest day'} (${nz} ${weekly ? 'weeks' : 'days'} shown): started ${last.o.toFixed(1)}, ended ${last.c.toFixed(1)}, range ${last.l.toFixed(1)} to ${last.h.toFixed(1)} from ${last.n} reading${last.n === 1 ? '' : 's'}` + (prev ? `. The period before ended at ${prev.c.toFixed(1)} with a range of ${(prev.h - prev.l).toFixed(1)}.` : '.') + (tg != null && M.low && last.l < tg ? ` The lowest reading is below the ${tg.toFixed(0)}% target.` : '')));
  };
  const ld = loader('Loading readings'); card.append(h('h2', {}, title), h('p', { class: 'muted' }, 'Each candle is one period. The body runs from the first reading to the last, and the thin line shows the lowest and highest reading.'), out, ld);
  ensure(['do_temp_drone', 'do_temp_mis_truck', 'transfer_to_lake', 'salt_bath', 'day3_recounts'], -Infinity, true).catch(() => { }).then(() => { ld.remove(); draw(); });
  return card;
}

// Violin card: the shape of the readings inside each week, month or source. Same measures as the candle card.
export function shapeCard(which = ['hatch', 'surv3', 'survT', 'do', 'temp'], title = 'Shape of the readings: violin view') {
  const MET = { do: ['Dissolved oxygen', 'mg/L', true], temp: ['Water temperature', '°C'], hatch: ['Hatch rate by batch', '%', true, 'hatch'], surv3: ['Day-3 survival by recount', '%'], survT: ['Terminal survival by batch', '%', true, 'survival'] };
  let met = which[0], by = 'week', src = ['do_temp_drone', 'do_temp_mis_truck'];
  const card = h('div', { class: 'card' }), out = h('div', {});
  const draw = () => {
    const [name, unit, low, kpi] = MET[met], isDo = met === 'do' || met === 'temp';
    const raw = isDo ? doTemp(met, src).flatMap(it => it.all.map(v => ({ d: it.d, v, s: it.s }))) : met === 'hatch' ? hatchItems() : survItems(met === 'surv3' ? 'd3' : 'term');
    if (by === 'source' && !isDo) by = 'week';
    const key = it => by === 'week' ? monday(it.d) : by === 'month' ? it.d.slice(0, 7) : it.s, g = new Map(); for (const it of raw) (g.get(key(it)) || g.set(key(it), []).get(key(it))).push(it.v);
    const keys = [...g.keys()].sort().slice(by === 'source' ? 0 : by === 'week' ? -8 : -6), groups = keys.map(k => ({ vals: g.get(k) }));
    const lbl = k => by === 'week' ? lab(k, true) : by === 'month' ? D(k + '-01').toLocaleString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : k;
    const sel = h('select', { 'aria-label': 'Measure', onchange: e => { met = e.target.value; draw(); } }, ...which.map(k => h('option', { value: k, selected: k === met }, MET[k][0])));
    const gb = h('select', { 'aria-label': 'Group by', onchange: e => { by = e.target.value; draw(); } }, h('option', { value: 'week', selected: by === 'week' }, 'By week'), h('option', { value: 'month', selected: by === 'month' }, 'By month'), ...(isDo ? [h('option', { value: 'source', selected: by === 'source' }, 'By source (drone and MIS truck)')] : []));
    const row = [sel, gb]; if (isDo && by !== 'source') row.push(h('select', { 'aria-label': 'Source', onchange: e => { src = e.target.value === 'both' ? ['do_temp_drone', 'do_temp_mis_truck'] : [e.target.value]; draw(); } }, h('option', { value: 'both', selected: src.length === 2 }, 'Drone and MIS truck'), h('option', { value: 'do_temp_drone', selected: src.length === 1 && src[0] === 'do_temp_drone' }, 'Drone'), h('option', { value: 'do_temp_mis_truck', selected: src.length === 1 && src[0] === 'do_temp_mis_truck' }, 'MIS truck')));
    const tg = kpi && keys.length ? targetFor(kpi, (by === 'month' ? keys.at(-1) : keys.at(-1).slice(0, 7))) : null, ok2 = groups.filter(x => x.vals.length >= 8).length;
    clear(out); out.append(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:6px 0' }, ...row));
    if (ok2 < 2) { out.append(h('p', { class: 'muted' }, `Not enough readings yet for ${name.toLowerCase()}: a violin needs at least 8 readings in each of two groups. Import or enter more data, then press Refresh.`)); return; }
    out.append(violinChart({ title: `${name}: shape of the readings ${by === 'source' ? 'by source' : by === 'month' ? 'by month' : 'by week'}`, name, labels: keys.map(lbl), groups, yTitle: unit === '%' ? name + ' (%)' : `${name} (${unit})`, xTitle: by === 'source' ? 'Source' : by === 'month' ? 'Month' : 'Week', target: tg, lowIsBad: !!low && tg != null, colorBy: by === 'source', fmt: v => v.toFixed(unit === '%' ? 0 : 1), h: 270 }));
    const last = groups.filter(x => x.vals.length >= 8).at(-1).vals.slice().sort((a, b) => a - b), q = p => last[Math.round((last.length - 1) * p)];
    out.append(h('p', { class: 'plain' }, `Latest group: ${last.length} readings, middle half between ${q(0.25).toFixed(1)} and ${q(0.75).toFixed(1)}, lowest ${last[0].toFixed(1)}, highest ${last.at(-1).toFixed(1)}.` + (tg != null && low && last[0] < tg ? ` Some readings are below the ${tg.toFixed(0)}% target.` : '')));
  };
  const ld = loader('Loading readings'); card.append(h('h2', {}, title), h('p', { class: 'muted' }, 'Each shape shows how the readings in a week, month or source are spread. The wider the shape at a value, the more readings sit there. Two bulges mean two different kinds of result.'), out, ld);
  ensure(['do_temp_drone', 'do_temp_mis_truck', 'transfer_to_lake', 'salt_bath', 'day3_recounts'], -Infinity, true).catch(() => { }).then(() => { ld.remove(); draw(); });
  return card;
}
