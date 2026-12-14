const { contextBridge, ipcRenderer } = require('electron');

/* The فضاء Link window.
 *
 * The island cannot be typed into — it is a notch, and the window it lives in never takes
 * keyboard focus — so the pairing code, the device list and the buttons that move something
 * live here.
 *
 * The channels are narrow on purpose. The page cannot read the clipboard, cannot name a file on
 * this disk, and cannot reach the network: it says "send what I copied", "send files", "I have
 * read the same six digits" — and the app decides what that means. Files dropped on the window
 * come in as their own bytes, because a dropped file in a web page has no path to give.
 */
const on = (ch) => (fn) => {
  const h = (_e, v) => fn(v);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('link', {
  data: () => ipcRenderer.invoke('link-data'),
  state: () => ipcRenderer.invoke('link-state'),
  onState: on('link'),

  pair: () => ipcRenderer.invoke('link-pair'),
  pairCancel: () => ipcRenderer.invoke('link-pair-cancel'),
  pairConfirm: () => ipcRenderer.invoke('link-pair-confirm'),

  connect: (id) => ipcRenderer.invoke('link-connect', id),
  disconnect: () => ipcRenderer.invoke('link-disconnect'),
  unpair: (id) => ipcRenderer.invoke('link-unpair', id),

  sendClip: () => ipcRenderer.invoke('link-send-clip'),
  sendFiles: () => ipcRenderer.invoke('link-send-files'),
  sendBlob: (name, base64) => ipcRenderer.invoke('link-send-blob', name, base64),
  reveal: (path) => ipcRenderer.invoke('link-reveal', path),

  window: (action) => ipcRenderer.invoke('link-window', action),
});
