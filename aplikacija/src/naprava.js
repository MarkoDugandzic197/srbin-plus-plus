// Приступ рачунару: датотеке и програми у фасцикли SrbinPlusPlus. Постоји кад је страница
// инсталирана као апликација из Claude-а (могућност „desktop“) или покренута у Electron-у
// (window.srbinNaprava). У обичном прегледачу га нема, јер он не сме до USB порта.
//
// Naprava: { platforma, arh, koren, stanje(), dozvoli(), spremi(),
//            postoji(p), citaj(p), upisi(p, tekst), napravi(p), spisak(p), obrisi(p),
//            pokreni(program, arg, naTekst) → { gotovo: Promise<kod>, prekini(), posalji(tekst) } }

const FASCIKLA = 'SrbinPlusPlus';

function izClaudea(desktop) {
  const { fs, os, childProcess, permissions } = desktop;
  const n = {
    platforma: null, arh: null, koren: null,
    stanje: () => permissions.state('full-access'),
    /** Мора из клика: отвара Claude-ово питање. */
    async dozvoli() {
      if (await permissions.state('full-access') === 'denied') await permissions.manage();
      else await permissions.request(['full-access']);
      return permissions.state('full-access');
    },
    async spremi() {
      if (n.koren) return;
      const [platforma, arh, kuca] = await Promise.all([os.platform(), os.arch(), os.homedir()]);
      Object.assign(n, { platforma, arh, koren: `${kuca.replaceAll('\\', '/').replace(/\/$/, '')}/${FASCIKLA}` });
    },
    postoji: (p) => fs.exists(p),
    citaj: (p) => fs.readFile(p, 'utf8'),
    upisi: (p, tekst) => fs.writeFile(p, tekst, 'utf8'),
    napravi: (p) => fs.mkdir(p, { recursive: true }),
    spisak: async (p) => (await fs.readdir(p)).filter((x) => x.isFile).map((x) => x.name),
    obrisi: (p) => fs.rm(p),
    pokreni(program, arg, naTekst) {
      const c = childProcess.spawn(program, arg);
      c.stdout.on('data', naTekst);
      c.stderr.on('data', naTekst);
      return {
        gotovo: new Promise((da, ne) => { c.on('close', (kod) => da(kod ?? -1)); c.on('error', ne); }),
        prekini: () => c.kill().catch(() => {}),
        posalji: (tekst) => c.stdin.write(tekst),
      };
    },
  };
  return n;
}

/** @returns {Promise<{naprava, instalacija}>} naprava је null у обичном прегледачу; instalacija нуди инсталирање странице */
export async function nadjiNapravu() {
  if (window.srbinNaprava) return { naprava: await window.srbinNaprava.napravi(), instalacija: null };
  let desktop = null;
  try { desktop = await window.claude?.use?.('desktop'); } catch { /* као да је нема */ }
  if (desktop?.fs) return { naprava: izClaudea(desktop), instalacija: null, desktop };
  return { naprava: null, instalacija: desktop?.install ?? null };
}
