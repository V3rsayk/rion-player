const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rionUpdater', {
  load: () => ipcRenderer.invoke('updater:data'),
  onState: callback => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('updater:state', handler);
    return () => ipcRenderer.removeListener('updater:state', handler);
  }
});
