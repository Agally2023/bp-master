// BP Master for Windows: a real installed app (own window, icon, taskbar entry) that opens the live BP Master, so every release reaches the app at once.
const { app, BrowserWindow, shell, session, Menu, ipcMain } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const START = process.env.BPM_URL || 'https://bp-master.steveochieng299.workers.dev/';
const HOME = new URL(START).hostname;
const POPUP_OK = new Set([HOME, 'login.microsoftonline.com']);       // Microsoft sign-in popup for the SharePoint sync

if (!app.requestSingleInstanceLock()) app.quit();
let win;
function create() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#111111', icon: path.join(__dirname, 'icon.png'), title: 'BP Master',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js') } });
  Menu.setApplicationMenu(null);
  win.webContents.setUserAgent(win.webContents.getUserAgent() + ' BPMasterApp/' + app.getVersion());
  win.loadURL(START);
  win.webContents.on('did-fail-load', (_e, code, _d, _u, isMain) => { if (isMain && code !== -3) win.loadFile(path.join(__dirname, 'offline.html')); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = ''; try { host = new URL(url).hostname; } catch { }
    if (POPUP_OK.has(host)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 700, autoHideMenuBar: true, parent: win } };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { try { if (new URL(url).hostname !== HOME && !url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } } catch { e.preventDefault(); } });
}
// ---- automatic file sync: the main compartments of this PC are scanned for the audit workbooks, no folder has to be chosen
const EXT = /\.(xls|xlsx|xlsm|xlsb|csv)$/i, SKIP = /^(node_modules|appdata|\$recycle\.bin|windows|program files.*|\.git)$/i, MAXF = 60e6;
function roots() {
  const set = new Set(), add = p => { try { if (p && fs.statSync(p).isDirectory()) set.add(fs.realpathSync(p)); } catch { } };
  const h = os.homedir(); ['Desktop', 'Documents', 'Downloads'].forEach(n => add(path.join(h, n)));
  ['desktop', 'documents', 'downloads'].forEach(k => { try { add(app.getPath(k)); } catch { } });
  [process.env.OneDrive, process.env.OneDriveCommercial, process.env.OneDriveConsumer].forEach(add);
  try { fs.readdirSync(h).filter(n => /^OneDrive|sharepoint|victory/i.test(n)).forEach(n => add(path.join(h, n))); } catch { }
  return [...set];
}
function inRoots(p) { try { const r = fs.realpathSync(p).toLowerCase(); return roots().some(d => r.startsWith(d.toLowerCase() + path.sep)); } catch { return false; } }
const trusted = e => { try { return new URL(e.senderFrame.url).hostname === HOME; } catch { return false; } };
ipcMain.handle('bpm:scan', (e, opts) => {
  if (!trusted(e)) throw new Error('not allowed');
  let names; try { names = new RegExp(String((opts && opts.names) || '.').slice(0, 400), 'i'); } catch { names = /./; }
  const out = [], seen = new Set();
  const walk = (dir, depth) => {
    if (out.length >= 5000 || depth > 6) return; let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list) {
      if (d.name.startsWith('.') || d.name.startsWith('~$')) continue; const full = path.join(dir, d.name);
      if (d.isDirectory()) { if (!SKIP.test(d.name)) walk(full, depth + 1); }
      else if (EXT.test(d.name) && names.test(d.name)) { try { const st = fs.statSync(full), key = full.toLowerCase(); if (!seen.has(key) && st.size <= MAXF) { seen.add(key); out.push({ path: full, name: d.name, size: st.size, mtime: st.mtimeMs }); } } catch { } }
    }
  };
  roots().forEach(r => walk(r, 0));
  // newest first, then the newest 400: old files found earlier in the walk must never crowd out today's files
  out.sort((a, b) => b.mtime - a.mtime); return { files: out.slice(0, 400), roots: roots().map(r => path.basename(r)), total: out.length };
});
// PNG graphs, MP4 videos, PDFs and other files made in the app are saved straight into Documents\BP-Master on this PC
ipcMain.handle('bpm:save', async (e, name, data) => {
  if (!trusted(e)) throw new Error('not allowed');
  const clean = path.basename(String(name || 'file')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 150) || 'file', dir = path.join(app.getPath('documents'), 'BP-Master');
  const buf = Buffer.from(data); if (!buf.length || buf.length > 600e6) throw new Error('Nothing to save or file too large');
  await fs.promises.mkdir(dir, { recursive: true });
  let out = path.join(dir, clean), k = 1; const ext = path.extname(clean), base = path.basename(clean, ext);
  while (fs.existsSync(out)) out = path.join(dir, `${base} (${k++})${ext}`);   // never overwrite an earlier file
  await fs.promises.writeFile(out, buf); return out;
});
ipcMain.handle('bpm:reveal', (e, p) => { if (trusted(e) && inRoots(p)) shell.showItemInFolder(String(p)); });
ipcMain.handle('bpm:read', async (e, p) => {
  if (!trusted(e)) throw new Error('not allowed'); p = String(p || '');
  if (!EXT.test(p) || !inRoots(p)) throw new Error('Not an allowed file'); const st = await fs.promises.stat(p); if (st.size > MAXF) throw new Error('File is over 60 MB');
  return fs.promises.readFile(p);
});
app.whenReady().then(() => {
  // folder sync (File System Access) and downloads (Excel/PowerPoint exports) are allowed for BP Master only
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(new URL(wc.getURL() || 'about:blank').hostname === HOME && ['fileSystem', 'clipboard-sanitized-write', 'notifications'].includes(perm)));
  // downloads (PNG graphs, Excel, PowerPoint) are saved straight to the Downloads folder, then the folder opens with the file selected
  session.defaultSession.on('will-download', (_e, item) => {
    const ext = path.extname(item.getFilename()), base = path.join(app.getPath('downloads'), path.basename(item.getFilename(), ext)); let p = base + ext, i = 1;
    while (fs.existsSync(p)) p = `${base} (${i++})${ext}`;
    item.setSavePath(p); item.once('done', (_ev, state) => { if (state === 'completed') shell.showItemInFolder(p); });
  });
  create(); app.on('activate', () => BrowserWindow.getAllWindows().length || create());
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
