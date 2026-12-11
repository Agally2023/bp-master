// Videos tab: turn an approved weekly report into an MP4 (animated slides + a spoken walk-through, or your own recorded voice comment on a slide), then play or download it.
import { h, clear, toast, weekRange, fmtDate, download } from '../util.js?v=202612110700';
import { db } from '../db.js?v=202612110700';
import { script, say, titleSlides } from './presentation.js?v=202612110700';
import { serviceOn, VOICES, startVideo, videoStatus, loadComments } from '../media.js?v=202612110700';
import { rasterize, blobToB64 } from '../rasterize.js?v=202612110700';

const LS = { get: k => { try { return localStorage.getItem('bpm.vid.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('bpm.vid.' + k, v); } catch { } } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mb = n => n ? (n / 1048576).toFixed(1) + ' MB' : '';
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const nameOf = p => { const nl = /^nlm-week-(\d{4})-(\d+)\.mp4$/.exec(p); if (nl) return { y: +nl[1], w: +nl[2], file: `VF_BP_Week_${+nl[2]}_${nl[1]}_NotebookLM.mp4`, title: `Week ${+nl[2]}, ${nl[1]} (NotebookLM video overview)` }; const m = /week-(\d{4})-(\d+)\.mp4/.exec(p); return m ? { y: +m[1], w: +m[2], file: `VF_BP_Week_${+m[2]}_${m[1]}.mp4`, title: `Week ${+m[2]}, ${m[1]}` } : { file: p, title: p }; };

async function build(deck, opts, progress) {
  const y = deck.report.iso_year, w = deck.report.iso_week, r = weekRange(y, w), dateTxt = `${fmtDate(r.monIso)} to ${fmtDate(r.sunIso)}`, content = deck.slides.length;
  const { cover, closing } = titleSlides(y, w);   // the Victory Farms template title slide, as on screen
  const comments = await loadComments(y, w);
  const items = [
    { node: cover, lead: `Welcome. This is the Victory Farms Aqua Best Practice report for week ${w} of ${y}, covering ${dateTxt}.`, body: [`We will go through ${content} topic${content === 1 ? '' : 's'}, with the key points on each one.`] },
    ...deck.slides.map((s, i) => {
      const sc = script(s, i, content), lead = sc.find(o => o.lead)?.say || say(s.title), body = sc.filter(o => !o.lead).map(o => o.say);
      return { node: s.node, key: s.key, lead, body, written: s.lines.length > 0 };
    }),
    { node: closing, lead: `That brings us to the end of the week ${w} report.`, body: ['Thank you for listening. Please raise any questions or follow up actions with the team.'] },
  ];
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i]; progress(`Capturing slide ${i + 1} of ${items.length}`, i / items.length);
    const hasBox = !!it.node.querySelector('.sbox li');
    const full = await rasterize(it.node, 'full'), base = hasBox ? await rasterize(it.node, 'base') : null;
    const o = { base: await blobToB64(base || full), full: base ? await blobToB64(full) : null, lead: it.lead, body: it.body };
    const vc = it.key && !it.written && comments[it.key];   // a voice comment stands in for the written comment of a slide that has none
    if (vc) { const b = await db.audioBlob(vc.path); o.audio = await blobToB64(b); o.audio_ext = vc.path.split('.').pop(); o.body = []; }
    out.push(o);
  }
  return { year: y, week: w, voice: opts.voice, rate: opts.rate, slides: out };
}

export async function render({ view }) {
  const body = h('div', {}); view.append(body);
  const on = serviceOn();
  let reports = [], videos = [];
  try { reports = await db.approvedReports(); } catch (e) { console.error(e); }
  const canMake = ['admin', 'reviewer', 'auditor'].includes(db.user?.role), isAdmin = db.user?.role === 'admin';
  const list = h('div', { class: 'vlist' });
  const showList = async () => {
    clear(list); try { videos = await db.videosList(); } catch (e) { videos = []; list.append(h('div', { class: 'note stale' }, 'Could not list the videos: ' + e.message)); }
    if (!videos.length) { list.append(h('div', { class: 'empty' }, 'No videos yet. Choose an approved report above and press Make video.')); return; }
    for (const v of videos) {
      const n = nameOf(v.path), box = h('div', {});
      const play = h('button', { class: 'btn sec', onclick: async () => { if (box.firstChild) { clear(box); return; } play.disabled = true; try { const u = URL.createObjectURL(await db.videoBlob(v.path)); clear(box); box.append(h('video', { src: u, controls: true, autoplay: true, playsinline: true, style: 'width:100%;max-height:70vh;background:#000;border-radius:8px;margin-top:8px' })); } catch (e) { toast('Could not open the video: ' + e.message, true); } play.disabled = false; } }, '▶ Play');
      const dl = h('button', { class: 'btn', onclick: async () => { dl.disabled = true; try { download(n.file, await db.videoBlob(v.path)); } catch (e) { toast('Download failed: ' + e.message, true); } dl.disabled = false; } }, '⬇ Download MP4');
      const del = isAdmin ? h('button', { class: 'btn danger sm', onclick: async () => { if (!confirm(`Delete the ${n.title} video?`)) return; try { await db.videoDelete(v.path); showList(); } catch (e) { toast(e.message, true); } } }, 'Delete') : null;
      list.append(h('div', { class: 'card vitem' }, h('div', { class: 'row' }, h('b', {}, n.title), h('span', { class: 'muted small' }, ' ' + [mb(v.size), v.updated ? 'made ' + new Date(v.updated).toLocaleString() : ''].filter(Boolean).join(' · ')), h('span', { class: 'sp' }), play, dl, del), box));
    }
  };
  const sel = h('select', { 'aria-label': 'Approved report' }, reports.map((r, i) => h('option', { value: i }, `Week ${r.iso_week}, ${r.iso_year}`)));
  const vsel = h('select', { 'aria-label': 'Voice' }, VOICES.map(([id, l]) => h('option', { value: id, selected: id === (LS.get('voice') || 'en-GB-SoniaNeural') }, l)));
  const rsel = h('select', { 'aria-label': 'Speaking speed' }, [[0.9, 'Relaxed'], [1, 'Normal pace'], [1.12, 'Brisk']].map(([v, l]) => h('option', { value: v, selected: v === +(LS.get('rate') || 1) }, l)));
  const bar = h('div', { class: 'pbar', style: 'margin:10px 0 4px;height:8px;border-radius:4px;background:#d9e3da;overflow:hidden' }, h('div', { class: 'pfill', style: 'height:100%;width:0;background:var(--vf-green);transition:width .4s' }));
  const fill = bar.firstChild, msg = h('div', { class: 'muted' }), prog = h('div', { hidden: true }, bar, msg);
  // choose the slides of the video: only the slides ticked as approved on the Reports tab are offered; ones with nothing to show are flagged and unticked
  const pick = h('div', { class: 'vpick' }); let deckAll = null, ticks = {};
  const loadPick = async () => {
    clear(pick); deckAll = null; if (!reports.length) return; const r = reports[+sel.value]; pick.append(h('span', { class: 'muted small' }, 'Loading the approved slides…'));
    try {
      const { deckFor } = await import('./reports.js?v=202612110700'); const d = await deckFor(r.iso_year, r.iso_week, { all: true }); clear(pick); if (!d) { pick.append(h('div', { class: 'note stale' }, 'This report could not be opened.')); return; }
      deckAll = d; ticks = {}; d.slides.forEach(x => { ticks[x.key] = !x.empty; });
      const cnt = h('span', { class: 'muted small' }), upd = () => { const n = d.slides.filter(x => ticks[x.key]).length; cnt.textContent = `${n} of ${d.slides.length} approved slides will be in the video`; go.disabled = !on || !canMake || busy || !n; };
      const rowOf = x => { const ck = h('input', { type: 'checkbox', checked: ticks[x.key], onchange: () => { ticks[x.key] = ck.checked; upd(); } }); return h('label', { class: 'vpk' }, ck, h('span', {}, x.title), x.empty ? h('span', { class: 'badge warn' }, 'empty') : !x.lines.length && !x.photos ? h('span', { class: 'badge' }, 'no comment') : null); };
      pick.append(h('div', { class: 'row', style: 'gap:10px;margin-top:8px' }, h('b', {}, 'Slides in the video'), cnt, h('span', { class: 'sp' }), h('button', { class: 'btn sec sm', type: 'button', onclick: () => { d.slides.forEach(x => { ticks[x.key] = !x.empty; }); loadView(); upd(); } }, 'Approved with content only'), h('button', { class: 'btn sec sm', type: 'button', onclick: () => { d.slides.forEach(x => { ticks[x.key] = true; }); loadView(); upd(); } }, 'All approved')));
      const grid = h('div', { class: 'vpkgrid' }, d.slides.map(rowOf)); pick.append(grid);
      function loadView() { grid.replaceChildren(...d.slides.map(rowOf)); }
      upd();
    } catch (e) { console.error(e); clear(pick); pick.append(h('div', { class: 'note stale' }, 'The slides could not be listed: ' + e.message)); }
  };
  sel.onchange = loadPick;
  let busy = false;
  const go = h('button', { class: 'btn', disabled: !on || !canMake || !reports.length, onclick: async () => {
    if (busy) return; busy = true; go.disabled = true; prog.hidden = false; LS.set('voice', vsel.value); LS.set('rate', rsel.value);
    const set = (t, f) => { msg.textContent = t; if (f != null) fill.style.width = Math.round(f * 100) + '%'; };
    try {
      const r = reports[+sel.value]; set('Preparing the slides…', 0.02);
      if (!deckAll) await loadPick(); const deck = deckAll && { ...deckAll, slides: deckAll.slides.filter(x => ticks[x.key]) }; if (!deck) throw new Error('This report could not be opened.'); if (!deck.slides.length) throw new Error('Tick at least one slide for the video.');
      const payload = await build(deck, { voice: vsel.value, rate: +rsel.value }, (t, f) => set(t, 0.05 + f * 0.4));
      // the report service keeps a video job in memory: if it restarts while the video is being made (a new version is deployed, or the free plan sleeps) the job is lost. Send the slides again, up to 3 times.
      for (let attempt = 0; ; attempt++) {
        set(attempt ? `The video service restarted. Sending the slides again (${attempt}/3)…` : 'Sending the slides to the video service…', 0.47);
        const id = await startVideo(payload, (i, n) => set(`The video service is waking up, trying again (${i}/${n})… this can take up to 2 minutes.`));
        let lost = false;
        for (;;) {
          await sleep(2500); let s;
          try { s = await videoStatus(id); } catch (e) { if (/unknown video job|restarted/i.test(e.message) && attempt < 3) { lost = true; break; } throw e; }
          if (s.state === 'error') throw new Error(s.message);
          set(s.state === 'done' ? 'Ready' : `Making the video: ${s.message}`, 0.5 + 0.5 * (s.total ? s.done / s.total : 0));
          if (s.state === 'done') { fill.style.width = '100%'; toast(`Video ready (${fmtTime(s.seconds || 0)}, ${mb(s.bytes)})` + (s.warnings?.length ? '. Note: ' + s.warnings.join('; ') + ', so it has no narration.' : ''), !!s.warnings?.length); break; }
        }
        if (!lost) break; await sleep(6000);
      }
      await db.audit?.('create', 'report_video', `${r.iso_year}-${r.iso_week}`); await showList();
      if (window.bpmNative?.save || window.Capacitor?.isNativePlatform?.()) {   // installed apps: the finished video is also saved to this device's storage (Documents\BP-Master) automatically
        try { const vs = (await db.videosList()).filter(v => !/^nlm-/.test(v.path)).sort((x, y) => String(y.updated).localeCompare(String(x.updated))); if (vs[0]) download(nameOf(vs[0].path).file, await db.videoBlob(vs[0].path)); } catch (e) { toast('The video is ready but could not be saved to this device: ' + e.message, true); }
      }
    } catch (e) { console.error(e); toast('The video could not be made: ' + e.message, true); set('Failed: ' + e.message, 0); }
    busy = false; go.disabled = false;
  } }, '🎬 Make video');
  body.append(h('div', { class: 'card' }, h('h2', {}, 'Videos'),
    h('p', { class: 'muted' }, 'Turn an approved weekly report into an MP4 video: the slides move gently, each comment wipes in as it is spoken, and a natural voice reads the walk-through. If a slide has no written comment but you recorded a voice comment on the Presentation tab, your own voice is used for that slide.'),
    !on ? h('div', { class: 'note stale' }, 'Videos are made by the report service, which is not connected in demo mode.') : null,
    !canMake ? h('div', { class: 'note' }, 'Your role can watch and download videos but not make them.') : null,
    reports.length ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, sel, vsel, rsel, go) : h('div', { class: 'empty' }, 'No approved report yet. Approve a weekly report on the Reports tab first.'), pick, prog),
    h('div', { class: 'row', style: 'margin-top:14px' }, h('h3', { style: 'margin:0' }, 'Made videos')), list);
  await showList(); loadPick();
  try { const { nlmCard } = await import('./nlm.js?v=202612110700'); body.append(await nlmCard({ reports, canMake, isAdmin, onVideoChange: showList })); } catch (e) { console.error(e); }
}
