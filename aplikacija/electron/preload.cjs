const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('srbinDisk', {
  otvori: () => ipcRenderer.invoke('otvori'),
  sacuvaj: (datoteka) => ipcRenderer.invoke('sacuvaj', datoteka),
});

// Види src/naprava.js. Главни процес дозвољава само фасциклу SrbinPlusPlus и алате за плочу.
const slusaoci = new Map();
ipcRenderer.on('naprava:tekst', (_, id, tekst) => slusaoci.get(id)?.(tekst));
let sledeci = 1;
contextBridge.exposeInMainWorld('srbinNaprava', {
  async napravi() {
    const o = await ipcRenderer.invoke('naprava:osnovno');
    const fs = (sta) => (...arg) => ipcRenderer.invoke('naprava:datoteke', sta, ...arg);
    return {
      ...o, stanje: async () => 'granted', dozvoli: async () => 'granted', spremi: async () => {},
      postoji: fs('postoji'), citaj: fs('citaj'), upisi: fs('upisi'), napravi: fs('napravi'), spisak: fs('spisak'), obrisi: fs('obrisi'),
      pokreni(program, arg, naTekst) {
        const id = sledeci++;
        slusaoci.set(id, naTekst);
        return {
          gotovo: ipcRenderer.invoke('naprava:pokreni', id, program, arg).finally(() => slusaoci.delete(id)),
          prekini: () => ipcRenderer.send('naprava:prekini', id),
          posalji: (tekst) => ipcRenderer.send('naprava:posalji', id, tekst),
        };
      },
    };
  },
});
