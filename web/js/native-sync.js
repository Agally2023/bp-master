// Automatic sync in the installed apps: no folder is chosen and nothing is uploaded by hand.
//  Windows app: scans this PC's main compartments (Desktop, Documents, Downloads, OneDrive / SharePoint-synced folders).
//  Android app: scans the phone's Documents, Download, Desktop, OneDrive and WhatsApp-documents folders (after a one-time "All files access" switch).
// Files are picked by their markers: a BPM_ name marker first, then the known audit workbook names; each is read once per change and its content
// fingerprint is shared with the other device, so the phone and the PC never load the same file twice.
import { ingest, sha256Hex, wanted, markOf, alreadyLoaded, logAdd } from './folder-sync.js?v=202612101232';
import { S } from './state.js?v=202612101232';

export const NAMES = String.raw`^bpm|masterfile|survival|egg.?collection|hatchery|hatch|pond|biosecurity|best.?practice|incubat|transfer|audit|aqualab|^vf[\s_-]|victory`;
const C = () => window.Capacitor, P = () => { const c = C(); return c?.isNativePlatform?.() && c.nativePromise ? (m, o) => c.nativePromise('BpmFiles', m, o) : null; };
export const kind = () => window.bpmNative ? 'pc' : P() ? 'phone' : null;
export const where = () => kind() === 'pc' ? 'this PC' : 'this phone';
export async function hasAccess() { if (kind() === 'pc') return true; try { return !!(await P()('status', {})).granted; } catch { return false; } }
export async function requestAccess() { await P()('requestAccess', {}); }
async function list() {
  if (kind() === 'pc') return (await window.bpmNative.scan({ names: NAMES })).files;
  return (await P()('scan', { names: NAMES })).files;
}
async function read(f) {
  if (kind() === 'pc') { const u = await window.bpmNative.read(f.path); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }
  const b = atob((await P()('read', { path: f.path })).data), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer;
}
const seenGet = () => { try { return JSON.parse(localStorage.getItem('bpm.native.seen') || '{}'); } catch { return {}; } };
// Returns { files, imported, problems, unchanged, found }
export async function syncNative(onProgress = () => { }) {
  const out = { files: 0, imported: [], problems: [], unchanged: 0, found: 0 };
  if (!(await hasAccess())) { out.problems.push('Allow "All files access" for BP Master (Settings opens), then sync again'); return out; }
  onProgress('Looking through ' + where() + '…');
  const files = (await list()).filter(f => wanted(f.name)).sort((a, b) => (markOf(b.name).marked - markOf(a.name).marked) || b.mtime - a.mtime);
  out.found = files.length; const seen = seenGet();
  for (const f of files) {
    if (Date.now() - f.mtime < 15000) continue;   // still being saved
    const sig = f.size + ':' + f.mtime; if (seen[f.path]?.sig === sig && !S.syncForce) { out.unchanged++; continue; }
    out.files++; onProgress('Reading ' + f.name + '…');
    try {
      const buf = await read(f), hash = await sha256Hex(buf);
      if (seen[f.path]?.hash === hash) { out.unchanged++; }
      else if (await alreadyLoaded(hash)) { out.unchanged++; logAdd(f.name, 'other-device', 0, 'Already loaded (this or another device)'); }
      else {
        const n0 = out.imported.length, p0 = out.problems.length; await ingest(f.name, buf, hash, out, onProgress);
        const rows = out.imported.slice(n0).reduce((a, x) => a + x.rows, 0);
        if (out.imported.length === n0 && out.problems.length === p0) logAdd(f.name, 'skipped', 0, 'No known audit sheet in it');   // a workbook of another kind: not read again until it changes
        else logAdd(f.name, out.problems.length > p0 ? 'review' : 'loaded', rows, out.problems[p0] || '');
      }
      seen[f.path] = { sig, hash };
    } catch (e) { out.problems.push(f.name + ': ' + e.message); logAdd(f.name, 'failed', 0, e.message); }
  }
  try { localStorage.setItem('bpm.native.seen', JSON.stringify(seen)); } catch { }
  return out;
}
