const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('srbinDisk', {
  otvori: () => ipcRenderer.invoke('otvori'),
  sacuvaj: (datoteka) => ipcRenderer.invoke('sacuvaj', datoteka),
});
