// Превођење и слање на плочу преко arduino-cli, истог алата који користи Arduino IDE.
// Језгро STM32duino инсталира се у заједничку Arduino фасциклу: ко већ има Arduino IDE са
// њим, не преузима га поново.
import { INDEKS, JEZGRO, IZDANJE, CLI } from './izdanja.js';

export const NACINI = {
  MassStorage: 'USB диск плоче (без додатног програма)', swdMethod: 'STM32CubeProgrammer, SWD', jlinkMethod: 'STM32CubeProgrammer, J-Link',
  serialMethod: 'STM32CubeProgrammer, серијски порт', dfuMethod: 'STM32CubeProgrammer, DFU', OpenOCDSTLink: 'OpenOCD, ST-LINK', OpenOCDDapLink: 'OpenOCD, DAPLink',
  bmpMethod: 'Black Magic Probe', hidMethod: 'HID', dfu2Method: 'Maple DFU 2', dfuoMethod: 'Maple DFU',
};
const PAKET = {
  'win32-x64': 'Windows_64bit.zip', 'win32-arm64': 'Windows_64bit.zip', 'darwin-x64': 'macOS_64bit.tar.gz', 'darwin-arm64': 'macOS_ARM64.tar.gz',
  'linux-x64': 'Linux_64bit.tar.gz', 'linux-arm64': 'Linux_ARM64.tar.gz',
};
const uporedi = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

export class Greska extends Error {}

/** @param ispis (tekst) => void: све што алати испишу */
export function napraviArduino(n, ispis) {
  let radi = null;
  const win = () => n.platforma === 'win32';
  const cli = () => `${n.koren}/alati/arduino-cli${win() ? '.exe' : ''}`;
  // На Windows-у исто име могу да имају и алати из Git-а, који се понашају друкчије.
  const sistemski = (ime) => (win() ? `C:/Windows/System32/${ime}.exe` : ime);

  /** Покреће програм и чека крај. Враћа излаз; баца Greska ако програм не успе. */
  async function pokreni(program, arg, { tiho = false, sta = 'Програм није успео' } = {}) {
    let sve = '';
    const p = n.pokreni(program, arg, (t) => { sve += t; if (!tiho) ispis(t); });
    radi = p;
    try {
      const kod = await p.gotovo;
      if (p.prekinut) throw new Greska('Прекинуто.');
      if (kod !== 0) throw Object.assign(new Greska(sta), { izlaz: sve });
      return sve;
    } catch (g) {
      if (g instanceof Greska) throw g;
      throw Object.assign(new Greska(`${sta}: ${g.message}`), { izlaz: sve });
    } finally {
      if (radi === p) radi = null;
    }
  }

  /** Кеш је одвојен по опцијама, јер arduino-cli не примећује да их је build_opt.h променио у језгру. */
  async function podesavanja(kes = 'obicno') {
    await n.napravi(`${n.koren}/podesavanja`);
    const p = `${n.koren}/podesavanja/${kes}.yaml`;
    const tekst = `board_manager:\n  additional_urls:\n    - ${INDEKS}\nbuild_cache:\n  path: ${JSON.stringify(`${n.koren}/kes/${kes}`)}\n`;
    if (!(await n.postoji(p)) || await n.citaj(p) !== tekst) await n.upisi(p, tekst);
    return p;
  }
  const arduino = async (arg, o = {}) => pokreni(cli(), ['--config-file', await podesavanja(o.kes), '--no-color', ...arg], o);
  const json = async (arg) => {
    const t = await arduino([...arg, '--json'], { tiho: true, sta: 'arduino-cli није одговорио' });
    return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  };

  return {
    prekini() { if (radi) { radi.prekinut = true; radi.prekini(); } },
    /** @returns {{cli: boolean, jezgro: string|null, dobro: boolean}} */
    async alati() {
      await n.spremi();
      if (!(await n.postoji(cli()))) return { cli: false, jezgro: null, dobro: false };
      const { platforms = [] } = await json(['core', 'list']);
      const jezgro = platforms.find((p) => p.id === JEZGRO)?.installed_version ?? null;
      return { cli: true, jezgro, dobro: Boolean(jezgro) && uporedi(jezgro, IZDANJE) >= 0 };
    },
    async instaliraj() {
      await n.spremi();
      if (!(await n.postoji(cli()))) {
        const paket = PAKET[`${n.platforma}-${n.arh}`];
        if (!paket) throw new Greska(`За овај рачунар (${n.platforma}, ${n.arh}) нема готовог arduino-cli програма.`);
        const alati = `${n.koren}/alati`, arhiva = `${alati}/${paket}`;
        await n.napravi(alati);
        ispis(`Преузимам arduino-cli ${CLI}…\n`);
        await pokreni(sistemski('curl'), ['-fsSL', '--retry', '3', '-o', arhiva, `https://github.com/arduino/arduino-cli/releases/download/v${CLI}/arduino-cli_${CLI}_${paket}`],
          { sta: 'Преузимање arduino-cli-ја није успело. Провери везу са интернетом' });
        await pokreni(sistemski('tar'), ['-xf', arhiva, '-C', alati], { sta: 'Распакивање arduino-cli-ја није успело' });
        await n.obrisi(arhiva);
      }
      ispis('Освежавам списак плоча…\n');
      await arduino(['core', 'update-index'], { sta: 'Списак плоча није преузет. Провери везу са интернетом' });
      ispis(`Инсталирам STM32duino ${IZDANJE}. Преузима се око 400 MB, па ово траје неколико минута.\n`);
      await arduino(['core', 'install', `${JEZGRO}@${IZDANJE}`], { sta: 'STM32duino није инсталиран' });
    },
    /** @returns {Promise<{adresa, opis, nucleo}[]>} */
    async portovi() {
      const { detected_ports: p = [] } = await json(['board', 'list']);
      return p.map(({ port, matching_boards: ploce }) => {
        const vid = parseInt(port.properties?.vid, 16), pid = parseInt(port.properties?.pid, 16);
        const nucleo = vid === 0x0483 && (pid >> 4 === 0x374 || pid >> 4 === 0x375);
        return { adresa: port.address, nucleo, opis: nucleo ? 'ST-LINK, то је твоја Nucleo плоча' : ploce?.[0]?.name ?? port.protocol_label ?? '' };
      }).sort((a, b) => b.nucleo - a.nucleo);
    },
    /** Уписује скицу и преводи је. @param datoteke име → текст @returns путања скице и подешавања */
    async prevedi({ ime, datoteke, fqbn }) {
      await n.spremi();
      const skica = `${n.koren}/skice/${ime}`;
      await n.napravi(skica);
      for (const f of await n.spisak(skica)) if (!(f in datoteke) && /\.(ino|cpp|hpp|h)$/.test(f)) await n.obrisi(`${skica}/${f}`);
      for (const [f, tekst] of Object.entries(datoteke)) {
        const p = `${skica}/${f}`;
        if (!(await n.postoji(p)) || await n.citaj(p) !== tekst) await n.upisi(p, tekst);
      }
      const kes = (datoteke['build_opt.h'] ?? '').match(/[A-Z]+(?=_MODULE)/g)?.join('_').toLowerCase() || 'obicno';
      await arduino(['compile', '--fqbn', fqbn, '--warnings', 'none', skica], { kes, sta: 'C++ преводилац је нашао грешку' });
      return { skica, kes, fqbn };
    },
    posalji: ({ skica, kes, fqbn }, port) => arduino(['upload', '--fqbn', fqbn, ...(port ? ['--port', port] : []), skica], { kes, sta: 'Слање на плочу није успело' }),
    /** @returns {{gotovo, prekini, posalji}} */
    async monitor(port, brzina, naTekst) {
      return n.pokreni(cli(), ['--config-file', await podesavanja(), '--no-color', 'monitor', '--quiet', '--port', port, '--config', `baudrate=${brzina}`], naTekst);
    },
  };
}

/** Грешке g++-а из излаза → место у C++ датотеци. */
export function greskeCpp(izlaz) {
  const svi = [];
  for (const [, putanja, red, kolona, poruka] of izlaz.matchAll(/^(.+?\.(?:ino|cpp|hpp|h)):(\d+):(\d+): (?:fatal )?error: (.*)$/gm)) {
    svi.push({ ime: putanja.replaceAll('\\', '/').split('/').pop(), red: Number(red), kolona: Number(kolona), poruka });
  }
  return svi;
}
