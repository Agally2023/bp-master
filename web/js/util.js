// Small DOM + date helpers (no dependencies)
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; }
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') throw new Error('html attribute is disabled (XSS safety)');
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function toast(msg, bad) {
  // "x is not a function" / "is not defined" after a deploy = this tab still holds older copies of some script files: tell the user how to fix it
  if (bad && /is not a function|is not defined|does not provide an export/i.test(String(msg))) msg = String(msg) + '. The app was updated while this page was open: reload the page (Ctrl+Shift+R) and try again.';
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.className = 'toast', bad ? 9000 : 3600);
}
// Victory Farms format: % with one decimal, negatives in ( ), smaller numbers with 2 decimals, dates dd/mm/yyyy
export const pct = (v, d = 1) => v == null || Number.isNaN(v) ? '–' : v < 0 ? '(' + Math.abs(v * 100).toFixed(1) + '%)' : (v * 100).toFixed(1) + '%';
export const num = (v, d = 1) => { if (v == null || Number.isNaN(v)) return '–'; const k = d >= 1 && Math.abs(v) < 10 ? Math.max(d, 2) : d, t = Math.abs(Number(v)).toLocaleString('en-US', { maximumFractionDigits: k, minimumFractionDigits: k }); return Number(v) < 0 ? '(' + t + ')' : t; };
export const mean = a => { const x = a.filter(v => v != null && !Number.isNaN(v)); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; };
export const sum = a => a.reduce((s, v) => s + (Number(v) || 0), 0);

// ISO week of a 'YYYY-MM-DD' string or Date (UTC based, matches Excel ISOWEEKNUM)
export function isoWeek(d) {
  const dt = d instanceof Date ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) : new Date(d + 'T00:00:00Z');
  const day = dt.getUTCDay() || 7; dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const y = dt.getUTCFullYear(); const w = Math.ceil((((dt - Date.UTC(y, 0, 1)) / 86400000) + 1) / 7);
  return { year: y, week: w };
}
export function weekRange(year, week) {   // Monday..Sunday of ISO week
  const j4 = new Date(Date.UTC(year, 0, 4)); const dow = j4.getUTCDay() || 7;
  const mon = new Date(j4.getTime() + ((week - 1) * 7 - (dow - 1)) * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  return { mon, sun, monIso: mon.toISOString().slice(0, 10), sunIso: sun.toISOString().slice(0, 10) };
}
export const fmtDate = (d, o) => new Date(d.getTime ? d : d + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: o || '2-digit', year: 'numeric' });
export const todayIso = () => new Date().toISOString().slice(0, 10);
export function iso(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d; }
export async function sha256(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Saves a file. Browser and Windows app: normal download. Android app (Capacitor WebView ignores blob downloads): write the file to the app cache and open the share sheet (Save to Files / Drive / WhatsApp / Open).
export function download(name, blob) {
  const N = window.bpmNative;
  if (N?.save) {   // Windows app: straight into Documents\BP-Master, no dialog
    blob.arrayBuffer().then(b => N.save(name, new Uint8Array(b))).then(p => { try { toast(name + ' saved in Documents\\BP-Master'); } catch { alert(name + ' saved: ' + p); } }).catch(() => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); });
    return;
  }
  const C = window.Capacitor;
  if (C?.isNativePlatform?.() && /\.(png|jpe?g|mp4|webm)$/i.test(name) && C.nativePromise && (C.PluginHeaders || []).some(x => x.name === 'BpmFiles')) {   // pictures and videos: into the Gallery albums (Samsung Gallery: BP-Master), then offer to open them
    (async () => {
      const mime = /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webm$/i.test(name) ? 'video/webm' : 'video/mp4', id = Date.now() + name, CH = 1.5 * 1048576;
      try {
        const buf = new Uint8Array(await blob.arrayBuffer()); let res;
        for (let o = 0; o === 0 || o < buf.length; o += CH) {
          let bin = ''; const part = buf.subarray(o, o + CH); for (let i = 0; i < part.length; i += 32768) bin += String.fromCharCode.apply(null, part.subarray(i, i + 32768));
          res = await C.nativePromise('BpmFiles', 'mediaWrite', { id, name, mime, data: btoa(bin), first: o === 0, last: o + CH >= buf.length });
        }
        try { toast(name + ' saved in Gallery > BP-Master'); } catch { }
        if (res?.uri && confirm('Saved in your Gallery (album "BP-Master").\n\nOpen it in Samsung Gallery now?')) await C.nativePromise('BpmFiles', 'openMedia', { uri: res.uri, mime });
      } catch (e) { alert('Could not save ' + name + ': ' + (e.message || e)); }
    })();
    return;
  }
  if (C?.isNativePlatform?.()) {
    (async () => {
      const P = C.Plugins || {}, call = (pl, m) => (o => C.nativePromise(pl, m, o));   // nativePromise talks to the native plugin directly, so it also works on a page loaded from the website
      const has = pl => { try { return !!(C.PluginHeaders || []).some(x => x.name === pl) || !!P[pl]; } catch { return !!P[pl]; } };
      const FSx = P.Filesystem?.writeFile ? P.Filesystem : (has('Filesystem') && C.nativePromise ? { writeFile: call('Filesystem', 'writeFile') } : (C.registerPlugin?.('Filesystem'))), Sh = P.Share?.share ? P.Share : (has('Share') && C.nativePromise ? { share: call('Share', 'share') } : (C.registerPlugin?.('Share')));
      try {
        if (!FSx?.writeFile) throw new Error('NOPLUGIN');
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
        // save first: straight into the phone's Documents/BP-Master folder (visible in Files, Gallery apps and from the PC when connected)
        await FSx.writeFile({ path: 'BP-Master/' + name, data: b64, directory: 'DOCUMENTS', recursive: true });
        try { toast(name + ' saved in Documents/BP-Master'); } catch { alert(name + ' saved in Documents/BP-Master on this phone.'); }
        if (Sh?.share && confirm('Saved to Documents/BP-Master.\n\nAlso open or share it now (WhatsApp, Drive, Open)?')) {
          const f = await FSx.writeFile({ path: name, data: b64, directory: 'CACHE' }); await Sh.share({ title: name, url: f.uri, dialogTitle: 'Open or share ' + name });
        }
      } catch (e) {
        const msg = String(e && e.message || e); if (/cancel/i.test(msg)) return;
        alert('Could not save ' + name + ' (' + (msg === 'NOPLUGIN' ? 'this Android app build cannot save files yet: install the latest BP-Master.apk' : msg) + ').');
      }
    })();
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 180000);   // keep the file for 3 min: a save dialog can stay open longer than a few seconds
}
export const esc = s => String(s ?? '');

// Loading indicator: a small fish swimming round a circle. Shown while data loads.
// Black Nile tilapia (Oreochromis niloticus), side view, head at the left: deep body, long spiny dorsal fin, rounded tail with faint vertical bars.
// Gradients and a highlight give the body a rounded, 3D look; a thin light rim keeps it visible on the dark theme.
const FISH = '<defs><linearGradient id="tilB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a616a"/><stop offset=".25" stop-color="#171a1e"/><stop offset=".62" stop-color="#050607"/><stop offset="1" stop-color="#262b30"/></linearGradient><linearGradient id="tilF" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b3036"/><stop offset="1" stop-color="#050607"/></linearGradient></defs>'
  + '<g stroke="rgba(190,200,210,.45)" stroke-width=".35" stroke-linejoin="round">'
  + '<g><animateTransform attributeName="transform" type="translate" dur=".9s" repeatCount="indefinite" values="0 0;0 2.2;0 0;0 -2.2;0 0"/><g><animateTransform attributeName="transform" type="rotate" dur=".9s" repeatCount="indefinite" values="0 34.5 0;16 34.5 0;0 34.5 0;-16 34.5 0;0 34.5 0"/><path fill="url(#tilF)" d="M34.5 0C37-1.5 39.5-6.5 43-7C45.2-3.5 45.2 3.5 43 7C39.5 6.5 37 1.5 34.5 0Z"/></g></g>'
  + '<path fill="url(#tilF)" d="M24 6C26 9.5 29 10 32 3.5L28 4.5Z"/><path fill="url(#tilF)" d="M12 6.8L17 10.5L15.2 6.6Z"/>'
  + '<path fill="url(#tilF)" d="M10-7.6L11.5-11L13.5-8.6L15.5-11.6L17.5-9L19.5-11.2L22-8.6C26-10.5 30-8 33-4.2L30-3C26-6 18-8 10-7.6Z"/>'
  + '<path fill="url(#tilB)" d="M0 1.2C1.5-3.2 6-7.5 14-8C23-8.5 30-5 36-1.2L36 1.2C30 4.8 23 7.2 14 7C7 6.8 2 5 0 1.2Z"><animate attributeName="d" dur=".9s" repeatCount="indefinite" values="M0 1.2C1.5-3.2 6-7.5 14-8C23-8.5 30-5 36-1.2L36 1.2C30 4.8 23 7.2 14 7C7 6.8 2 5 0 1.2Z;M0 1.2C1.5-3.2 6-7.5 14-8C23-7.6 30-3 36 1L36 3.4C30 6.8 23 7.4 14 7C7 6.8 2 5 0 1.2Z;M0 1.2C1.5-3.2 6-7.5 14-8C23-8.5 30-5 36-1.2L36 1.2C30 4.8 23 7.2 14 7C7 6.8 2 5 0 1.2Z;M0 1.2C1.5-3.2 6-7.5 14-8C23-9 30-6.6 36-3.4L36-1C30 3 23 7 14 7C7 6.8 2 5 0 1.2Z;M0 1.2C1.5-3.2 6-7.5 14-8C23-8.5 30-5 36-1.2L36 1.2C30 4.8 23 7.2 14 7C7 6.8 2 5 0 1.2Z"/></path></g>'
  + '<path fill="none" stroke="#fff" stroke-opacity=".13" stroke-width=".9" d="M15-7C16-3 16 3 15 7M20-7.5C21-3 21 3 20 7M25-6C26-2 26 2 25 6.3M30-4C30.6-1 30.6 1 30 4"/>'
  + '<path fill="none" stroke="#fff" stroke-opacity=".25" stroke-width=".5" d="M8-5.2C6.5-2 6.5 2 8 5"/><path fill="#1c2024" stroke="rgba(190,200,210,.35)" stroke-width=".3" d="M9 2.5C12 5.5 16 5 17 3.5C14 3.8 11.5 3.2 9 2.5Z"/>'
  + '<ellipse cx="17" cy="-4.4" rx="11" ry="1.7" fill="#fff" opacity=".3"/>'
  + '<circle cx="4.4" cy="-1.6" r="1.5" fill="#d8dde2"/><circle cx="4.6" cy="-1.6" r=".8" fill="#000"/>';
// The orbit is a trail of bubbles breathed out by the tail: each bubble repeats the fish's own round trip a little later (negative delay = time-shifted copy), so it
// sits exactly where the tail was, and grows and fades with age. The wrapper turns it back to the tail tip.
const BUBBLES = Array.from({ length: 9 }, (_, i) => { const k = i + 1, age = k / 9, r = (0.45 + age * 1.15).toFixed(2), o = (0.9 - age * 0.78).toFixed(2); return `<g transform="rotate(-36)"><g class="ld-orbit" style="animation-delay:${(0.15 * k - 2.2).toFixed(2)}s"><circle class="ld-bubble" cx="0" cy="${-16 - (k % 2 ? 0.5 : -0.5) * age * 2}" r="${r}" opacity="${o}"/></g></g>`; }).join('');
let fishN = 0;   // every fish gets its own gradient ids: a gradient defined inside a hidden SVG (the slow-connection pill) would otherwise leave every other fish unpainted
export const fishSvg = (cls = 'ld-spin') => { const id = ++fishN, art = FISH.replace(/tilB/g, 'tilB' + id).replace(/tilF/g, 'tilF' + id); return `<svg class="${cls}" viewBox="-24 -24 48 48" aria-hidden="true">${BUBBLES}<g class="ld-orbit"><g transform="translate(0 -16) scale(-.5 .5) translate(-22 0)"><g class="ld-bob">${art}</g></g></g></svg>`; };
export function loader(text = 'Loading', sub = '') {
  const d = document.createElement('div'); d.className = 'ld'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
  d.innerHTML = `${fishSvg()}<div class="ld-t"></div><div class="ld-s"></div>`;
  d.querySelector('.ld-t').textContent = text.replace(/[….]+$/, ''); d.querySelector('.ld-s').textContent = sub || 'Fetching the latest figures';
  return d;
}
