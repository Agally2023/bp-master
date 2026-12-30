// Data layer. DemoDB = in-memory (nothing persisted, nothing leaves the browser). SupabaseDB = RLS-protected REST.
const CFG = window.BPM_CONFIG || {};
export const isDemo = () => !CFG.SUPABASE_URL;
const uuid = () => crypto.randomUUID();
const P = 'bpm_', BUCKET = 'bpm-report-images';   // all BP Master tables/buckets are prefixed (the Supabase project is shared with another app)

// short, readable device label from the browser's user agent, for the sign-in log
export function deviceLabel(ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '')) {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X/i.test(ua) ? 'Mac' : /CrOS/i.test(ua) ? 'ChromeOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown device';
  const br = /Electron/i.test(ua) ? 'Desktop app' : /; wv\)|BPMasterApp/i.test(ua) ? 'Android app' : /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return br + ' on ' + os;
}
class DemoDB {
  constructor() { this.mode = 'demo'; this.t = {}; this.user = null; this.batchesL = []; this.reports = []; this.users = [{ id: 'demo', email: 'admin@demo.local', full_name: 'Demo admin', role: 'admin', active: true, status: 'active', requested_at: '2026-11-01T08:00:00Z' }, { id: 'u2', email: 'auditor.one@example.com', full_name: 'Auditor One', role: 'auditor', active: false, status: 'pending', requested_at: '2026-11-18T09:30:00Z' }, { id: 'u3', email: 'auditor.two@example.com', full_name: 'Auditor Two', role: 'auditor', active: true, status: 'active', requested_at: '2026-11-05T10:00:00Z' }]; this.sections = []; this.images = []; this.auditL = []; }
  async init() {
    try { const r = await fetch('demo-data.json', { cache: 'no-store' }); if (r.ok) this.t = await r.json(); } catch { /* no seed file */ }
  }
  async signIn(email) { this.user = { id: 'demo', email: email || 'admin@demo.local', name: 'Demo admin', role: 'admin' }; await this.logEvent('sign_in'); return { user: this.user }; }
  async logEvent(event) { (this.t.login_log ||= []).unshift({ id: Date.now(), at: new Date().toISOString(), user_id: 'demo', email: this.user?.email, full_name: this.user?.name, role: this.user?.role, event, device: deviceLabel() }); }
  async loginLog(sinceIso) { return (this.t.login_log || []).filter(r => r.at >= sinceIso); }
  async signUp(name, email) { return { created: true, needsConfirm: false }; }
  async requestPasswordReset() { }
  takeRecovery() { return null; }
  async updatePassword() { }
  async listUsers() { return this.users.map(u => ({ ...u })); }
  async updateUser(id, patch) {
    const u = this.users.find(x => x.id === id), me = id === this.user?.id;
    if (me && ('active' in patch || 'role' in patch)) throw new Error('You cannot change your own access');
    if (u.role === 'admin' && u.active && (patch.role && patch.role !== 'admin' || patch.active === false) && this.users.filter(x => x.role === 'admin' && x.active && x.id !== id).length === 0) throw new Error('There must be at least one active administrator');
    Object.assign(u, patch); return { ...u };
  }
  async removeUser(id) { if (id === this.user?.id) throw new Error('You cannot change your own access'); this.users = this.users.filter(x => x.id !== id); }
  async signOut(event) { if (event && this.user) await this.logEvent(event); this.user = null; }
  async load(table, filter = '', cols = '*') { const m = /iso_year=gte\.(\d+)/.exec(filter); const rows = (this.t[table] || []).slice(); return m ? rows.filter(r => r.iso_year == null || r.iso_year >= +m[1]) : rows; }
  async recent(table, df, n = 100) { const all = (this.t[table] || []).slice().sort((a, b) => String(b[df] || '').localeCompare(String(a[df] || ''))); return { rows: all.slice(0, n), total: all.length }; }
  async insert(table, rows, o = {}) {
    const cur = (this.t[table] ||= []); const idx = new Map(cur.map((r, i) => [r.row_hash, i])); let n = 0, u = 0;
    for (const r of rows) { if (idx.has(r.row_hash)) { if (o.merge && this.user?.role === 'admin') { cur[idx.get(r.row_hash)] = { ...cur[idx.get(r.row_hash)], ...r }; u++; } continue; } idx.set(r.row_hash, cur.length); cur.push({ id: uuid(), ...r }); n++; }
    return { inserted: n, updated: u, skipped: rows.length - n - u };
  }
  async rangeRows(table, df, from, to) { return (this.t[table] || []).filter(r => !df || (r[df] != null && (from == null || String(r[df]) >= from) && (to == null || String(r[df]) <= to))); }
  async deleteRows(table, df, from, to) { if (this.user?.role !== 'admin') throw new Error('Only an administrator can overwrite stored data'); const keep = [], gone = []; for (const r of (this.t[table] || [])) (!df || (r[df] != null && (from == null || String(r[df]) >= from) && (to == null || String(r[df]) <= to)) ? gone : keep).push(r); this.t[table] = keep; return gone.length; }
  async batches() { return this.batchesL.slice().reverse(); }
  async hashKnown(h) { return this.batchesL.some(x => String(x.file_sha256 || '').startsWith(h + ':')); }
  async recordBatch(b) { if (this.batchesL.some(x => x.module === b.module && x.file_sha256 === b.file_sha256)) return false; this.batchesL.push({ id: uuid(), created_at: new Date().toISOString(), ...b }); return true; }
  async syncFiles() { return { demo: true }; }
  async pushFile() { return { status: 'ok', message: 'demo' }; }
  async audit(action, entity, entity_id, meta) { this.auditL.push({ at: new Date().toISOString(), action, entity, entity_id, meta }); }
  // voice comments on slides and the MP4 videos (demo mode keeps them in memory only)
  async audioList(y, w) { return Object.keys(this._aud || {}).filter(k => k.startsWith(`${y}-${w}/`)).map(k => ({ key: k.split('/')[1].replace(/\.[^.]+$/, ''), path: k, name: k.split('/')[1] })); }
  async audioPut(y, w, key, blob, ext) { this._aud = this._aud || {}; const path = `${y}-${w}/${key}.${ext}`; this._aud[path] = blob; return path; }
  async audioBlob(path) { return (this._aud || {})[path]; }
  async audioDelete(path) { delete (this._aud || {})[path]; }
  async videosList() { return []; }
  async videoBlob() { throw new Error('Videos are made by the report service; connect Supabase to use them.'); }
  async videoDelete() { }
  async videoPut() { throw new Error('Connect Supabase to keep videos.'); }
  async approvedReports() { return this.reports.filter(r => ['approved', 'exported'].includes(r.status)).sort((a, b) => b.iso_year - a.iso_year || b.iso_week - a.iso_week); }
  async report(y, w, create) {
    let r = this.reports.find(x => x.iso_year === y && x.iso_week === w);
    if (!r && create) { r = { id: uuid(), iso_year: y, iso_week: w, status: 'draft' }; this.reports.push(r); }
    return r ? { report: r, sections: this.sections.filter(s => s.report_id === r.id), images: this.images.filter(i => i.report_id === r.id) } : null;
  }
  async saveSection(rid, key, patch) { let s = this.sections.find(x => x.report_id === rid && x.section_key === key); if (!s) { s = { report_id: rid, section_key: key, comment: '', include: true }; this.sections.push(s); } Object.assign(s, patch); return s; }
  async setStatus(rid, status) { const r = this.reports.find(x => x.id === rid); r.status = status; return r; }
  async putImage(rid, key, slot, kind, file) {
    this.images = this.images.filter(i => !(i.report_id === rid && i.section_key === key && i.slot === slot));
    const im = { id: uuid(), report_id: rid, section_key: key, slot, kind, storage_path: URL.createObjectURL(file), caption: '' }; this.images.push(im); return im;
  }
  async setCaption(im, caption) { im.caption = caption; return im; }
  async removeImage(im) { this.images = this.images.filter(i => i.id !== im.id); }
  async imageUrl(im) { return im.storage_path; }
  async bioPhotos() { return []; }
  async bioPhotoUrl() { return ''; }
  async pondPhotos() { return (this.pp ||= []).slice().sort((a, b) => String(b.photo_date).localeCompare(String(a.photo_date))); }
  async addPondPhoto(file, pond, stage, date) { const r = { id: uuid(), pond, stage, photo_date: date, storage_path: URL.createObjectURL(file) }; (this.pp ||= []).push(r); return r; }
  async removePondPhoto(r) { this.pp = (this.pp || []).filter(x => x.id !== r.id); }
  async pondPhotoUrl(r) { return r.storage_path; }
  async hygienePhotos() { return (this.hp ||= []).slice().sort((a, b) => String(b.photo_date).localeCompare(String(a.photo_date))); }
  async addHygienePhoto(file, area, item, status, date) { const r = { id: uuid(), area, item, status, photo_date: date, storage_path: URL.createObjectURL(file) }; (this.hp ||= []).push(r); return r; }
  async removeHygienePhoto(r) { this.hp = (this.hp || []).filter(x => x.id !== r.id); }
  async hygienePhotoUrl(r) { return r.storage_path; }
}

class SupabaseDB {
  constructor() { this.mode = 'live'; this.base = CFG.SUPABASE_URL.replace(/\/$/, ''); this.key = CFG.SUPABASE_ANON_KEY; this.tok = null; this.user = null; this.exp = 0; }
  async init() { /* memory-only session: nothing to restore */ }
  _h(extra) { return { apikey: this.key, Authorization: 'Bearer ' + (this.tok || this.key), 'Content-Type': 'application/json', ...extra }; }
  async _f(path, opt = {}) {
    if (this.tok && Date.now() > this.exp - 60000 && this.refresh_token && !opt.noRefresh) await this._refresh();
    let r; const get = (!opt.method || opt.method === 'GET') || !!opt.retry;   // opt.retry marks an idempotent write (imports skip rows already stored)
    for (let a = 0; ; a++) {   // a dropped connection ("Failed to fetch", common on mobile data) is retried for reads
      try { r = await fetch(this.base + path, { ...opt, headers: this._h(opt.headers) }); break; }
      catch (e) { if (!get || a >= 3) throw new Error('Could not reach the server. Check your connection and try again.'); await new Promise(res => setTimeout(res, 600 * (a + 1))); }
    }
    if (!r.ok) { let m = r.statusText; try { const j = await r.json(); m = j.msg || j.message || j.error_description || j.error || m; } catch { } throw new Error(m || ('HTTP ' + r.status)); }
    return r;
  }
  _set(j) { this.tok = j.access_token; this.refresh_token = j.refresh_token; this.exp = Date.now() + (j.expires_in || 3600) * 1000; if (j.user) this.authUser = j.user; }
  async _refresh() { const r = await this._f('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: this.refresh_token }), noRefresh: true }); this._set(await r.json()); }
  async signIn(email, password) {
    let r; try { r = await this._f('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }), noRefresh: true }); } catch (e) { this._logFail(email, /invalid login/i.test(e.message) ? 'Wrong email or password' : e.message); throw e; }
    this._set(await r.json());
    if (!(window.BPM_CONFIG || {}).MFA_REQUIRED) return await this._finishSignIn();   // two-step verification switched off
    const factors = (this.authUser.factors || []).filter(f => f.factor_type === 'totp' && f.status === 'verified');
    if (factors.length) return { mfa: { factorId: factors[0].id } };
    const e = await (await this._f('/auth/v1/factors', { method: 'POST', body: JSON.stringify({ factor_type: 'totp', friendly_name: 'BP Master ' + Date.now() }) })).json();
    // The REST endpoint returns the QR as a raw <svg> string (only supabase-js adds a data: prefix), so build the data URI here.
    const q = e.totp.qr_code || '';
    const qr = /^data:/i.test(q) ? q : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q);
    return { mfa: { factorId: e.id, enroll: { qr, secret: e.totp.secret } } };
  }
  async verifyMfa(factorId, code) {
    const c = await (await this._f(`/auth/v1/factors/${factorId}/challenge`, { method: 'POST', body: '{}' })).json();
    let v; try { v = await this._f(`/auth/v1/factors/${factorId}/verify`, { method: 'POST', body: JSON.stringify({ challenge_id: c.id, code }) }); } catch (e) { this._logFail(this.authUser?.email, 'Wrong two-step code'); throw e; }
    this._set(await v.json());
    return await this._finishSignIn();
  }
  // Website updates reload the page, and the session is memory-only by design. Just before that reload the refresh token is parked in sessionStorage for 3 minutes so the user stays signed in.
  saveResume() { try { if (this.refresh_token) sessionStorage.setItem('bpm_resume', JSON.stringify({ rt: this.refresh_token, t: Date.now() })); } catch { } }
  async resume() {
    let o = null; try { o = JSON.parse(sessionStorage.getItem('bpm_resume') || 'null'); sessionStorage.removeItem('bpm_resume'); } catch { }
    if (!o || !o.rt || Date.now() - o.t > 180000) return false;
    try { this.refresh_token = o.rt; this._resumed = true; await this._refresh(); await this._finishSignIn(); return !!this.user; } catch { this.tok = this.refresh_token = this.user = null; return false; }
  }
  async _finishSignIn() {
    const me = this.authUser && this.authUser.id ? this.authUser : await (await this._f('/auth/v1/user')).json();   // the token response already carries the user
    let p = (await (await this._f(`/rest/v1/${P}profiles?id=eq.${me.id}&select=full_name,role,active,status`)).json())[0];
    if (!p) {   // first verified sign-in of a new account: file an access request for the administrator
      const name = (me.user_metadata && me.user_metadata.full_name) || me.email;
      await this._f(`/rest/v1/rpc/bpm_request_access`, { method: 'POST', body: JSON.stringify({ p_name: name }) });
      await this.signOut(); throw new Error('Request sent. An administrator must approve your account before you can use BP Master. You will be able to sign in once approved.');
    }
    if (!p.active) { const st = p.status; this._logFail(me.email, st === 'disabled' ? 'Disabled account tried to sign in' : 'Signed in before administrator approval'); await this.signOut(); throw new Error(st === 'disabled' ? 'This account has been disabled. Contact the administrator.' : 'Your account is still waiting for administrator approval.'); }
    this.user = { id: me.id, email: me.email, name: p.full_name, role: p.role }; this.logEvent(this._resumed ? 'session_resumed' : 'sign_in'); this._resumed = false; return { user: this.user };
  }
  // sign-in activity log: best effort, never blocks or breaks signing in
  async logEvent(event) { try { const u = this.user; await this._f(`/rest/v1/${P}login_log`, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: u.id, email: u.email, full_name: u.name, role: u.role, event, device: deviceLabel(), user_agent: String(navigator.userAgent || '').slice(0, 300) }) }); } catch { } }
  // a failed attempt: the person is not signed in, so the server function records it together with the address the request came from
  _logFail(email, detail) { if (/^could not reach/i.test(String(detail))) return; this._f('/rest/v1/rpc/bpm_log_failed_login', { method: 'POST', noRefresh: true, body: JSON.stringify({ p_email: email || '', p_detail: String(detail || '').slice(0, 200), p_device: deviceLabel(), p_ua: String(navigator.userAgent || '').slice(0, 300) }) }).catch(() => { }); }
  async loginLog(sinceIso) { return await (await this._f(`/rest/v1/${P}login_log?select=*&at=gte.${encodeURIComponent(sinceIso)}&order=at.desc&limit=1000`)).json(); }
  // ---- forgot password: Supabase emails a link that returns here as #access_token=...&type=recovery ----
  async requestPasswordReset(email) {
    const back = encodeURIComponent(location.origin + location.pathname);
    await this._f('/auth/v1/recover?redirect_to=' + back, { method: 'POST', noRefresh: true, body: JSON.stringify({ email }) });
  }
  takeRecovery(hash) {   // returns null (not a recovery link), { error } (expired/invalid link) or { ok: true }
    const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    if (q.get('error') || q.get('error_description')) return { error: (q.get('error_description') || 'This reset link is invalid or has expired').replace(/\.?$/, '.') + ' Request a new link from the sign-in page.' };
    if (q.get('type') !== 'recovery' || !q.get('access_token')) return null;
    this._set({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: Number(q.get('expires_in')) || 3600 });
    return { ok: true };
  }
  async updatePassword(password) {
    await this._f('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) });
    await this.signOut();   // the user signs in normally with the new password (profile approval checks still apply)
  }
  async signUp(name, email, password) {
    const r = await this._f('/auth/v1/signup', { method: 'POST', noRefresh: true, body: JSON.stringify({ email, password, data: { full_name: name } }) });
    const j = await r.json(); return { created: true, needsConfirm: !j.access_token };
  }
  async listUsers() { return this.load('profiles', '&order=requested_at.desc'); }
  async updateUser(id, patch) { const r = await this._f(`/rest/v1/${P}profiles?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) }); const j = await r.json(); if (!j.length) throw new Error('Not allowed'); return j[0]; }
  async removeUser(id) { const r = await this._f(`/rest/v1/${P}profiles?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }); if (!(await r.json()).length) throw new Error('Not allowed'); }
  async signOut(event) { try { if (event && this.user) await this.logEvent(event); } catch { } try { if (this.tok) await this._f('/auth/v1/logout', { method: 'POST', noRefresh: true }); } catch { } this.tok = this.refresh_token = this.user = null; }
  async load(table, filter = '', cols = '*') {
    // First page also returns the total (Content-Range); the remaining pages are then fetched in parallel instead of one after another.
    const PG = 1000, url = `/rest/v1/${P}${table}?select=${cols}${filter}`;
    const page = (from, extra) => this._f(url, { headers: { Range: `${from}-${from + PG - 1}`, 'Range-Unit': 'items', ...extra } });
    const r0 = await page(0, { Prefer: 'count=exact' }); const first = await r0.json();
    if (first.length < PG) return first;
    const total = Number((r0.headers.get('content-range') || '').split('/')[1]);
    if (!Number.isFinite(total)) {   // total not readable: fall back to sequential paging
      const out = first.slice(); for (let from = PG; ; from += PG) { const j = await (await page(from)).json(); out.push(...j); if (j.length < PG) break; }
      return out;
    }
    const starts = []; for (let f = PG; f < total; f += PG) starts.push(f);
    const rest = await Promise.all(starts.map(async f => (await page(f)).json()));
    return first.concat(...rest);
  }
  async recent(table, dateField, n = 100) {   // latest n rows + total count, without downloading the whole table
    const r = await this._f(`/rest/v1/${P}${table}?select=*&order=${dateField || 'created_at'}.desc.nullslast`, { headers: { Range: `0-${n - 1}`, 'Range-Unit': 'items', Prefer: 'count=exact' } });
    const rows = await r.json(); const total = Number((r.headers.get('content-range') || '').split('/')[1]);
    return { rows, total: Number.isFinite(total) ? total : rows.length };
  }
  async insert(table, rows, o = {}) {
    const merge = o.merge && this.user?.role === 'admin'; let n = 0, u = 0; for (let i = 0; i < rows.length; i += 200) {
      const r = await this._f(`/rest/v1/${P}${table}?on_conflict=row_hash&select=row_hash`, { method: 'POST', headers: { Prefer: (merge ? 'resolution=merge-duplicates' : 'resolution=ignore-duplicates') + ',return=representation' }, body: JSON.stringify(rows.slice(i, i + 200)), retry: true });
      const j = await r.json(); n += j.length;
    }
    return merge ? { inserted: n, updated: 0, skipped: rows.length - n, note: 'merged' } : { inserted: n, updated: 0, skipped: rows.length - n };
  }
  _rng(df, from, to) { return !df ? '&row_hash=not.is.null' : `&${df}=not.is.null${from != null ? `&${df}=gte.${encodeURIComponent(from)}` : ''}${to != null ? `&${df}=lte.${encodeURIComponent(to)}` : ''}`; }
  async rangeRows(table, df, from, to) { return this.load(table, this._rng(df, from, to)); }                                  // the rows an overwrite would remove (kept so a failed import can put them back)
  async deleteRows(table, df, from, to) {
    if (this.user?.role !== 'admin') throw new Error('Only an administrator can overwrite stored data');
    const r = await this._f(`/rest/v1/${P}${table}?select=row_hash${this._rng(df, from, to)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }); return (await r.json()).length;
  }
  async hashKnown(h) { try { const r = await this._f(`/rest/v1/${P}import_batches?select=id&file_sha256=like.${encodeURIComponent(h + ':*')}&limit=1`); return (await r.json()).length > 0; } catch { return false; } }   // another device already loaded this exact file
  async batches() { return this.load('import_batches', '&order=created_at.desc&limit=50').then(r => r.slice(0, 50)); }
  async recordBatch(b) { try { await this._f(`/rest/v1/${P}import_batches`, { method: 'POST', body: JSON.stringify(b) }); this.pqcLedger('import', `${b.module}`, { module: b.module, file_sha256: b.file_sha256, rows_read: b.rows_read, rows_loaded: b.rows_loaded, filename: b.filename }); return true; } catch (e) { if (/duplicate|unique|409/i.test(e.message)) return false; throw e; } }
  async pushFile(key, file) {   // sends a Quality Control workbook from this computer to qc-sync (push mode); the function checks the signed-in role
    if (this.tok && Date.now() > this.exp - 60000 && this.refresh_token) await this._refresh();
    const r = await fetch(this.base + '/functions/v1/qc-sync?push=1&source=' + encodeURIComponent(key), { method: 'POST', headers: this._h({ 'Content-Type': 'application/octet-stream', 'x-modified': new Date(file.lastModified || Date.now()).toISOString() }), body: file });
    let j = {}; try { j = await r.json(); } catch { }
    const res = j.results?.[0]; if (!r.ok || res?.status === 'error') throw new Error(res?.message || j.error || 'HTTP ' + r.status);
    return res;
  }
  async syncFiles() {   // Edge Function qc-sync: pulls changed Quality Control workbooks from SharePoint (admin/auditor only; checked server-side)
    if (this.tok && Date.now() > this.exp - 60000 && this.refresh_token) await this._refresh();
    const r = await fetch(this.base + '/functions/v1/qc-sync', { method: 'POST', headers: this._h(), body: '{}' });
    let j = {}; try { j = await r.json(); } catch { }
    if (r.status === 503) return { notConfigured: true };
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }
  async audit(action, entity, entity_id, meta) { try { await this._f(`/rest/v1/${P}audit_log`, { method: 'POST', body: JSON.stringify({ action, entity, entity_id: String(entity_id ?? ''), meta: meta || {} }) }); } catch { } }
  // voice comments on slides (bucket bpm-report-audio, one file per slide: <year>-<week>/<section>.<ext>) and MP4 videos (bucket bpm-report-videos, week-<year>-<week>.mp4)
  async _list(bucket, prefix) { const r = await this._f(`/storage/v1/object/list/${bucket}`, { method: 'POST', body: JSON.stringify({ prefix, limit: 500, sortBy: { column: 'updated_at', order: 'desc' } }) }); return (await r.json()).filter(o => o.name && o.id); }
  async audioList(y, w) { return (await this._list('bpm-report-audio', `${y}-${w}`)).map(o => ({ key: o.name.replace(/\.[^.]+$/, ''), path: `${y}-${w}/${o.name}`, name: o.name })); }
  async audioPut(y, w, key, blob, ext) {
    const old = await this.audioList(y, w); for (const o of old.filter(o => o.key === key)) await this.audioDelete(o.path).catch(() => { });
    const path = `${y}-${w}/${key}.${ext}`; await this._f(`/storage/v1/object/bpm-report-audio/${path}`, { method: 'POST', headers: { 'Content-Type': blob.type.split(';')[0] || 'audio/webm', 'x-upsert': 'true' }, body: blob }); return path;
  }
  async audioBlob(path) { return await (await this._f(`/storage/v1/object/authenticated/bpm-report-audio/${path}`)).blob(); }
  async audioDelete(path) { await this._f(`/storage/v1/object/bpm-report-audio/${path}`, { method: 'DELETE' }); }
  async videosList() { return (await this._list('bpm-report-videos', '')).map(o => ({ path: o.name, name: o.name, size: o.metadata?.size, updated: o.updated_at })); }
  async videoBlob(path) { return await (await this._f(`/storage/v1/object/authenticated/bpm-report-videos/${path}`)).blob(); }
  async videoPut(path, blob) { await this._f(`/storage/v1/object/bpm-report-videos/${path}`, { method: 'POST', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: blob }); }
  async videoDelete(path) { await this._f(`/storage/v1/object/bpm-report-videos/${path}`, { method: 'DELETE' }); }
  async approvedReports() { return (await (await this._f(`/rest/v1/${P}reports?status=in.(approved,exported)&select=*&order=iso_year.desc,iso_week.desc`)).json()) || []; }
  async report(y, w, create) {
    let r = (await (await this._f(`/rest/v1/${P}reports?iso_year=eq.${y}&iso_week=eq.${w}&select=*`)).json())[0];
    if (!r && create) r = (await (await this._f(`/rest/v1/${P}reports`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ iso_year: y, iso_week: w }) })).json())[0];
    if (!r) return null;
    let [sections, images] = await Promise.all([this.load('report_sections', `&report_id=eq.${r.id}`), this.load('report_images', `&report_id=eq.${r.id}`)]);
    const sealed = sections.filter(x => typeof x.comment === 'string' && x.comment.startsWith('pqc1.'));
    if (sealed.length) { try { const o = await this.pqcOpen('report-comment', sealed.map(x => x.comment)); sealed.forEach((x, i) => { x.comment = o[i]; }); } catch (e) { sealed.forEach(x => { x.comment = '[sealed: could not be opened - ' + e.message + ']'; x.locked_sealed = true; }); } }
    return { report: r, sections, images };
  }
  // ---- post-quantum layer: the report service (ML-KEM-768 sealing, ML-DSA-65 signed ledger). Failure never blocks the user's work.
  _pqc(path, body) { const u = new URL((window.BPM_CONFIG || {}).REPORT_API_URL || 'https://x.invalid'); return fetch(u.origin + '/pqc/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.tok }, body: JSON.stringify(body) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; }); }
  aiComment(title, text, facts) { return this._pqc('../ai/comment', { title, text, facts }).then(r => r.text); }
  async pqcSeal(ctx, items) { return (await this._pqc('seal', { ctx, items })).items; }
  async pqcOpen(ctx, items) { return (await this._pqc('open', { ctx, items })).items; }
  pqcLedger(kind, ref, subject) { if (this.user?.role !== 'admin') return; this._pqc('ledger', { kind, ref, subject }).catch(e => console.warn('ledger not written', e.message)); }
  async pqcVerify() { return this._pqc('verify', {}); }
  async saveSection(rid, key, patch) {
    if (typeof patch.comment === 'string' && patch.comment && this.user?.role === 'admin') { try { patch = { ...patch, comment: (await this.pqcSeal('report-comment', [patch.comment]))[0] }; } catch (e) { console.warn('comment left unsealed', e.message); } }
    const r = await this._f(`/rest/v1/${P}report_sections?on_conflict=report_id,section_key`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ report_id: rid, section_key: key, ...patch, updated_at: new Date().toISOString() }) });
    return (await r.json())[0];
  }
  async setStatus(rid, status) {
    const body = { status }; if (status === 'approved') { body.approved_at = new Date().toISOString(); body.approved_by = this.user.id; }
    const r = await this._f(`/rest/v1/${P}reports?id=eq.${rid}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) }); const row = (await r.json())[0];
    if (status === 'approved' && row) this.pqcLedger('approval', `${row.iso_year}-W${row.iso_week}`, { report_id: rid, status, approved_at: body.approved_at, by: this.user.id });
    return row;
  }
  async putImage(rid, key, slot, kind, file) {
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, ''), path = `${rid}/${key}-${slot}-${uuid()}.${ext}`;
    await this._f(`/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file });
    const r = await this._f(`/rest/v1/${P}report_images?on_conflict=report_id,section_key,slot`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ report_id: rid, section_key: key, slot, kind, storage_path: path, caption: '' }) });
    return (await r.json())[0];
  }
  async setCaption(im, caption) { await this._f(`/rest/v1/${P}report_images?id=eq.${im.id}`, { method: 'PATCH', body: JSON.stringify({ caption }) }); }
  async removeImage(im) { await this._f(`/rest/v1/${P}report_images?id=eq.${im.id}`, { method: 'DELETE' }); try { await this._f(`/storage/v1/object/${BUCKET}/${im.storage_path}`, { method: 'DELETE' }); } catch { } }
  // Photos are downloaded through fetch (allowed by connect-src) and shown from a blob: URL, so they display whatever the page's image policy is and keep working after the 5-minute signed link expires
  async _blob(url) { this._bl ||= new Map(); if (this._bl.has(url)) return this._bl.get(url); const r = await fetch(url); if (!r.ok) throw new Error('Photo could not be loaded (' + r.status + ')'); const u = URL.createObjectURL(await r.blob()); this._bl.set(url, u); return u; }
  async imageUrl(im) { const j = await (await this._f(`/storage/v1/object/sign/${BUCKET}/${im.storage_path}`, { method: 'POST', body: JSON.stringify({ expiresIn: 300 }) })).json(); return this._blob(this.base + '/storage/v1' + j.signedURL); }
  async _sign(bucket, path) { const j = await (await this._f(`/storage/v1/object/sign/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: JSON.stringify({ expiresIn: 300 }) })).json(); return this._blob(this.base + '/storage/v1' + j.signedURL); }
  // Biosecurity dashboard photos (table bio_photos, private bucket biosecurity-photos) for a date range
  async bioPhotos(from, to) { return (await this._f(`/rest/v1/bio_photos?select=id,log_date,location,item,note,file_path&log_date=gte.${from}&log_date=lte.${to}&order=log_date.desc,id.desc`)).json(); }
  async bioPhotoUrl(path) { return this._sign('biosecurity-photos', path); }
  async pondPhotos() { return (await this._f(`/rest/v1/${P}pond_photos?select=*&order=photo_date.desc,created_at.desc&limit=500`)).json(); }
  async addPondPhoto(file, pond, stage, date) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, ''), path = `pond/${uuid()}.${ext}`;
    await this._f(`/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file });
    const r = await this._f(`/rest/v1/${P}pond_photos`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ pond, stage: stage || null, photo_date: date, storage_path: path }) });
    return (await r.json())[0];
  }
  async removePondPhoto(r) { await this._f(`/rest/v1/${P}pond_photos?id=eq.${r.id}`, { method: 'DELETE' }); try { await this._f(`/storage/v1/object/${BUCKET}/${r.storage_path}`, { method: 'DELETE' }); } catch { } }
  async pondPhotoUrl(r) { return this._sign(BUCKET, r.storage_path); }
  async hygienePhotos() { return (await this._f(`/rest/v1/${P}hygiene_photos?select=*&order=photo_date.desc,created_at.desc&limit=500`)).json(); }
  async addHygienePhoto(file, area, item, status, date) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, ''), path = `hygiene/${uuid()}.${ext}`;
    await this._f(`/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file });
    const r = await this._f(`/rest/v1/${P}hygiene_photos`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ area, item: item || null, status: status || null, photo_date: date, storage_path: path }) });
    return (await r.json())[0];
  }
  async removeHygienePhoto(r) { await this._f(`/rest/v1/${P}hygiene_photos?id=eq.${r.id}`, { method: 'DELETE' }); try { await this._f(`/storage/v1/object/${BUCKET}/${r.storage_path}`, { method: 'DELETE' }); } catch { } }
  async hygienePhotoUrl(r) { return this._sign(BUCKET, r.storage_path); }
}
export const db = isDemo() ? new DemoDB() : new SupabaseDB();
