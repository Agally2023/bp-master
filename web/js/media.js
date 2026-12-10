// Voice for the Presentation tab (natural voices from the report service), voice comments recorded on a slide, and the MP4 video service.
import { db } from './db.js?v=202612101407';
import { toast } from './util.js?v=202612101407';

const CFG = window.BPM_CONFIG || {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const serviceOn = () => !!CFG.REPORT_API_URL && db.mode === 'live';
const origin = () => new URL(CFG.REPORT_API_URL).origin;
export const VOICES = [['en-GB-SoniaNeural', 'Sonia (British, woman)'], ['en-GB-RyanNeural', 'Ryan (British, man)'], ['en-GB-LibbyNeural', 'Libby (British, woman)'], ['en-US-JennyNeural', 'Jenny (American, woman)'], ['en-US-GuyNeural', 'Guy (American, man)'], ['en-KE-AsiliaNeural', 'Asilia (Kenyan, woman)'], ['en-KE-ChilembaNeural', 'Chilemba (Kenyan, man)'], ['en-ZA-LeahNeural', 'Leah (South African, woman)']];

// One call to the service. A sleeping free instance answers 502/503/504 (not JSON) for up to two minutes, so those are retried.
export async function svc(path, { body, method = 'POST', tries = [0, 6000, 15000, 25000, 30000], timeout = 120000, onWait } = {}) {
  let last;
  for (let i = 0; i < tries.length; i++) {
    if (tries[i]) { onWait?.(i, tries.length - 1); await sleep(tries[i]); }
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(origin() + path, { method, signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + db.tok }, body: body == null ? undefined : JSON.stringify(body) });
      const json = (r.headers.get('content-type') || '').includes('json');
      if ([502, 503, 504].includes(r.status) && !json) { last = new Error('The report service is waking up'); continue; }
      return r;
    } catch (e) { last = e; } finally { clearTimeout(t); }
  }
  throw last || new Error('The report service could not be reached');
}

const cache = new Map();
// Natural-voice audio of one sentence (blob URL, cached for the session)
export async function voiceUrl(text, voice, rate) {
  const k = [voice, rate, text].join('|'); if (cache.has(k)) return cache.get(k);
  const p = (async () => {
    const r = await svc('/tts', { body: { text, voice, rate }, tries: [0, 5000, 12000, 20000, 30000] });
    if (!r.ok) { let m = r.statusText; try { m = (await r.json()).error || m; } catch { } throw new Error(m); }
    const buf = await r.arrayBuffer(), u8 = new Uint8Array(buf), mp3 = (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) || (u8[0] === 0xFF && (u8[1] & 0xE0) === 0xE0);
    if (!mp3) throw new Error(`the service sent ${buf.byteLength} bytes of "${r.headers.get('content-type') || 'unknown'}", not speech audio`);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));   // always typed audio/mpeg: some phones refuse an untyped blob
  })();
  cache.set(k, p); p.catch(() => cache.delete(k)); return p;
}

// ---- recording a voice comment
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(250);
  return {
    stop: () => new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); const mime = (rec.mimeType || type || 'audio/webm').split(';')[0]; res({ blob: new Blob(chunks, { type: mime }), ext: mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm' }); }; rec.stop(); }),
    cancel: () => { try { rec.stop(); } catch { } stream.getTracks().forEach(t => t.stop()); },
  };
}
export async function saveComment(y, w, key, rec) { const path = await db.audioPut(y, w, key, rec.blob, rec.ext); db.audit?.('upload', 'voice_comment', `${y}-${w}:${key}`); return path; }
// slide key -> { path, url } for the voice comments of one report
export async function loadComments(y, w) {
  const out = {}; try { for (const o of await db.audioList(y, w)) out[o.key] = { path: o.path, get url() { return this._u || (this._u = db.audioBlob(o.path).then(b => URL.createObjectURL(b))); } }; } catch (e) { console.warn('voice comments not loaded', e); }
  return out;
}

// ---- MP4 video
export async function startVideo(payload, onWait) {
  const r = await svc('/video/start', { body: payload, tries: [0, 8000, 20000, 30000, 30000], timeout: 300000, onWait });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j.id;
}
export async function videoStatus(id) { const r = await svc('/video/status?id=' + id, { method: 'GET', tries: [0, 4000, 8000] }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; }
