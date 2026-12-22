const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('noteEditor', {
  open: (callback) => ipcRenderer.once('note:open', (_event, data) => callback(data)),
  size: (height) => ipcRenderer.send('note:size', height),
  finish: (result) => ipcRenderer.send('note:finish', result),
});

ipcRenderer.on('note:full-quote', (_event, show) => {
  document.querySelector('.note-card')?.classList.toggle('show-full-quote', show);
});
