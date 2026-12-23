// Прозор на рачунару: исти уређивач, али са правим читањем и писањем датотека.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { readFile, writeFile } = require('node:fs/promises');
const { basename, join } = require('node:path');

const VRSTE = [{ name: 'Србин++', extensions: ['срб', 'srb'] }, { name: 'Све датотеке', extensions: ['*'] }];
// Пише се само тамо где је корисник сам изабрао датотеку, у овом или ранијем покретању.
const dozvoljene = new Set(), SPISAK = () => join(app.getPath('userData'), 'dozvoljene.json');
const dozvoli = (putanja) => { dozvoljene.add(putanja); return writeFile(SPISAK(), JSON.stringify([...dozvoljene].slice(-200))); };

const prozor = (e) => BrowserWindow.fromWebContents(e.sender);
ipcMain.handle('otvori', async (e) => {
  const { filePaths } = await dialog.showOpenDialog(prozor(e), { filters: VRSTE, properties: ['openFile', 'multiSelections'] });
  return Promise.all(filePaths.map(async (putanja) => { await dozvoli(putanja); return { ime: basename(putanja), putanja, tekst: await readFile(putanja, 'utf8') }; }));
});
ipcMain.handle('sacuvaj', async (e, { ime, tekst, putanja }) => {
  if (!putanja || !dozvoljene.has(putanja)) {
    const { filePath, canceled } = await dialog.showSaveDialog(prozor(e), { filters: VRSTE, defaultPath: putanja ?? ime });
    if (canceled || !filePath) return null;
    putanja = filePath;
    await dozvoli(putanja);
  }
  await writeFile(putanja, String(tekst), 'utf8');
  return { ime: basename(putanja), putanja };
});

function otvoriProzor() {
  const w = new BrowserWindow({ width: 1280, height: 820, minWidth: 420, minHeight: 360, title: 'Србин++', backgroundColor: '#1f5878', autoHideMenuBar: true, webPreferences: { preload: join(__dirname, 'preload.cjs'), spellcheck: false } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.loadFile(join(__dirname, '..', 'Србин++.html'));
}

app.setName('Србин++');
app.whenReady().then(async () => {
  try { for (const p of JSON.parse(await readFile(SPISAK(), 'utf8'))) dozvoljene.add(p); } catch { /* прво покретање */ }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Уређивање', submenu: [{ role: 'undo', label: 'Опозови' }, { role: 'redo', label: 'Понови' }, { type: 'separator' }, { role: 'cut', label: 'Исеци' }, { role: 'copy', label: 'Копирај' }, { role: 'paste', label: 'Налепи' }, { role: 'selectAll', label: 'Означи све' }] },
    { label: 'Приказ', submenu: [{ role: 'zoomIn', label: 'Увећај' }, { role: 'zoomOut', label: 'Умањи' }, { role: 'resetZoom', label: 'Обична величина' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Цео екран' }] },
  ]));
  otvoriProzor();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) otvoriProzor(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
