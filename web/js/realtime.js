// Live dashboards: listens to Supabase Realtime (Phoenix websocket) and refreshes only the tables that changed.
// Changes are batched (a 20,000-row import arrives as one refresh), and the page that is open redraws when it registered a data listener.
<<<<<<< HEAD
import { S, ensure, invalidate } from './state.js?v=202612071905';
import { db, isDemo } from './db.js?v=202612071905';
=======
import { S, ensure, invalidate } from './state.js?v=202612071905';
import { db, isDemo } from './db.js?v=202612071905';
>>>>>>> 5a3f432 (MATLAB tab: six interactive 3D analyses (response surfaces, pond-by-week mesh, hapa mesh) with objective, formulas, results and .m script export; bundled 3D library)
const CFG = window.BPM_CONFIG || {};
export const live = { state: 'idle', last: 0, count: 0 };
const emit = () => window.dispatchEvent(new CustomEvent('bpm-live', { detail: live }));
let ws, hb, tokT, retry = 0, ref = 1, pending = new Set(), flushT, stopped = false;
const topic = 'realtime:bpm-live';
const send = (event, payload, tp = topic) => { try { ws.send(JSON.stringify({ topic: tp, event, payload, ref: String(ref++), join_ref: '1' })); } catch { } };
async function flush() {
  const keys = [...pending].filter(k => S.loaded.has(k)); pending = new Set(); if (!keys.length) return;
  await Promise.all(keys.map(k => { const since = S.since[k] ?? -Infinity, slim = S.slim.has(k); invalidate(k); return ensure([k], since, slim); }));
  live.last = Date.now(); emit(); S.dataListeners.forEach(f => f());
}
function connect() {
  if (stopped || !db.tok) return;
  live.state = 'connecting'; emit();
  ws = new WebSocket(`${CFG.SUPABASE_URL.replace(/^http/, 'ws').replace(/\/$/, '')}/realtime/v1/websocket?apikey=${CFG.SUPABASE_ANON_KEY}&vsn=1.0.0`);
  ws.onopen = () => {
    send('phx_join', { config: { postgres_changes: [{ event: '*', schema: 'public' }], broadcast: { self: false }, presence: { key: '' }, private: false }, access_token: db.tok });
    hb = setInterval(() => send('heartbeat', {}, 'phoenix'), 25000);
    tokT = setInterval(() => { if (db.tok) send('access_token', { access_token: db.tok }); }, 5 * 60000);
  };
  ws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.event === 'phx_reply' && m.topic === topic) { if (m.payload?.status === 'ok') { live.state = 'live'; retry = 0; emit(); } else { live.state = 'error'; emit(); } }
    else if (m.event === 'postgres_changes') {
      const t = m.payload?.data?.table || ''; if (!t.startsWith('bpm_')) return;
      pending.add(t.slice(4)); live.count++; clearTimeout(flushT); flushT = setTimeout(flush, 3000);
    }
  };
  ws.onclose = () => { clearInterval(hb); clearInterval(tokT); live.state = 'off'; emit(); if (!stopped) setTimeout(() => { retry++; connect(); if (retry > 0) { for (const k of S.loaded) pending.add(k); clearTimeout(flushT); flushT = setTimeout(flush, 3000); } }, Math.min(30000, 1500 * 2 ** retry)); };
  ws.onerror = () => { try { ws.close(); } catch { } };
}
export function startLive() {
  if (isDemo() || db.mode !== 'live' || ws) return;
  stopped = false; connect();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) { ws = null; connect(); } });
}
