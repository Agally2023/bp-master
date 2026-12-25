// Automatic sync in the installed apps: no folder is chosen and nothing is uploaded by hand.
//  Windows app: scans this PC's main compartments (Desktop, Documents, Downloads, OneDrive / SharePoint-synced folders).
//  Android app: scans the phone's Documents, Download, Desktop, OneDrive and WhatsApp-documents folders (after a one-time "All files access" switch).
// Files are picked by their markers: a BPM_ name marker first, then the known audit workbook names; each is read once per change and its content
// fingerprint is shared with the other device, so the phone and the PC never load the same file twice.
import { ingest, sha256Hex, wanted, markOf, alreadyLoaded, logAdd } from './folder-sync.js?v=202612251159';
import { S } from './state.js?v=202612251159';

export const NAMES = String.raw`^bpm|masterfile|survival|egg.?collection|hatchery|hatch|pond|biosecurity|best.?practice|incubat|transfer|audit|aqualab|^vf[\s_-]|victory|kpi.?pull`;
const C = () => window.Capacitor, P = () => { const c = C(); return c?.isNativePlatform?.() && c.nativePromise ? (m, o) => c.nativePromise('BpmFiles', m, o) : null; };
export const kind = () => window.bpmNative ? 'pc' : P() ? 'phone' : null;
export const where = () => kind() === 'pc' ? 'this PC' : 'this phone';
export async function hasAccess() { if (kind() === 'pc') return true; try { return !!(await P()('status', {})).granted; } catch { return false; } }
export async function requestAccess() { await P()('requestAccess', {}); }
// ---- what to sync: the person ticks the places (Farm Aqua Report, Downloads, Documents, …) before syncing; the choice is remembered on this device
const LOCS = [['farm', 'Farm Aqua Report', /farm.?aqua/i], ['wa', 'WhatsApp documents', /whatsapp/i], ['dl', 'Downloads', /^downloads?$/i], ['od', 'OneDrive / SharePoint folders', /^(onedrive|sharepoint|victory)/i], ['doc', 'Documents', /^documents$/i], ['desk', 'Desktop', /^desktop$/i]];
export const classify = p => { const segs = String(p || '').split(/[\\/]/).filter(Boolean), keys = LOCS.filter(([, , re]) => segs.some(x => re.test(x))).map(l => l[0]); return keys.length ? keys : ['other']; };
const LABEL = Object.fromEntries([...LOCS.map(l => [l[0], l[1]]), ['other', 'Other folders']]);
const CK = 'bpm.sync.locs';
export const chosen = () => { try { const v = JSON.parse(localStorage.getItem(CK) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
export const setChosen = a => { try { localStorage.setItem(CK, JSON.stringify(a)); } catch { } };
// date span: only files saved (last modified) inside it are read. Presets are relative to today; custom has explicit dates.
export const SPANS = [['all', 'Any date'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['year', 'This year'], ['custom', 'Custom dates']];
export const span = () => { try { return JSON.parse(localStorage.getItem('bpm.sync.span') || 'null') || { p: 'all' }; } catch { return { p: 'all' }; } };
export const setSpan = v => { try { localStorage.setItem('bpm.sync.span', JSON.stringify(v)); } catch { } };
export const spanText = (v = span()) => v.p === 'custom' ? `${v.from || 'start'} to ${v.to || 'today'}` : (SPANS.find(x => x[0] === v.p) || SPANS[0])[1].toLowerCase();
export function inSpan(mtime, v = span()) {
  if (!v || v.p === 'all') return true; const day = 864e5, now = Date.now();
  if (v.p === 'year') return mtime >= Date.UTC(new Date().getFullYear(), 0, 1);
  if (v.p === 'custom') return (!v.from || mtime >= Date.parse(v.from)) && (!v.to || mtime < Date.parse(v.to) + day);
  return mtime >= now - Number(v.p) * day;
}
export async function files() { return (await list()).filter(f => wanted(f.name)); }
export function summarise(fs, v) { const cnt = {}; for (const f of fs) if (inSpan(f.mtime, v)) for (const k of classify(f.path)) cnt[k] = (cnt[k] || 0) + 1; return Object.keys(cnt).map(k => ({ key: k, label: LABEL[k], count: cnt[k] })).sort((x, y) => y.count - x.count); }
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
  const pick = chosen(), files = (await list()).filter(f => wanted(f.name) && inSpan(f.mtime) && (!pick || classify(f.path).some(k => pick.includes(k)))).sort((a, b) => (markOf(b.name).marked - markOf(a.name).marked) || b.mtime - a.mtime);
  out.found = files.length; const seen = seenGet();
  if (!files.length) {   // say why, so the person can see which setting hides the files
    const all = await list(), why = [];
    if (!all.length) why.push(kind() === 'pc' ? 'no Excel or CSV files with an audit-style name were found in Desktop, Documents, Downloads or OneDrive' : 'no matching files were found on the phone');
    else {
      const a = all.filter(f => wanted(f.name)); if (all.length && !a.length) why.push('"marked files only" is ON (turn it off, or add a BPM_ marker to the file name)');
      if (a.length && !a.some(f => inSpan(f.mtime))) why.push('the date span is "' + spanText() + '" (set it to Any date)');
      if (a.some(f => inSpan(f.mtime)) && pick) {
        const has = {}; for (const f of a) if (inSpan(f.mtime)) for (const k of classify(f.path)) has[k] = (has[k] || 0) + 1;
        why.push('only these places are ticked: ' + pick.map(k => LABEL[k] || k).join(', ') + '. Files WERE found in: ' + Object.keys(has).map(k => (LABEL[k] || k) + ' (' + has[k] + ')').join(', ') + ' (press "Choose what to sync" and tick them)');
      }
    }
    out.problems.push('No files found: ' + (why.join('; ') || 'nothing matched') + '. File names must contain words like audit, survival, hatchery, pond, transfer, VF_ or KPI Pull.');
  }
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
