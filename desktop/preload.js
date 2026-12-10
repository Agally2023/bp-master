// Gives the BP Master page (and only it) a way to scan this PC's main folders; the work is done by main.js.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bpmNative', {
  platform: 'windows',
  scan: opts => ipcRenderer.invoke('bpm:scan', opts),
  read: p => ipcRenderer.invoke('bpm:read', p),
});
