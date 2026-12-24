// Прозор на рачунару: исти уређивач, али са правим читањем и писањем датотека.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { readFile, writeFile, mkdir, readdir, rm, access } = require('node:fs/promises');
const { basename, join, resolve, sep } = require('node:path');
const { spawn } = require('node:child_process');
const { homedir } = require('node:os');

const VRSTE = [{ name: 'Србин++', extensions: ['txt', 'срб', 'srb'] }, { name: 'Све датотеке', extensions: ['*'] }];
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

// ---- алати за плочу (src/naprava.js) ----
// Страница сме само у своју фасциклу и сме да покрене само ове програме.
const KOREN = join(homedir(), 'SrbinPlusPlus');
const unutra = (p) => { const r = resolve(String(p)); if (r !== KOREN && !r.startsWith(KOREN + sep)) throw new Error('Путања је ван фасцикле SrbinPlusPlus'); return r; };
const datoteke = {
  postoji: (p) => access(p).then(() => true, () => false),
  citaj: (p) => readFile(p, 'utf8'),
  upisi: (p, tekst) => writeFile(p, String(tekst), 'utf8'),
  napravi: (p) => mkdir(p, { recursive: true }).then(() => {}),
  spisak: async (p) => (await readdir(p, { withFileTypes: true })).filter((x) => x.isFile()).map((x) => x.name),
  obrisi: (p) => rm(p),
};
const PROGRAMI = new Set(['curl', 'tar', 'C:/Windows/System32/curl.exe', 'C:/Windows/System32/tar.exe']);
const procesi = new Map();
ipcMain.handle('naprava:osnovno', () => ({ platforma: process.platform, arh: process.arch, koren: KOREN.replaceAll('\\', '/') }));
ipcMain.handle('naprava:datoteke', (_, sta, p, ...arg) => { if (!Object.hasOwn(datoteke, sta)) throw new Error('Непозната радња'); return datoteke[sta](unutra(p), ...arg); });
ipcMain.handle('naprava:pokreni', (e, id, program, arg) => new Promise((da, ne) => {
  if (!PROGRAMI.has(program) && !/^arduino-cli(\.exe)?$/.test(basename(unutra(program)))) return ne(new Error('Програм није дозвољен'));
  const c = spawn(program, arg.map(String), { windowsHide: true });
  procesi.set(id, c);
  for (const t of [c.stdout, c.stderr]) { t.setEncoding('utf8'); t.on('data', (x) => { if (!e.sender.isDestroyed()) e.sender.send('naprava:tekst', id, x); }); }
  c.on('error', ne);
  c.on('close', (kod) => { procesi.delete(id); da(kod ?? -1); });
}));
ipcMain.on('naprava:prekini', (_, id) => procesi.get(id)?.kill());
ipcMain.on('naprava:posalji', (_, id, tekst) => procesi.get(id)?.stdin.write(String(tekst)));
app.on('will-quit', () => { for (const c of procesi.values()) c.kill(); });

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
