// Installable app: registers the service worker and offers an "Install app" button (Add to Home Screen hint on iPhone/iPad).
import { h, toast } from './util.js?v=202612210955';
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
