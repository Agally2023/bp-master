// Live dashboards: listens to Supabase Realtime (Phoenix websocket) and refreshes only the tables that changed.
// Changes are batched (a 20,000-row import arrives as one refresh), and the page that is open redraws when it registered a data listener.
import { S, ensure, invalidate } from './state.js?v=202612091843';
import { db, isDemo } from './db.js?v=202612091843';
const CFG = window.BPM_CONFIG || {};
export const live = { state: 'idle', last: 0, count: 0 };
const emit = () => window.dispatchEvent(new CustomEvent('bpm-live', { detail: live }));
let ws, hb, tokT, retry = 0, ref = 1, pending = new Set(), flushT, stopped = false;
const topic = 'realtime:bpm-live';
const send = (event, payload, tp = topic) => { try { ws.send(JSON.stringify({ topic: tp, event, payload, ref: String(ref++), join_ref: '1' })); } catch { } };
const delta = new Map();   // key -> Map(id -> row | null) row changes since the last refresh; null = deleted
const full = new Set();     // keys that must be fully re-downloaded (missed events after a reconnect, or a very large change)
async function flush() {
  const keys = [...new Set([...pending, ...delta.keys(), ...full])].filter(k => S.loaded.has(k)); pending = new Set(); if (!keys.length) { delta.clear(); full.clear(); return; }
  const refetch = [];
  for (const k of keys) {
    const d = delta.get(k);
    if (full.has(k) || !d || d.size > 3000 || !Array.isArray(S.data[k])) { refetch.push(k); continue; }
    const since = S.since[k] ?? -Infinity, rows = S.data[k], idx = new Map(rows.map((r, i) => [r.id, i]));
    let out = rows, copied = false;
    for (const [id, row] of d) {   // apply the change to the copy already in memory instead of downloading the table again
      const i = idx.get(id);
      if (row === null) { if (i != null) { if (!copied) { out = rows.slice(); copied = true; } out[i] = undefined; } }
      else if (row.iso_year != null && row.iso_year < since) { if (i != null) { if (!copied) { out = rows.slice(); copied = true; } out[i] = undefined; } }
      else if (i != null) { if (!copied) { out = rows.slice(); copied = true; } out[i] = { ...rows[i], ...row }; }
      else { if (!copied) { out = rows.slice(); copied = true; } out.push(row); }
    }
    S.data[k] = copied ? out.filter(r => r !== undefined) : out;
  }
  delta.clear(); full.clear();
  await Promise.all(refetch.map(k => { const since = S.since[k] ?? -Infinity, slim = S.slim.has(k); invalidate(k); return ensure([k], since, slim); }));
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
      const k = t.slice(4), d = m.payload.data || {}, id = (d.record || d.old_record || {}).id;
      if (!full.has(k)) {
        if (id == null || d.errors || !['INSERT', 'UPDATE', 'DELETE'].includes(d.type)) full.add(k);
        else { if (!delta.has(k)) delta.set(k, new Map()); delta.get(k).set(id, d.type === 'DELETE' ? null : d.record); }
      }
      pending.add(k); live.count++; clearTimeout(flushT); flushT = setTimeout(flush, 3000);
    }
  };
  ws.onclose = () => { clearInterval(hb); clearInterval(tokT); live.state = 'off'; emit(); if (!stopped) setTimeout(() => { retry++; connect(); if (retry > 0) { for (const k of S.loaded) { pending.add(k); full.add(k); } clearTimeout(flushT); flushT = setTimeout(flush, 3000); } }, Math.min(30000, 1500 * 2 ** retry)); };
  ws.onerror = () => { try { ws.close(); } catch { } };
}
export function startLive() {
  if (isDemo() || db.mode !== 'live' || ws) return;
  stopped = false; connect();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) { ws = null; connect(); } });
}
