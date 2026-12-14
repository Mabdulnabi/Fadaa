const { contextBridge, ipcRenderer } = require('electron');

/* The Research Memory window.
 *
 * The island cannot be typed into — it is a notch, and the window it lives in never takes
 * keyboard focus — so this window is where records are actually written. The log itself is
 * kept in the app's own store, the same one the island panel reads, so both show the same
 * thing without either holding a second copy.
 *
 * Pictures come in by the app's file picker and go back out as data: URLs. The page never
 * sees a path and never reads a file: it asks, and the app decides what it is allowed to
 * hand over. */
contextBridge.exposeInMainWorld('research', {
  get: () => ipcRenderer.invoke('store-get', 'research', 'log'),
  set: (log) => ipcRenderer.invoke('store-set', 'research', 'log', log),
  pickImage: () => ipcRenderer.invoke('research-image'),
  exportText: (name, body) => ipcRenderer.invoke('export-text', name, body),
  reveal: (path) => ipcRenderer.send('shelf-reveal', path),
  window: (action) => ipcRenderer.invoke('research-window', action),
});
