const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rionNews', {
  data: () => ipcRenderer.invoke('news:data'),
  action: kind => ipcRenderer.invoke('news:action', kind)
});
