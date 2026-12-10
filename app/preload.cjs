const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rion', {
  server: () => ipcRenderer.invoke('setup:server'),
  connect: address => ipcRenderer.invoke('setup:connect', address)
});
