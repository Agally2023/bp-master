// Connection status light in the header. Checks, from this device: the network link (OSI 1-3 as the browser reports it), the website, the database and the report service.
// DNS, TLS and HTTP (layers 3-7) are all exercised by one real request to each, so a failure is reported with the layer that most likely broke.
<<<<<<< HEAD
import { h } from './util.js?v=202612071905';
const CFG = window.BPM_CONFIG || {};
import { live } from './realtime.js?v=202612071905';
=======
import { h } from './util.js?v=202612071905';
const CFG = window.BPM_CONFIG || {};
import { live } from './realtime.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
const SLOW = 1500, TIMEOUT = 9000;

async function timed(url, opt = {}) {
  const ctl = new AbortController(), t0 = performance.now(), to = setTimeout(() => ctl.abort(), opt.timeout || TIMEOUT);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal, ...opt.init });
    return { ok: r.ok || r.status === 401 || r.status === 404, status: r.status, ms: Math.round(performance.now() - t0) };
  } catch (e) { return { ok: false, ms: Math.round(performance.now() - t0), err: e.name === 'AbortError' ? 'timeout' : 'unreachable' }; }
  finally { clearTimeout(to); }
}
const origin = u => { try { return new URL(u).origin; } catch { return null; } };

export async function runChecks(withReport) {
  const out = [], conn = navigator.connection || {};
  const online = navigator.onLine !== false;
  out.push({ key: 'link', name: 'Device network', layer: 'Layers 1 to 3', state: online ? 'ok' : 'bad',
    detail: online ? [conn.effectiveType && conn.effectiveType.toUpperCase(), conn.downlink != null && conn.downlink + ' Mbps', conn.rtt != null && conn.rtt + ' ms round trip'].filter(Boolean).join(' · ') || 'Connected' : 'This device has no network link. Check Wi-Fi, mobile data or the router.' });
  if (!online) return out;
  const web = await timed('index.html?n=' + Date.now());
  out.push(res('web', 'Website', 'Layer 7', web, 'The app files did not load. The hosting may be down or the connection is blocked.'));
  if (CFG.SUPABASE_URL) {
    const db = await timed(CFG.SUPABASE_URL + '/auth/v1/health', { init: { headers: { apikey: CFG.SUPABASE_ANON_KEY || '' } } });
    out.push(res('db', 'Database', 'Layers 3 to 7', db, web.ok ? 'The internet works but the database did not answer. It may be paused or the network blocks it.' : 'No answer.'));
  }
  if (CFG.SUPABASE_URL && live.state !== 'idle') {
    const ok = live.state === 'live';
    out.push({ key: 'live', name: 'Live updates', layer: 'Layer 7', state: ok ? 'ok' : live.state === 'connecting' ? 'warn' : 'bad', ms: 0, detail: ok ? `Connected. ${live.count} change${live.count === 1 ? '' : 's'} received this session${live.last ? ', last refresh ' + new Date(live.last).toLocaleTimeString() : ''}. Pages update on their own.` : live.state === 'connecting' ? 'Connecting…' : 'Not connected. Pages update when you press Refresh. It reconnects by itself.' });
  }
  if (withReport && CFG.REPORT_API_URL) {
    const rp = await timed(origin(CFG.REPORT_API_URL) + '/', { timeout: 60000 });
    const r = res('rep', 'Report service', 'Layers 3 to 7', rp, 'The report service did not answer. Check it is running in Render.');
    if (rp.ok && rp.ms > 4000) { r.state = 'warn'; r.detail = `Answered after ${(rp.ms / 1000).toFixed(1)} s: it was asleep and has now woken up. The first report may be slow.`; }
    out.push(r);
  }
  return out;
}
function res(key, name, layer, r, badMsg) {
  if (!r.ok) return { key, name, layer, state: 'bad', ms: r.ms, detail: (r.err === 'timeout' ? 'Timed out after ' + Math.round(r.ms / 1000) + ' s. ' : '') + badMsg };
  return r.ms > SLOW ? { key, name, layer, state: 'warn', ms: r.ms, detail: `Slow: ${r.ms} ms. Large imports or reports may take longer than usual.` } : { key, name, layer, state: 'ok', ms: r.ms, detail: `Answered in ${r.ms} ms` };
}
const worst = L => L.some(x => x.state === 'bad') ? 'bad' : L.some(x => x.state === 'warn') ? 'warn' : 'ok';

export function initNetStatus(top) {
  if (!top || top.querySelector('.net-chip')) return;
  const dot = h('span', { class: 'net-dot', 'data-s': 'ok' }), lbl = h('span', {}, 'Online');
  const btn = h('button', { class: 'net-chip', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Connection status' }, dot, lbl);
  const pop = h('div', { class: 'net-pop', role: 'dialog', 'aria-label': 'Connection status', hidden: '' });
  const wrap = h('div', { class: 'net-wrap' }, btn, pop); top.insertBefore(wrap, top.querySelector('#refresh'));
  let last = [], busy = false, open = false;
  const paint = () => {
    const s = last.length ? worst(last) : 'ok', bad = last.find(x => x.state === 'bad');
    dot.dataset.s = s; lbl.textContent = s === 'ok' ? 'Online' : s === 'warn' ? 'Slow' : bad && bad.key === 'link' ? 'Offline' : 'Problem';
    if (!open) return;
    pop.replaceChildren(h('div', { class: 'net-h' }, 'Connection status'),
      ...last.map(x => h('div', { class: 'net-row' }, h('span', { class: 'net-dot', 'data-s': x.state }), h('div', {}, h('b', {}, x.name, h('small', {}, ' ' + x.layer)), h('div', { class: 'net-d' }, x.detail)))),
      h('button', { class: 'net-again', type: 'button', onclick: () => check(true) }, busy ? 'Checking…' : 'Check again, including the report service'));
  };
  async function check(withReport) {
    if (busy) return; busy = true; paint();
    try { const keep = withReport ? [] : last.filter(x => x.key === 'rep'); last = [...await runChecks(withReport), ...keep]; } catch { }
    busy = false; paint();
  }
  btn.onclick = () => { open = !open; pop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) { paint(); check(true); } };
  document.addEventListener('click', e => { if (open && !wrap.contains(e.target)) { open = false; pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) btn.click(); });
  window.addEventListener('online', () => check(false)); window.addEventListener('offline', () => check(false));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  check(false); setInterval(() => { if (!document.hidden && !open) check(false); }, 60000);   // the report service is not pinged in the background, so it can still sleep
}
