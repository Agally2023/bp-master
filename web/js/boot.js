// Splash: the animated pond shows from the first paint until the sign-in or the app appears.
import { loader, fishSvg } from './util.js?v=202612121021';
const b = document.getElementById('boot');
if (b) {
  b.append(loader('BP Master', 'Starting up'));
  const done = () => { b.classList.add('gone'); setTimeout(() => b.remove(), 400); };
  const login = () => !document.getElementById('login').hidden, app = () => !document.getElementById('app').hidden;
  // the splash stays until the first page has finished loading (the app announces it); the sign-in screen needs no wait
  document.addEventListener('bpm:view-ready', done, { once: true });
  const watch = new MutationObserver(() => { if (login()) { watch.disconnect(); done(); } });
  ['login', 'app'].forEach(i => watch.observe(document.getElementById(i), { attributes: true, attributeFilter: ['hidden'] }));
  if (login()) done();
  setTimeout(done, 25000);
}

// Slow or lost connection: whenever a request takes more than a moment, a small fish pill shows at the bottom of any page until it finishes.
try {
  const pill = document.createElement('div'); pill.className = 'net-pill'; pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite'); pill.hidden = true;
  pill.innerHTML = fishSvg('ld-spin sm') + '<span></span>'; document.body.append(pill);
  const txt = pill.querySelector('span'); let n = 0, t1 = 0, t2 = 0, since = 0;
  const other = () => document.querySelector('#boot, .view-busy:not(.gone), .ld');   // only one fish on screen at a time
  const show = () => { if (!n && navigator.onLine) return; if (other()) { pill.hidden = true; return; } pill.hidden = false; txt.textContent = navigator.onLine ? (Date.now() - since > 6000 ? 'Slow connection, still loading…' : 'Loading…') : 'No internet connection. Waiting for it to come back…'; };
  const hide = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = 0; pill.hidden = true; };
  const start = () => { if (n++ === 0) { since = Date.now(); t1 = setTimeout(() => { show(); t2 = setInterval(show, 1500); }, 800); } };
  const end = () => { if (n > 0 && --n === 0 && navigator.onLine) hide(); };
  const bg = u => /onrender\.com|\/realtime|\/functions\/v1\/(qc-sync|bpm-chat)/.test(u);   // long background jobs do not count as slow loading
  window.bpmNet = () => n;
  const f = window.fetch.bind(window);
  window.fetch = (input, init) => { const u = String(input && input.url || input); if (bg(u)) return f(input, init); start(); return f(input, init).finally(end); };
  addEventListener('offline', () => { show(); t2 = t2 || setInterval(show, 1500); });
  addEventListener('online', () => { if (!n) hide(); else show(); });
  if (!navigator.onLine) show();
} catch { }

// Only one fish on screen: if a page puts up several loaders at once (e.g. several cards calculating), only the first one is shown.
try {
  let q = 0;
  const dedupe = () => { q = 0; const all = [...document.querySelectorAll('.ld')].filter(x => !x.closest('#boot, .view-busy')); all.forEach((x, i) => x.classList.toggle('ld-dup', i > 0)); };
  new MutationObserver(() => { if (!q) q = requestAnimationFrame(dedupe); }).observe(document.body, { childList: true, subtree: true });
} catch { }
