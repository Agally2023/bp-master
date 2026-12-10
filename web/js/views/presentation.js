// Presentation tab: the approved weekly reports shown as a slide show on screen, with a spoken (text-to-speech) walk-through in the style of a NotebookLM overview.
import { h, clear, toast, weekRange, fmtDate } from '../util.js?v=202612100348';
import { db } from '../db.js?v=202612100348';
import { serviceOn, VOICES, voiceUrl, canRecord, startRecording, saveComment, loadComments } from '../media.js?v=202612100348';

const LS = { get: k => { try { return localStorage.getItem('bpm.pres.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('bpm.pres.' + k, v); } catch { } } };
const TTS = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let stopCurrent = null;   // tears down the player that is open (speech, listeners) when the tab or report changes

// ---- speaking text: abbreviations and symbols read the way a person would say them
export function say(t) {
  return String(t || '')
    .replace(/\bRAS\s?(\d)/g, 'R A S $1').replace(/\bPNS\s?(\d)/g, 'P N S $1').replace(/\bABW\b/g, 'A B W').replace(/\bABP\b/g, 'A B P').replace(/\bSOPs?\b/g, 'S O Ps').replace(/\bGPD\b/g, 'G P D')
    .replace(/(\d)\s*%/g, '$1 percent').replace(/%/g, ' percent').replace(/\bpcs\b/gi, 'pieces').replace(/\bkgs?\b/gi, 'kilograms').replace(/g\s*\/\s*m(²|2)/gi, 'grams per square metre').replace(/\bg\b(?=\s*\))/g, 'grams')
    .replace(/(\d)\s*°\s*C/g, '$1 degrees Celsius').replace(/°C/g, ' degrees Celsius').replace(/\bvs\.?\s/gi, 'versus ').replace(/\be\.g\.\s?/gi, 'for example, ').replace(/\bi\.e\.\s?/gi, 'that is, ')
    .replace(/≥/g, ' at least ').replace(/≤/g, ' at most ').replace(/\s[–—-]\s/g, ', ').replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2').replace(/\bwk\s?(\d+)/gi, 'week $1').replace(/\bM\s?pcs\b/g, 'million pieces')
    .replace(/[•·▪]/g, ',').replace(/[()]/g, ',').replace(/\s*,\s*,/g, ',').replace(/\s+/g, ' ').trim();
}
const splitSentences = t => (String(t).match(/[^.!?;]+[.!?;]?/g) || []).map(s => s.trim()).filter(Boolean).flatMap(s => s.length < 220 ? [s] : s.split(/,\s+(?=\w)/).reduce((a, p) => { const l = a[a.length - 1]; if (l && l.length + p.length < 160) a[a.length - 1] = l + ', ' + p; else a.push(p); return a; }, []));
const OPEN = ['Let\'s start with', 'Next, we have', 'Moving on to', 'Now let\'s look at', 'Turning to', 'Then there is', 'Let\'s take a look at', 'After that, we have'];
// Spoken script of a slide: a short lead-in with the title, then the comment lines.
export function script(slide, i, n) {
  const open = i === 0 ? 'Let\'s start with' : i === n - 1 && n > 2 ? 'And finally,' : OPEN[(i * 3 + 1) % OPEN.length];
  const out = [{ text: `${open} ${slide.title.replace(/\s*\(.*?\)\s*/g, ' ').replace(/:\s*/g, ', ')}.`, lead: true }];
  if (slide.photos) out.push({ text: 'These are the photos taken during this week\'s audits. Take a moment to look at what the team captured.' });
  else if (!slide.lines.length) out.push({ text: 'There are no written comments on this slide. The charts and tables show how the numbers have moved over recent weeks.' });
  else slide.lines.forEach((l, li) => splitSentences(l).forEach((t, k) => out.push({ text: t, li, first: k === 0 })));
  return out.map(o => ({ ...o, say: say(o.text) })).filter(o => o.say);
}

// ---- voice
function pickVoice(voices, name) {
  const en = voices.filter(v => /^en/i.test(v.lang)); if (!en.length) return voices[0] || null;
  const byName = name && en.find(v => v.name === name); if (byName) return byName;
  const score = v => (/natural|neural|online/i.test(v.name) ? 50 : 0) + (/google uk english female|google us english/i.test(v.name) ? 30 : 0) + (/samantha|serena|karen|moira|ava|allison|daniel|libby|sonia|aria|jenny/i.test(v.name) ? 25 : 0) + (/en-(GB|US|KE|ZA|AU)/i.test(v.lang) ? 5 : 0) + (v.localService ? 0 : 3) - (/espeak|compact/i.test(v.name) ? 40 : 0);
  return en.slice().sort((a, b) => score(b) - score(a))[0];
}

function player(deck, host) {
  const slides = [{ cover: true, title: 'Aqua Best Practice weekly report', lines: [], photos: false }, ...deck.slides, { closing: true, title: 'Thank you', lines: [], photos: false }];
  const y = deck.report.iso_year, w = deck.report.iso_week, r = weekRange(y, w);
  const dateTxt = `${fmtDate(r.monIso)} to ${fmtDate(r.sunIso)}`;
  const coverNode = () => h('div', { class: 'slide cover pcover' }, h('img', { class: 'plogo', src: 'assets/victoryfarms-logo.png', alt: '' }), h('div', { class: 'ptag' }, 'Victory Farms · Hatchery'), h('div', { class: 'pbig' }, 'Aqua Best Practice weekly report'), h('div', { class: 'psub' }, `Week ${w}, ${y}`), h('div', { class: 'psub2' }, dateTxt));
  const closeNode = () => h('div', { class: 'slide cover pcover' }, h('img', { class: 'plogo', src: 'assets/victoryfarms-logo.png', alt: '' }), h('div', { class: 'pbig' }, 'Thank you'), h('div', { class: 'psub' }, `End of the Week ${w} report`), h('div', { class: 'psub2' }, 'Questions and actions are welcome'));
  slides[0].node = coverNode(); slides[slides.length - 1].node = closeNode();
  const n = slides.length, content = deck.slides.length;
  slides.forEach((s, i) => {
    if (s.cover) s.script = [{ text: `Welcome. This is the Victory Farms Aqua Best Practice report for week ${w} of ${y}, covering ${dateTxt}.`, lead: true }, { text: `We will go through ${content} topic${content === 1 ? '' : 's'}, with the key points on each one.` }];
    else if (s.closing) s.script = [{ text: `That brings us to the end of the week ${w} report.`, lead: true }, { text: 'Thank you for listening. Please raise any questions or follow up actions with the team.' }];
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
  const reveal = k => { for (let i = 0; i <= k && i < bullets.length; i++) { const b = bullets[i]; if (b.classList.contains('phide')) { b.classList.remove('phide'); b.classList.add('pin'); b.style.animationDelay = '0s'; } } };
  function fit() { const k = frame.clientWidth / 1280; slot.style.transform = `scale(${k})`; frame.style.height = (720 * k) + 'px'; }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null; ro?.observe(frame);
  function show() {
    const s = slides[idx]; slot.replaceChildren(s.node); fit(); animate(s.node);
    updRec(); fill.style.width = ((idx + 1) / n * 100) + '%'; count.textContent = `${idx + 1} / ${n}`; setCap(s.script[0]?.text || '', null);
    [...list.children].forEach((b, i) => { b.classList.toggle('on', i === idx); if (i === idx) b.scrollIntoView?.({ block: 'nearest' }); });
  }
  function go(i, user) { if (i < 0 || i >= n) { if (i >= n) { setPlaying(false); } return; } cancelSpeech(); idx = i; lineNo = 0; show(); if (playing) speak(); else if (user) { /* stays paused */ } }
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
      const line = s.script[lineNo]; setCap(line.text, null); if (line.li != null) reveal(line.li);
      const vc = s.key && !s.lines.length && lineNo === 1 && comments[s.key];   // a recorded voice comment replaces the filler line of a slide that has no written comment
      const sv = vc || (voiceName.startsWith('srv:') && serviceOn());
      if (!TTS && !sv) { timer = setTimeout(() => { if (my !== tok) return; lineNo++; step(); }, Math.max(3500, line.text.length * 70)); return; }   // no voice at all on this device: captions only
      if (sv) {
        let moved0 = false; const next0 = () => { if (moved0 || my !== tok) return; moved0 = true; lineNo++; timer = setTimeout(step, line.lead ? 380 : 240); };
        const fail = e => { if (my !== tok || moved0) return; console.warn('natural voice failed', e); if (vc) return next0(); if (!srvWarned) { srvWarned = true; toast('The natural voice could not play (' + (e?.message || 'blocked') + '). Using this device\'s voice instead.', true); } voiceName = ''; voiceSel.value = ''; speak(); };
        if (vc) setCap('Voice comment', null); const src = vc ? vc.url : voiceUrl(line.say, voiceName.slice(4), rate * (line.lead ? 0.97 : 1));
        Promise.resolve(src).then(url => { if (my !== tok) return; const a = new Audio(url); curAudio = a; a.onended = next0; a.onerror = () => fail(new Error('audio error')); const pr = a.play(); pr?.catch?.(fail); }).catch(fail);
        const nl = s.script[lineNo + 1]; if (!vc && nl) voiceUrl(nl.say, voiceName.slice(4), rate).catch(() => { });   // fetch the next sentence while this one plays
        timer = setTimeout(() => { if (my === tok && !moved0) { try { curAudio?.pause(); } catch { } next0(); } }, 90000); return;
      }
      const u = new SpeechSynthesisUtterance(line.say); if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = Math.max(0.5, Math.min(2, rate * (line.lead ? 0.96 : 1))); u.pitch = line.lead ? 1.06 : 1; u.volume = 1;
      let moved = false, heard = false; if (!silentWarned) setTimeout(() => { if (my === tok && !heard && !moved && !silentWarned) { silentWarned = true; toast('The voice has not started. Use the Test voice button, check the volume and that the tab is not muted.', true); } }, 3500);
      const done = () => { if (moved || my !== tok) return; moved = true; lineNo++; timer = setTimeout(step, line.lead ? 380 : 240); };   // short breath between sentences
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
  const { deckFor } = await import('./reports.js?v=202612100348');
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
  const vids = h('div', { style: 'margin-top:16px' }); body.append(vids);   // the MP4 maker and the made videos live on this tab too
  import('./videos.js?v=202612100348').then(m => m.render({ view: vids })).catch(e => { console.error(e); vids.append(h('div', { class: 'note stale' }, 'Videos could not be loaded: ' + e.message)); });
  await open();
}
