// Installable app: registers the service worker and offers an "Install app" button (Add to Home Screen hint on iPhone/iPad).
import { h, toast } from './util.js?v=202612251215';
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let ev = null, btn = null;
const sync = () => { if (btn) btn.hidden = standalone() || !(ev || ios); };
export function initInstall() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; sync(); });
  addEventListener('appinstalled', () => { ev = null; sync(); toast('BP Master is installed. Open it from your home screen or desktop.'); });
  const foot = document.querySelector('.side-foot'); if (!foot || btn) return;
  btn = h('button', { class: 'btn sm install-btn', type: 'button', hidden: true, onclick: async () => {
    if (ev) { ev.prompt(); try { await ev.userChoice; } catch { } ev = null; sync(); }
    else if (ios) toast('To install: tap the Share button, then "Add to Home Screen".');
  } }, 'Install app');
  foot.prepend(btn); sync();
}

// Always pick up a new website version: compare the version this page was loaded with against the live index.html,
// and when the live one is newer, clear the saved copies and reload once (also re-checked whenever the app regains focus).
const running = (/[?&]v=(\d{12})/.exec(import.meta.url) || [])[1];
async function checkNewVersion() {
  if (!running || !navigator.onLine) return;
  try {
    const r = await fetch('./?_=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' }); if (!r.ok) return;
    const live = (/[?&]v=(\d{12})/.exec(await r.text()) || [])[1];
    if (!live || live <= running || sessionStorage.getItem('bpm_reloaded') === live) return;
    sessionStorage.setItem('bpm_reloaded', live);
    try { for (const g of await navigator.serviceWorker?.getRegistrations?.() || []) await g.update(); } catch { }
    try { for (const k of await caches?.keys?.() || []) await caches.delete(k); } catch { }
    toast('Updating to the latest version…'); setTimeout(() => location.reload(), 600);
  } catch { }
}
setTimeout(checkNewVersion, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewVersion(); });
