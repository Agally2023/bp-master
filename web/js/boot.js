// Splash: the animated pond shows from the first paint until the sign-in or the app appears.
import { loader } from './util.js?v=202612110933';
const b = document.getElementById('boot');
if (b) {
  b.append(loader('BP Master', 'Starting up'));
  const done = () => { b.classList.add('gone'); setTimeout(() => b.remove(), 400); };
  const watch = new MutationObserver(() => { if (!document.getElementById('login').hidden || !document.getElementById('app').hidden) { watch.disconnect(); done(); } });
  ['login', 'app'].forEach(i => watch.observe(document.getElementById(i), { attributes: true, attributeFilter: ['hidden'] }));
  if (!document.getElementById('login').hidden || !document.getElementById('app').hidden) done();
  setTimeout(done, 15000);
}
