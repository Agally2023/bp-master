// Presentation tab: the approved weekly reports shown as a slide show on screen, with a spoken (text-to-speech) walk-through in the style of a NotebookLM overview.
import { db } from '../db.js?v=202612121452';
import { pdfOf, markdownPack } from './nlm.js?v=202612121452';
import { rasterize } from '../rasterize.js?v=202612121452';
import { h, clear, toast, weekRange, fmtDate, download } from '../util.js?v=202612121452';
import { serviceOn, VOICES, voiceUrl, canRecord, startRecording, saveComment, loadComments } from '../media.js?v=202612121452';

const LS = { get: k => { try { return localStorage.getItem('bpm.pres.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('bpm.pres.' + k, v); } catch { } } };
const TTS = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let stopCurrent = null;   // tears down the player that is open (speech, listeners) when the tab or report changes

// ---- speaking text: abbreviations and symbols read the way a person would say them
export function say(t) {
  return String(t || '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d)\s*\/\s*(\d)/g, '$1 out of $2').replace(/(^|[\s(])-(?=\d)/g, '$1minus ').replace(/(^|[\s(])\+(?=\d)/g, '$1plus ').replace(/\bpts?\b/gi, 'points').replace(/→/g, ' to ').replace(/~/g, 'about ').replace(/×/g, ' times ').replace(/\(([^()]{1,28})\)/g, ' $1 ').replace(/;/g, ',')
    .replace(/\bRAS\s?(\d)/g, 'R A S $1').replace(/\bPNS\s?(\d)/g, 'P N S $1').replace(/\bABW\b/g, 'A B W').replace(/\bABP\b/g, 'A B P').replace(/\bSOPs?\b/g, 'S O Ps').replace(/\bGPD\b/g, 'G P D')
    .replace(/(\d)\s*%/g, '$1 percent').replace(/%/g, ' percent').replace(/\bpcs\b/gi, 'pieces').replace(/\bkgs?\b/gi, 'kilograms').replace(/g\s*\/\s*m(²|2)/gi, 'grams per square metre').replace(/\bg\b(?=\s*\))/g, 'grams')
    .replace(/(\d)\s*°\s*C/g, '$1 degrees Celsius').replace(/°C/g, ' degrees Celsius').replace(/\bvs\.?\s/gi, 'versus ').replace(/\be\.g\.\s?/gi, 'for example, ').replace(/\bi\.e\.\s?/gi, 'that is, ')
    .replace(/≥/g, ' at least ').replace(/≤/g, ' at most ').replace(/\s[–—-]\s/g, ', ').replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2').replace(/\bwk\s?(\d+)/gi, 'week $1').replace(/\bM\s?pcs\b/g, 'million pieces')
    .replace(/[•·▪]/g, ',').replace(/[()]/g, ' ').replace(/\s+,/g, ',').replace(/\s*,\s*,/g, ',').replace(/\s+/g, ' ').trim();
}
const splitSentences = t => { const parts = String(t).split(/(?<=[.!?])\s+(?=[A-Z])/).map(x => x.trim()).filter(Boolean), out = []; for (const p of parts) { const l = out[out.length - 1]; if (l && l.length + p.length < 300) out[out.length - 1] = l + ' ' + p; else out.push(p); } return out.flatMap(x => x.length < 420 ? [x] : x.split(/,\s+(?=\w)/).reduce((a, q) => { const l = a[a.length - 1]; if (l && l.length + q.length < 300) a[a.length - 1] = l + ', ' + q; else a.push(q); return a; }, [])); };   // whole sentences stay in one breath, so numbers and percentages are not cut up
const OPEN = ['Let\'s start with', 'Next, we have', 'Moving on to', 'Now let\'s look at', 'Turning to', 'Then there is', 'Let\'s take a look at', 'After that, we have'];
// Spoken script of a slide: a short lead-in with the title, then the comment lines.
export function script(slide, i, n) {
  const open = i === 0 ? 'Let\'s start with' : i === n - 1 && n > 2 ? 'And finally,' : OPEN[(i * 3 + 1) % OPEN.length];
  const out = [{ text: `${open} ${slide.title.replace(/\s*\(.*?\)\s*/g, ' ').replace(/:\s*/g, ', ')}.`, lead: true }];
  if (slide.photos) out.push({ text: 'Photos from this week\'s audits.' });
  else if (!slide.lines.length) out.push({ text: 'The chart shows how the numbers moved over recent weeks.' });
  else slide.lines.forEach((l, li) => splitSentences(l).forEach((t, k) => out.push({ text: t, li, first: k === 0 })));
  // spoken explanation only (never written on the slide): the main point of the chart in two sentences, then one line on why the audit matters
  if (!slide.photos) {
    const ins = (slide.ins || (slide.node ? insights(slide.node) : [])).filter(x => x.svg).slice(0, 1);
    for (const x of ins) { const sent = x.text.match(/[^.]+\.(\s|$)/g) || [x.text], part = (slide.auto ? sent.slice(2) : sent.slice(0, 2)).join('').trim(); if (part) out.push({ ...x, text: part }); }   // slides with generated comments already state the latest and best/weakest, so only the trend note is added
    const sg = slide.strat; if (sg) { const t = sg.tg; out.push({ text: sg.obj.replace(/\.$/, '') + (t && t.ok === false ? `, which matters because ${t.label.toLowerCase()} is ${fmtT(t.a, t.kind)} against the ${fmtT(t.t, t.kind)} target.` : '.') }); }
  }
  return out.map(o => ({ ...o, say: o.say || say(o.text) })).filter(o => o.say);
}

// ---- insights: read the slide's own charts and tables, say what the data shows (latest, change, best and worst) and point at the bars or points
const numOf = t => { const m = String(t).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
export function insights(node) {
  const out = [];
  [...node.querySelectorAll('svg.chart')].slice(0, 2).forEach(svg => {
    const marks = [...svg.querySelectorAll('rect[rx="2"],circle')].map(m => { const t = m.querySelector('title')?.textContent || ''; const k = t.indexOf(' · '), c = t.lastIndexOf(': '); return k > 0 && c > k ? { m, ser: t.slice(0, k), lab: t.slice(k + 3, c), val: t.slice(c + 2), v: numOf(t.slice(c + 2)) } : null; }).filter(x => x && x.v != null);
    if (!marks.length) return;
    const first = marks[0].ser, pts = marks.filter(x => x.ser === first); if (pts.length < 3) return;
    const title = (svg.getAttribute('aria-label') || '').replace(/^chart$/i, ''), last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const lowerBetter = /non-?conform|fail|late|variance|mortality|prevalence|hours|days|dirty|loss|error|mixed/i.test(title + ' ' + first);
    const mx = pts.reduce((a, b) => b.v > a.v ? b : a), mn = pts.reduce((a, b) => b.v < a.v ? b : a), hi = lowerBetter ? mn : mx, lo = lowerBetter ? mx : mn, avg = pts.reduce((a, b) => a + b.v, 0) / pts.length;
    const dir = last.v > prev.v ? 'up from' : last.v < prev.v ? 'down from' : 'level with';
    const parts = [`${title ? 'On the chart ' + title + ', ' : 'On this chart, '}${first} stands at ${last.val} in ${last.lab}, ${dir} ${prev.val} in ${prev.lab}.`];
    if (hi !== lo) parts.push(`The best point is ${hi.val} in ${hi.lab}, and the weakest is ${lo.val} in ${lo.lab}.`);
    if (pts.length >= 4) { const lastN = pts.slice(-3), rising = lastN[2].v > lastN[1].v && lastN[1].v > lastN[0].v, falling = lastN[2].v < lastN[1].v && lastN[1].v < lastN[0].v; if (rising) parts.push(lowerBetter ? 'That is three rises in a row, so it needs attention.' : 'That is three increases in a row.'); else if (falling) parts.push(lowerBetter ? 'That is three falls in a row, which is an improvement.' : 'That is three falls in a row, so it needs attention.'); else if (last.v > avg * 1.1) parts.push('The latest value is well above the average of the period.'); else if (last.v < avg * 0.9) parts.push('The latest value is below the average of the period.'); }
    const better = last.v === prev.v ? 0 : (last.v > prev.v) === !lowerBetter ? 1 : -1;
    const arrow = last.v > prev.v ? 'up' : last.v < prev.v ? 'down' : 'level';
    const short = [`${first} is ${last.val} in ${last.lab}${arrow === 'level' ? ', unchanged' : `, ${arrow} from ${prev.val}`}.`]; if (hi !== lo) short.push(`Best ${hi.val} (${hi.lab}); weakest ${lo.val} (${lo.lab}).`);
    out.push({ short, better, series: first, chartTitle: title, text: parts.join(' '), ins: true, svg, marks: pts.filter(x => x === last || x === hi || x === lo).map(x => x.m), lastM: last.m });
  });
  [...node.querySelectorAll('table.t')].slice(0, 1).forEach(t => { const rows = [...t.querySelectorAll('tbody tr')].filter(r => !/no data|no records/i.test(r.textContent)); if (rows.length) out.push({ short: [`${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} recorded for the week.`], better: 0, text: `The table lists ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} for the week.`, ins: true, svg: null, marks: [] }); });
  return out;
}

// ---- strategy: what each audit is for, which company target it protects, and how the week stands against it
const STRAT = {
  workstation: ['Keep the incubation workstation clean and compliant so eggs and fry stay disease-free.', 'hatch'], ws_frequency: ['Find which incubation and staff repeat workstation faults.', 'hatch'],
  biosecurity: ['Stop pathogens entering incubation: footbaths, hand hygiene, disinfection.', 'hatch'], parasitology: ['Detect parasites early to protect fish health and survival.', 'hatch'],
  ras_water: ['Keep RAS water volume right so parasite prevalence stays low.', 'hatch'], eggs: ['Separate eggs by stage so only good eggs go to incubation.', 'hatch'],
  day3: ['Confirm each hapa meets the 97% three-day survival standard.', 'pond'], stocking: ['Make sure the fry counts stocked match the plan.', 'ponds'], transfers: ['Move fry from incubation to ponds with the least stress.', 'pond'],
  flipping: ['Complete pond flipping on plan so ponds are ready for stocking.', 'ponds'], days_late: ['Show which ponds are late, and by how many days.', 'ponds'], prep_scoring: ['Score pond preparation so ponds support survival.', 'nursery'],
  bottom_rope: ['Keep bottom ropes in standard so hapas hold fry safely.', 'nursery'], rope_analysis: ['Find the bottom rope metrics that fail most.', 'nursery'], sinkers: ['Keep sinkers at the standard so ropes hold hapas down.', 'nursery'],
  hapa_exchange: ['Exchange hapas on schedule to keep water flowing. Nursery exchange has stayed at 96 to 100%, with no significant effect on survival.', 'nursery'], dyke: ['Collect dirty hapas quickly so they are washed and reused.', 'nursery'], hapa_wash: ['Wash, dispatch and install hapas to plan.', 'nursery'],
  brood_density: ['Keep broodstock at the right density and sex ratio for egg output.', 'eggs'], sr_efficiency: ['Make sure enough fry convert to males.', 'nursery'], sr_feed: ['Feed the hormone feed correctly through sex reversal.', 'nursery'],
};
const TG = {   // company target each audit protects: label, weekly report field, target field, kind
  hatch: ['Hatch rate', 'hatch', 'hatchT', 'pct'], eggs: ['Egg output', 'kg', 'kgT', 'kg'], ponds: ['Fry stocked to ponds', 'pond', 'pondT', 'pcs'], pond: ['Pond survival (3-day)', 'surv', 'survT', 'pct'],
  nursery: ['Fingerling survival', 'surv', 'survT', 'pct'], lake: ['Stock to lake', 'lake', 'lakeT', 'pcs'],
};
const fmtT = (v, k) => v == null ? '–' : k === 'pct' ? (v * 100).toFixed(1) + '%' : k === 'kg' ? v.toFixed(0) + ' kg' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.round(v).toLocaleString('en-GB');
export function targetStatus(tg, rows, w) {
  const d = TG[tg]; if (!d || !rows?.length) return null; const cur = rows.filter(r => r.week != null && r.week <= w && r[d[1]] != null).pop() || null; if (!cur) return null;
  const a = cur[d[1]], t = cur[d[2]], gap = t != null ? a - t : null, ok = gap == null ? null : gap >= 0;
  return { label: d[0], week: cur.week, a, t, ok, text: `${d[0]}, week ${cur.week}: ${fmtT(a, d[3])}` + (t != null ? ` against ${fmtT(t, d[3])} target, ${ok ? 'on target' : 'below target'}.` : '.'), series: rows.filter(r => r.week != null && r.week <= w && r[d[1]] != null).slice(-12).map(r => ({ week: r.week, a: r[d[1]], t: r[d[2]] })), kind: d[3], field: d };
}
// add short data comments to slides that have none, and a strategy strip (objective, target, focus) to every slide that has a comment box
export function enrich(slides, ctx = {}) {
  for (const sl of slides) {
    if (sl.photos || sl.enriched) continue; const box = sl.node?.querySelector('.sbox'); if (!box) continue; sl.enriched = true;
    const ins = insights(sl.node); sl.ins = ins;
    if (!sl.lines.length && ins.length) { sl.lines = ins.flatMap((i, k) => k === 0 ? i.short : i.short.slice(0, 1)).slice(0, 3); sl.auto = true; const ul = box.querySelector('ul'); if (ul) ul.replaceChildren(...sl.lines.map(l => h('li', {}, l))); }
    const st = STRAT[sl.key]; if (!st) continue;
    const tgs = targetStatus(st[1], ctx.weekly, ctx.w), score = ins.reduce((a, i) => a + i.better, 0);
    const focus = score < 0 ? 'Find the cause and correct it before the next audit.' : score > 0 ? 'Keep the practice and share what works.' : tgs && tgs.ok === false ? 'Close the gap to target: audit daily and fix repeat faults.' : 'Keep auditing and record every day.';
    sl.strat = { obj: st[0], tg: tgs, tgKey: st[1], focus, trend: score };
  }
}
// small weekly chart of a company target against its target value (opened by clicking the Target row)
export function targetChart(tg) {
  const NS = 'http://www.w3.org/2000/svg', el = (n, a = {}, t) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (t != null) e.textContent = t; return e; };
  const W = 900, H = 400, m = { l: 70, r: 20, t: 20, b: 46 }, ser = tg.series, max = Math.max(...ser.flatMap(x => [x.a, x.t ?? 0])) * 1.12 || 1, bw = (W - m.l - m.r) / ser.length, y = v => H - m.b - v / max * (H - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': tg.label });
  for (let i = 0; i <= 4; i++) { const v = max * i / 4; svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: '#e1e8e2' }), el('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end', fill: '#555', 'font-size': 12 }, fmtT(v, tg.kind))); }
  ser.forEach((x, i) => { const bad = x.t != null && x.a < x.t; const r = el('rect', { x: m.l + i * bw + bw * 0.18, y: y(x.a), width: bw * 0.64, height: H - m.b - y(x.a), fill: bad ? '#d98b3a' : '#2e9b57', rx: 2 }); r.append(el('title', {}, `${tg.label} · wk ${x.week}: ${fmtT(x.a, tg.kind)}` + (x.t != null ? ` (target ${fmtT(x.t, tg.kind)})` : ''))); svg.append(r, el('text', { x: m.l + i * bw + bw / 2, y: H - m.b + 18, 'text-anchor': 'middle', fill: '#444', 'font-size': 12 }, 'wk ' + x.week)); });
  const pts = ser.filter(x => x.t != null); if (pts.length > 1) svg.append(el('path', { d: 'M' + ser.map((x, i) => x.t == null ? null : `${m.l + i * bw + bw / 2},${y(x.t)}`).filter(Boolean).join('L'), fill: 'none', stroke: '#D7263D', 'stroke-width': 2.4, 'stroke-dasharray': '6 4' }));
  return svg;
}

// ---- voice
function pickVoice(voices, name) {
  const en = voices.filter(v => /^en/i.test(v.lang)); if (!en.length) return voices[0] || null;
  const byName = name && en.find(v => v.name === name); if (byName) return byName;
  const score = v => (/natural|neural|online/i.test(v.name) ? 50 : 0) + (/google uk english female|google us english/i.test(v.name) ? 30 : 0) + (/samantha|serena|karen|moira|ava|allison|daniel|libby|sonia|aria|jenny/i.test(v.name) ? 25 : 0) + (/en-(GB|US|KE|ZA|AU)/i.test(v.lang) ? 5 : 0) + (v.localService ? 0 : 3) - (/espeak|compact/i.test(v.name) ? 40 : 0);
  return en.slice().sort((a, b) => score(b) - score(a))[0];
}

// the introductory and closing slides follow the Victory Farms PowerPoint title slide: lake photo, white logo top right, title block on the right (also used for the MP4 video)
export function titleSlides(y, w) {
  const r = weekRange(y, w), sunD = new Date(r.sunIso + 'T00:00:00'), dmy = `${String(sunD.getDate()).padStart(2, '0')}/${String(sunD.getMonth() + 1).padStart(2, '0')}/${sunD.getFullYear()}`;
  const vf = (l1, l2, l3) => h('div', { class: 'slide pcover vfcover' }, h('img', { class: 'vfbg', src: 'assets/vf-cover.jpg', alt: '' }), h('img', { class: 'vflogo', src: 'assets/vf-logo-white.png', alt: 'Victory Farms' }), h('div', { class: 'vftitle' }, h('div', {}, l1), h('div', {}, l2)), h('div', { class: 'vfdate' }, l3));
  return { cover: vf('Aqua Best Practice Department', `Week ${w} Report`, dmy), closing: vf('Thank you', `End of the Week ${w} Report`, `${fmtDate(r.monIso)} to ${fmtDate(r.sunIso)}`) };
}

function player(deck, host) {
  const slides = [{ cover: true, title: 'Aqua Best Practice weekly report', lines: [], photos: false }, ...deck.slides, { closing: true, title: 'Thank you', lines: [], photos: false }];
  const y = deck.report.iso_year, w = deck.report.iso_week, r = weekRange(y, w);
  const dateTxt = `${fmtDate(r.monIso)} to ${fmtDate(r.sunIso)}`;
  const { cover: coverNode, closing: closeNode } = titleSlides(y, w);
  slides[0].node = coverNode; slides[slides.length - 1].node = closeNode;
  const n = slides.length, content = deck.slides.length;
  slides.forEach((s, i) => {
    if (s.cover) s.script = [{ text: `Welcome. This is the Aqua Best Practice report for week ${w}, ${dateTxt}.`, lead: true }, { text: `${content} short topic${content === 1 ? '' : 's'} follow.` }];
    else if (s.closing) s.script = [{ text: `That is the end of the week ${w} report. Thank you.`, lead: true }];
    else s.script = script(s, i - 1, content);
    s.script = s.script.map(o => ({ ...o, say: o.say || say(o.text) }));
  });

  let comments = {}, curAudio = null, rec = null, srvWarned = false, silentWarned = false, idx = 0, playing = false, auto = LS.get('auto') !== '0', caps = LS.get('caps') !== '0', rate = +(LS.get('rate') || 1), voices = [], voiceName = LS.get('voice') || (serviceOn() ? 'srv:en-GB-SoniaNeural' : ''), tok = 0, lineNo = 0, timer = null;
  const frame = h('div', { class: 'pframe' }), slot = h('div', { class: 'pslot' }); frame.append(slot);
  const cap = h('div', { class: 'pcap2' }), bar = h('div', { class: 'pbar' }), fill = h('div', { class: 'pfill' }); bar.append(fill);
  const stage = h('div', { class: 'pstage' }, frame, cap);
  const list = h('div', { class: 'pchap' });
  const count = h('span', { class: 'pcount' });
  const btn = (txt, title, fn, cls = '') => h('button', { class: 'pbtn ' + cls, type: 'button', title, 'aria-label': title, onclick: fn }, txt);
  const playBtn = btn('▶', 'Play narration (space)', () => toggle(), 'pplay'), prevBtn = btn('⏮', 'Previous slide (←)', () => go(idx - 1, true)), nextBtn = btn('⏭', 'Next slide (→)', () => go(idx + 1, true));
  const rateSel = h('select', { 'aria-label': 'Speaking speed', title: 'Speaking speed', onchange: () => { rate = +rateSel.value; LS.set('rate', rate); if (playing) speak(); } }, [[0.85, 'Slower'], [1, 'Normal pace'], [1.15, 'Brisk'], [1.3, 'Fast']].map(([v, l]) => h('option', { value: v, selected: v === rate }, l)));
  const voiceSel = h('select', { 'aria-label': 'Voice', title: 'Voice', onchange: () => { voiceName = voiceSel.value; LS.set('voice', voiceName); if (playing) speak(); } });
  const autoCk = h('input', { type: 'checkbox', checked: auto, onchange: () => { auto = autoCk.checked; LS.set('auto', auto ? '1' : '0'); } });
  const capCk = h('input', { type: 'checkbox', checked: caps, onchange: () => { caps = capCk.checked; LS.set('caps', caps ? '1' : '0'); cap.hidden = !caps; ccBtn.classList.toggle('off', !caps); } });
  const ccBtn = btn('CC', 'Captions on or off (C)', () => { capCk.checked = !capCk.checked; capCk.onchange(); }, 'wide'), testBtn = h('button', { class: 'pbtn wide', type: 'button', title: 'Play a short test sentence to check the sound', onclick: () => testVoice() }, '🔊 Test voice'), expBtn = btn('⤢', 'Expand the screen', () => host.classList.toggle('pwide') || fit(), 'pexp'), fsBtn = btn('⛶', 'Full screen, landscape (F)', () => fullscreen(), 'pfs');
  const recBtn = h('button', { class: 'pbtn wide', type: 'button', hidden: true, title: 'Record your own voice comment for this slide (used when the slide has no written comment)', onclick: () => toggleRec() }, '🎙 Voice comment'), delBtn = h('button', { class: 'pbtn wide', type: 'button', hidden: true, title: 'Remove the voice comment of this slide', onclick: () => removeRec() }, '🗑 Remove voice');
  const controls = h('div', { class: 'pctl' }, prevBtn, playBtn, nextBtn, ccBtn, count, h('span', { class: 'sp' }), (TTS || serviceOn()) ? [h('label', { class: 'pck' }, autoCk, ' Auto-advance'), h('label', { class: 'pck' }, capCk, ' Captions'), voiceSel, rateSel, testBtn, recBtn, delBtn] : h('span', { class: 'muted' }, 'This browser has no speech voice; slides advance on a timer.'), expBtn, fsBtn);
  // download: slide PDF, narration script, captions file, NotebookLM source text, and the MP4 maker below
  const dlMsg = h('span', { class: 'pdlmsg' });
  const dlItem = (label, fn) => { const b = h('button', { class: 'pdli', type: 'button', onclick: async () => { const t = b.textContent; b.disabled = true; try { await fn(m => { b.textContent = m; }); } catch (e) { console.error(e); toast('Download failed: ' + e.message, true); } b.textContent = t; b.disabled = false; } }, label); return b; };
  const base = `VF_BP_Week_${w}_${y}`, scriptLines = () => slides.flatMap((sl, i) => [`Slide ${i + 1}: ${sl.cover ? 'Overview' : sl.title}`, ...sl.script.map(o => o.text), '']);
  const srtT = ms => { const t = Math.max(0, Math.round(ms)), p = (n, k = 2) => String(n).padStart(k, '0'); return `${p(Math.floor(t / 3600000))}:${p(Math.floor(t / 60000) % 60)}:${p(Math.floor(t / 1000) % 60)},${p(t % 1000, 3)}`; };
  const srt = () => { let t = 0, k = 1, o = []; for (const sl of slides) for (const l of sl.script) { const d = Math.max(2200, l.say.length * 62 / rate); o.push(`${k++}\n${srtT(t)} --> ${srtT(t + d)}\n${l.text}\n`); t += d + 250; } return o.join('\n'); };
  const menu = h('div', { class: 'pmenu', hidden: true },
    dlItem('Slides as PDF', async set => { const jp = []; for (let i = 0; i < deck.slides.length; i++) { set(`Slide ${i + 1} of ${deck.slides.length}…`); jp.push(new Uint8Array(await (await rasterize(deck.slides[i].node, 'full')).arrayBuffer())); } download(base + '_slides.pdf', pdfOf(jp)); }),
    dlItem('Narration script (.txt)', async () => download(base + '_narration.txt', new Blob([scriptLines().join('\n')], { type: 'text/plain' }))),
    dlItem('Captions (.srt)', async () => download(base + '.srt', new Blob([srt()], { type: 'application/x-subrip' }))),
    dlItem('Source text for NotebookLM (.md)', async () => download(base + '_source.md', new Blob([markdownPack(deck, deck.report)], { type: 'text/markdown' }))),
    dlItem('Video (MP4): make or download…', async () => { menu.hidden = true; document.getElementById('pvids')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  const dlBtn = h('button', { class: 'pbtn wide', type: 'button', title: 'Download the presentation', onclick: ev => { ev.stopPropagation(); menu.hidden = !menu.hidden; } }, '⬇ Download');
  document.addEventListener('click', () => { menu.hidden = true; });
  const dlWrap = h('span', { class: 'pdl' }, dlBtn, menu);
  controls.insertBefore(dlWrap, expBtn);
  const hint = h('div', { class: 'phint' }, 'Space: play or pause · ← → change slide · F: full screen · Esc: exit');
  host.append(h('div', { class: 'pwrap' }, h('div', { class: 'pmain' }, stage, bar, controls, hint), h('aside', { class: 'pside' }, h('h4', {}, 'Slides'), list)));
  cap.hidden = !caps; ccBtn.classList.toggle('off', !caps);

  slides.forEach((s, i) => list.append(h('button', { class: 'pch', type: 'button', onclick: () => go(i, true) }, h('span', { class: 'pn' }, i + 1), h('span', {}, s.cover ? `Week ${w} overview` : s.title))));

  function setCap(text, charIdx) {   // caption strip: the sentence being spoken, with the current word highlighted
    cap.textContent = '';
    if (charIdx == null || charIdx < 0) { cap.textContent = text; return; }
    const m = /\S+/g; let hit = null, x; while ((x = m.exec(text))) { if (charIdx >= x.index && charIdx < x.index + x[0].length) { hit = x; break; } }
    if (!hit) { cap.textContent = text; return; }
    cap.append(text.slice(0, hit.index), h('mark', {}, hit[0]), text.slice(hit.index + hit[0].length));
  }
  // motion: charts draw themselves, bars grow, rows and bullets come in one after another (bullets follow the narration while it plays)
  let bullets = [];
  function animate(node) {
    node.classList.remove('anim'); void node.offsetWidth; node.classList.add('anim');
    node.querySelectorAll('svg.chart path[fill="none"]').forEach((p, i) => { p.setAttribute('pathLength', '1'); p.style.animationDelay = (0.4 + i * 0.25) + 's'; p.classList.add('pdraw'); });
    node.querySelectorAll('svg.chart rect[rx="2"]').forEach((r, i) => { r.style.animationDelay = (0.35 + Math.min(i, 40) * 0.03) + 's'; r.classList.add('pgrow'); });
    node.querySelectorAll('svg.chart circle').forEach((c, i) => { c.style.animationDelay = (0.9 + Math.min(i, 60) * 0.02) + 's'; c.classList.add('ppop'); });
    node.querySelectorAll('table.t tbody tr').forEach((r, i) => { r.style.animationDelay = (0.4 + Math.min(i, 14) * 0.07) + 's'; r.classList.add('prow'); });
    node.querySelectorAll('.slot img').forEach(im => im.classList.add('pkb'));
    bullets = [...node.querySelectorAll('.sbox li')];
    if (playing) bullets.forEach(b => b.classList.add('phide')); else bullets.forEach((b, i) => { b.style.animationDelay = (0.7 + i * 0.6) + 's'; b.classList.add('pin'); });
  }
  let hlSvg = null;
  function highlight(line) {
    if (hlSvg) { hlSvg.querySelectorAll('.phl,.pdim').forEach(e => e.classList.remove('phl', 'pdim')); hlSvg = null; }
    cap.classList.toggle('ins', !!line.ins); slot.querySelectorAll('.pst.pon').forEach(e => e.classList.remove('pon')); if (line.strat) [...slot.querySelectorAll('.pst')].find(e => e.firstChild?.textContent === line.strat)?.classList.add('pon');
    if (line.ins && line.svg && line.marks?.length) { hlSvg = line.svg; line.svg.querySelectorAll('rect[rx="2"],circle').forEach(m => m.classList.add('pdim')); line.marks.forEach(m => { m.classList.remove('pdim'); m.classList.add('phl'); }); }
  }
  const reveal = k => { for (let i = 0; i <= k && i < bullets.length; i++) { const b = bullets[i]; if (b.classList.contains('phide')) { b.classList.remove('phide'); b.classList.add('pin'); b.style.animationDelay = '0s'; } } };
  function fit() { const k = frame.clientWidth / 1280; slot.style.transform = `scale(${k})`; frame.style.height = (720 * k) + 'px'; }
  // interactive figures: hover a bar or point for its value; click any chart or table to open it large (narration pauses); Esc or click to close
  const tip = h('div', { class: 'ptip', hidden: true }); frame.append(tip);
  const tipOn = e => { const t = e.target.closest?.('rect[rx="2"],circle'), txt = t?.querySelector('title')?.textContent; if (!txt) { tip.hidden = true; return; } const f = frame.getBoundingClientRect(); tip.textContent = txt; tip.hidden = false; tip.style.left = Math.min(f.width - 150, Math.max(4, e.clientX - f.left + 12)) + 'px'; tip.style.top = Math.max(4, e.clientY - f.top - 34) + 'px'; };
  frame.addEventListener('mousemove', tipOn); frame.addEventListener('mouseleave', () => { tip.hidden = true; });
  let focus = null;
  const closeFocus = () => { focus?.remove(); focus = null; };
  frame.addEventListener('click', e => {
    if (focus) return;
    const tgRow = e.target.closest?.('.pst.ptg'), tg = tgRow && slides[idx].strat?.tg;
    const t = tgRow ? (tg && tg.series.length > 1 ? tgRow : null) : e.target.closest?.('svg.chart, table.t'); if (!t || !slot.contains(t)) return;
    if (playing) setPlaying(false);
    const src = tgRow ? h('div', {}, h('h3', { style: 'margin:0 0 6px;color:#0e812e' }, `${tg.label}: weekly against target`), h('div', { class: 'muted small', style: 'margin-bottom:6px' }, tg.text), targetChart(tg)) : t.matches('svg.chart') ? (t.parentElement?.contains(slot) ? t : t.parentElement) : t, big = src.cloneNode(true);
    big.querySelectorAll('.pdraw,.pgrow,.ppop,.prow').forEach(x => { x.style.animation = 'none'; });
    focus = h('div', { class: 'pfocus', onclick: ev => { if (ev.target === focus || ev.target.closest('.pfx')) closeFocus(); } }, h('button', { class: 'pfx', type: 'button', 'aria-label': 'Close' }, '✕ Close'), h('div', { class: 'pfbody' }, big), h('div', { class: 'pfhint' }, (tgRow || t.matches('svg.chart')) ? 'Hover a bar or point to read its value · click outside or Esc to close' : 'Scroll the table · click outside or Esc to close'));
    focus.addEventListener('mousemove', ev => { const m = ev.target.closest?.('rect[rx="2"],circle'), txt = m?.querySelector('title')?.textContent; if (!txt) { tip.hidden = true; return; } const f = frame.getBoundingClientRect(); tip.textContent = txt; tip.hidden = false; tip.style.left = Math.min(f.width - 150, Math.max(4, ev.clientX - f.left + 12)) + 'px'; tip.style.top = Math.max(4, ev.clientY - f.top - 34) + 'px'; });
    frame.append(focus);
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null; ro?.observe(frame);
  function show() {
    const s = slides[idx]; slot.replaceChildren(s.node); fit(); animate(s.node);
    updRec(); fill.style.width = ((idx + 1) / n * 100) + '%'; count.textContent = `${idx + 1} / ${n}`; setCap(s.script[0]?.text || '', null);
    [...list.children].forEach((b, i) => { b.classList.toggle('on', i === idx); if (i === idx) b.scrollIntoView?.({ block: 'nearest' }); });
  }
  function go(i, user) { if (i < 0 || i >= n) { if (i >= n) { setPlaying(false); } return; } closeFocus(); cancelSpeech(); highlight({}); idx = i; lineNo = 0; show(); if (playing) speak(); else if (user) { /* stays paused */ } }
  function cancelSpeech() { tok++; clearTimeout(timer); try { curAudio?.pause(); } catch { } if (TTS) speechSynthesis.cancel(); }
  function setPlaying(on) { playing = on; if (!on) bullets.forEach(b => { b.classList.remove('phide'); b.classList.add('pin'); b.style.animationDelay = '0s'; }); playBtn.textContent = on ? '⏸' : '▶'; playBtn.title = on ? 'Pause narration (space)' : 'Play narration (space)'; if (!on) cancelSpeech(); }
  function toggle() { if (playing) { setPlaying(false); return; } if (idx >= n - 1 && lineNo >= slides[idx].script.length) { idx = 0; lineNo = 0; show(); } setPlaying(true); speak(); }
  function next() { if (idx < n - 1) { idx++; lineNo = 0; show(); if (auto) speak(); else setPlaying(false); } else setPlaying(false); }
  function speak() {
    const my = ++tok; clearTimeout(timer); if (TTS) speechSynthesis.cancel();
    const s = slides[idx], voice = TTS ? pickVoice(voices, voiceName) : null;
    if (lineNo === 0) bullets.forEach(b => { b.classList.remove('pin'); b.classList.add('phide'); b.style.animationDelay = '0s'; });
    const step = () => {
      if (my !== tok) return;
      if (lineNo >= s.script.length) { lineNo = s.script.length; timer = setTimeout(() => { if (my === tok) next(); }, (TTS || (voiceName.startsWith('srv:') && serviceOn())) ? 900 : 0); return; }
      const line = s.script[lineNo]; setCap(line.text, null); if (line.li != null) reveal(line.li); highlight(line);
      const vc = s.key && !s.lines.length && lineNo === 1 && comments[s.key];   // a recorded voice comment replaces the filler line of a slide that has no written comment
      const sv = vc || (voiceName.startsWith('srv:') && serviceOn());
      if (!TTS && !sv) { timer = setTimeout(() => { if (my !== tok) return; lineNo++; step(); }, Math.max(3500, line.text.length * 70)); return; }   // no voice at all on this device: captions only
      const hasVc = s.key && !s.lines.length && comments[s.key], joinSay = arr => arr.map(o => /[.!?;:]$/.test(o.say) ? o.say : o.say + '.').join(' '), full = joinSay(s.script.slice(lineNo));
      if (sv && !hasVc && full.length <= 4400) {   // the whole slide is one recording: no gaps between sentences; captions and bullets follow the sound
        const base = lineNo, rest = s.script.slice(base), tot = rest.reduce((a, o) => a + o.say.length + 1, 0); let acc = 0; const cum = rest.map(o => (acc += o.say.length + 1) / tot);
        let ended = false; const fin = () => { if (ended || my !== tok) return; ended = true; lineNo = s.script.length; timer = setTimeout(step, 450); };
        const bad = e => { if (my !== tok || ended) return; ended = true; console.warn('natural voice failed', e); if (!srvWarned) { srvWarned = true; toast('The natural voice could not play (' + (e?.message || 'blocked') + '). Using this device\'s voice instead.', true); } voiceName = ''; voiceSel.value = ''; speak(); };
        Promise.resolve(voiceUrl(full, voiceName.slice(4), rate)).then(url => {
          if (my !== tok) return; const a = new Audio(url); curAudio = a; let k = 0;
          a.ontimeupdate = () => { if (my !== tok || !a.duration) return; const fr = a.currentTime / a.duration; let j = 0; while (j < cum.length - 1 && fr >= cum[j]) j++; if (j !== k) { k = j; lineNo = base + k; const l = s.script[lineNo]; setCap(l.text, null); if (l.li != null) reveal(l.li); highlight(l); } };
          a.onended = fin; a.onerror = () => bad(new Error('audio error')); const pr = a.play(); pr?.catch?.(bad);
        }).catch(bad);
        const ns = slides[idx + 1]; if (ns?.script) voiceUrl(joinSay(ns.script), voiceName.slice(4), rate).catch(() => { });   // the next slide is recorded while this one plays
        timer = setTimeout(() => { if (my === tok && !ended) { try { curAudio?.pause(); } catch { } fin(); } }, 240000); return;
      }
      if (sv) {
        let moved0 = false; const next0 = () => { if (moved0 || my !== tok) return; moved0 = true; lineNo++; timer = setTimeout(step, line.lead ? 300 : 110); };
        const fail = e => { if (my !== tok || moved0) return; console.warn('natural voice failed', e); if (vc) return next0(); if (!srvWarned) { srvWarned = true; toast('The natural voice could not play (' + (e?.message || 'blocked') + '). Using this device\'s voice instead.', true); } voiceName = ''; voiceSel.value = ''; speak(); };
        if (vc) setCap('Voice comment', null); const src = vc ? vc.url : voiceUrl(line.say, voiceName.slice(4), rate * (line.lead ? 0.97 : 1));
        Promise.resolve(src).then(url => { if (my !== tok) return; const a = new Audio(url); curAudio = a; a.onended = next0; a.onerror = () => fail(new Error('audio error')); const pr = a.play(); pr?.catch?.(fail); }).catch(fail);
        const nl = s.script[lineNo + 1]; if (!vc && nl) voiceUrl(nl.say, voiceName.slice(4), rate).catch(() => { });   // fetch the next sentence while this one plays
        timer = setTimeout(() => { if (my === tok && !moved0) { try { curAudio?.pause(); } catch { } next0(); } }, 90000); return;
      }
      const u = new SpeechSynthesisUtterance(line.say); if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = Math.max(0.5, Math.min(2, rate * (line.lead ? 0.96 : 1))); u.pitch = line.lead ? 1.06 : 1; u.volume = 1;
      let moved = false, heard = false; if (!silentWarned) setTimeout(() => { if (my === tok && !heard && !moved && !silentWarned) { silentWarned = true; toast('The voice has not started. Use the Test voice button, check the volume and that the tab is not muted.', true); } }, 3500);
      const done = () => { if (moved || my !== tok) return; moved = true; lineNo++; timer = setTimeout(step, line.lead ? 300 : 110); };   // short breath between sentences
      u.onstart = () => { heard = true; };
      u.onboundary = e => { if (e.name && e.name !== 'word') return; const spoken = line.say.slice(0, e.charIndex).split(/\s+/).filter(Boolean).length, ws = line.text.split(/\s+/).filter(Boolean).length, tot = line.say.split(/\s+/).filter(Boolean).length || 1, k = Math.min(ws - 1, Math.round(spoken * ws / tot)); let pos = 0; line.text.split(/(\s+)/).some((t, i) => { if (!t.trim()) { pos += t.length; return false; } if (k-- <= 0) return true; pos += t.length; return false; }); setCap(line.text, pos); };
      u.onend = done; u.onerror = e => { if (e.error === 'canceled' || e.error === 'interrupted') return; done(); };
      window.__bpmUtt = u; speechSynthesis.resume(); speechSynthesis.speak(u);   // keep a reference: a garbage-collected utterance never ends
      // some browsers drop the end event; a watchdog moves on when the sentence should long have finished
      const guard = Math.max(8000, line.say.length * 140 / rate); timer = setTimeout(() => { if (my === tok && !moved) { speechSynthesis.cancel(); done(); } }, guard);
    };
    if (TTS) { try { speechSynthesis.resume(); } catch { } timer = setTimeout(step, 150); } else step();   // Chrome drops a sentence spoken in the same tick as cancel()
  }
  function loadVoices() {
    voices = TTS ? speechSynthesis.getVoices() : []; const en = voices.filter(v => /^en/i.test(v.lang)); const cur = pickVoice(voices, voiceName);
    const srv = serviceOn() ? VOICES.map(([id, l]) => h('option', { value: 'srv:' + id, selected: voiceName === 'srv:' + id }, 'Natural: ' + l)) : [];
    voiceSel.replaceChildren(...srv, ...(en.length ? en : voices).map(v => h('option', { value: v.name, selected: !voiceName.startsWith('srv:') && cur && v.name === cur.name }, 'Device: ' + v.name.replace(/Microsoft |Google /, '') + ' (' + v.lang + ')')));
  }
  loadVoices(); if (TTS) { speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
  function testVoice() {
    if (voiceName.startsWith('srv:') && serviceOn()) { voiceUrl('Hello, this is the Victory Farms report voice. If you can hear me, the narration is working.', voiceName.slice(4), rate).then(u => { const a = new Audio(u); curAudio = a; return a.play(); }).catch(e => { toast('The natural voice could not play (' + (e.message || 'blocked') + '). Playing the device voice instead.', true); voiceName = ''; loadVoices(); if (TTS) { const u = new SpeechSynthesisUtterance('Hello, this is the device voice.'); const v = pickVoice(voices, ''); if (v) { u.voice = v; u.lang = v.lang; } speechSynthesis.speak(u); } }); return; }
    if (!TTS) return toast('This browser cannot speak', true);
    speechSynthesis.cancel(); loadVoices(); const u = new SpeechSynthesisUtterance('Hello, this is the Victory Farms report voice. If you can hear me, the narration is working.'), v = pickVoice(voices, voiceName); if (v) { u.voice = v; u.lang = v.lang; } u.rate = rate;
    let started = false; u.onstart = () => { started = true; }; u.onerror = e => toast('The voice could not play: ' + (e.error || 'error') + '. Check the browser sound permission.', true);
    window.__bpmUtt = u; setTimeout(() => { speechSynthesis.resume(); speechSynthesis.speak(u); }, 120);
    setTimeout(() => { if (!started) toast('No sound started. Check the device volume and that this tab is not muted, or try Chrome or Edge.', true); }, 2500);
  }
  // voice comments: record your own spoken comment on a slide that has no written comment (stored with the report, used in the presentation and the video)
  const writer = ['admin', 'reviewer', 'auditor'].includes(db.user?.role); let recKey = null;
  function updRec() { const s = slides[idx], ok = writer && canRecord() && !!s.key; recBtn.hidden = !ok && !rec; delBtn.hidden = !(ok && comments[s.key]) || !!rec; recBtn.textContent = rec ? '⏹ Stop and save' : comments[s.key] ? '🎙 Re-record voice' : '🎙 Voice comment'; recBtn.classList.toggle('rec', !!rec); }
  async function toggleRec() {
    if (rec) { const r = rec; rec = null; recBtn.disabled = true; try { const out = await r.stop(); await saveComment(y, w, recKey, out); comments = await loadComments(y, w); toast('Voice comment saved. It is played on this slide and used in the video.'); } catch (e) { toast('Could not save the voice comment: ' + e.message, true); } recBtn.disabled = false; updRec(); return; }
    if (playing) setPlaying(false); recKey = slides[idx].key;
    try { rec = await startRecording(); toast('Recording… speak your comment, then press Stop and save.'); } catch (e) { toast('The microphone is not available: ' + (e.message || 'permission denied'), true); }
    updRec();
  }
  async function removeRec() { const s = slides[idx], c = comments[s.key]; if (!c || !confirm('Remove the voice comment of this slide?')) return; try { await db.audioDelete(c.path); delete comments[s.key]; toast('Voice comment removed'); } catch (e) { toast(e.message, true); } updRec(); }
  loadComments(y, w).then(c => { comments = c; updRec(); });
  // full screen, landscape on phones and tablets
  async function fullscreen() {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await (host.requestFullscreen?.call(host) || host.webkitRequestFullscreen?.call(host));
      try { await screen.orientation?.lock?.('landscape'); } catch { }
    } catch { toast('Full screen is not available in this browser', true); }
  }
  const fsChange = () => { host.classList.toggle('pfull', document.fullscreenElement === host); if (!document.fullscreenElement) try { screen.orientation?.unlock?.(); } catch { } setTimeout(fit, 60); };
  document.addEventListener('fullscreenchange', fsChange);
  const key = e => {
    if (e.key === 'Escape' && focus) { closeFocus(); return; }
    if (focus) return;
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(idx + 1, true); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(idx - 1, true); }
    else if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'f' || e.key === 'F') fullscreen(); else if (e.key === 'c' || e.key === 'C') { capCk.checked = !capCk.checked; capCk.onchange(); }
  };
  let idleC; const wake = () => { host.classList.add('pact'); clearTimeout(idleC); idleC = setTimeout(() => host.classList.remove('pact'), 2800); };
  host.addEventListener('mousemove', wake); host.addEventListener('touchstart', wake, { passive: true }); wake();
  document.addEventListener('keydown', key);
  stopCurrent = () => { try { rec?.cancel(); } catch { } rec = null; setPlaying(false); cancelSpeech(); ro?.disconnect(); document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fsChange); try { speechSynthesis.removeEventListener?.('voiceschanged', loadVoices); } catch { } if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { }); stopCurrent = null; };
  show();
  return { toggle };
}

export async function render({ view }) {
  stopCurrent?.();
  const { deckFor } = await import('./reports.js?v=202612121452');
  const body = h('div', {}); view.append(body);
  window.addEventListener('hashchange', function once() { if (!/#\/present/.test(location.hash)) { stopCurrent?.(); window.removeEventListener('hashchange', once); } });
  let list = []; try { list = await db.approvedReports(); } catch (e) { console.error(e); }
  if (!list.length) { body.append(h('div', { class: 'card' }, h('h2', {}, 'Presentation'), h('p', { class: 'muted' }, 'No approved report yet. When an administrator approves a weekly report on the Reports tab, it appears here and can be presented on screen with a spoken walk-through.'))); return; }
  const sel = h('select', { 'aria-label': 'Approved report' }, list.map((r, i) => h('option', { value: i }, `Week ${r.iso_week}, ${r.iso_year}  (${r.status === 'exported' ? 'exported' : 'approved'})`)));
  const stageHost = h('div', { class: 'phost' });
  const status = h('span', { class: 'muted' });
  const open = async () => {
    stopCurrent?.(); clear(stageHost); const r = list[+sel.value]; status.textContent = 'Preparing the slides…';
    try { const deck = await deckFor(r.iso_year, r.iso_week); if (!deck) { status.textContent = ''; stageHost.append(h('div', { class: 'note stale' }, 'This report could not be opened.')); return; } status.textContent = `${deck.slides.length} slides, with narration`; player(deck, stageHost); }
    catch (e) { console.error(e); status.textContent = ''; stageHost.append(h('div', { class: 'note stale' }, 'The presentation could not be built: ' + e.message)); }
  };
  sel.onchange = open;
  body.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, 'Presentation'), h('span', { class: 'sp' }), sel, status),
    h('p', { class: 'muted' }, 'Approved weekly reports, shown slide by slide with a spoken walk-through. Press play for the narration, use Expand for a larger screen or Full screen for landscape presenting.')), stageHost);
  const vids = h('div', { id: 'pvids', style: 'margin-top:16px' }); body.append(vids);   // the MP4 maker and the made videos live on this tab too
  import('./videos.js?v=202612121452').then(m => m.render({ view: vids })).catch(e => { console.error(e); vids.append(h('div', { class: 'note stale' }, 'Videos could not be loaded: ' + e.message)); });
  await open();
}
