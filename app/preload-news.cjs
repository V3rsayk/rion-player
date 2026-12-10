const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rionNews', {
  data: () => ipcRenderer.invoke('news:data'),
  action: kind => ipcRenderer.invoke('news:action', kind),
  onState: handler => {
    const listener = (_event, state) => handler(state);
    ipcRenderer.on('news:state', listener);
    return () => ipcRenderer.removeListener('news:state', listener);
  }
});
