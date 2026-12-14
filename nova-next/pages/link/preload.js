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

  /* What has arrived, kept past the five minutes the port was open for. The page names a path
     only to open or show a file, and the app refuses any path فضاء Link did not write itself. */
  inbox: () => ipcRenderer.invoke('receive-inbox'),
  onReceive: on('receive'),
  openFile: (path) => ipcRenderer.invoke('receive-open', path),
  revealFile: (path) => ipcRenderer.invoke('receive-reveal', path),
  forget: (id) => ipcRenderer.invoke('receive-forget', id),
  clearInbox: () => ipcRenderer.invoke('receive-clear'),
  toNote: (text) => ipcRenderer.invoke('receive-to-note', text),
  copy: (text) => ipcRenderer.send('copy-text', text),

  window: (action) => ipcRenderer.invoke('link-window', action),
});
