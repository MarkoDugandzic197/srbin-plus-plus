// Проверава склопљену апликацију (aplikacija/Србин++.html) у правом прегледачу.
// Тражи Playwright; ако га нема, провере се прескачу.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* прескочи */ }
const dir = new URL('../aplikacija/', import.meta.url);
const ime = readdirSync(dir).find((f) => f.endsWith('.html'));
const adresa = new URL(encodeURIComponent(ime ?? ''), dir).href;
const opcije = { skip: !chromium && 'нема Playwright-а', concurrency: true };

let pregledac;
before(async () => { pregledac = await chromium?.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }); });
after(() => pregledac?.close());

async function strana(o = {}, pre) {
  const c = await pregledac.newContext({ viewport: { width: 1280, height: 800 }, ...o });
  // Без приступа датотекама, да се испроба преузимање.
  await c.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  if (pre) await c.addInitScript(pre);
  const p = await c.newPage(), greske = [];
  p.on('pageerror', (g) => greske.push(g.message));
  await p.goto(adresa);
  await p.waitForSelector('.cm-content');
  p.tekst = () => p.evaluate(() => JSON.parse(localStorage.getItem('srbin.dokumenti'))).then((d) => d.dokumenti[d.aktivan].tekst);
  p.isprazni = async () => { await p.click('.cm-content'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); };
  p.cekaj = () => p.waitForTimeout(700); // провера и памћење су мало одложени
  p.greske = greske;
  p.kraj = async () => { assert.deepEqual(greske, []); await c.close(); };
  return p;
}

/** Рачунар са Windows-ом, лажним диском и лажним arduino-cli-јем (window.lazno). */
function laznaNaprava() {
  const disk = {}, lazno = window.lazno = { pozivi: [], disk, alati: false, poslato: '' };
  const K = 'C:/Users/Ana/SrbinPlusPlus', cli = `${K}/alati/arduino-cli.exe`;
  const odgovor = (program, a) => {
    if (program.endsWith('tar.exe')) { disk[cli] = 'exe'; return ''; }
    if (program !== cli) return '';
    const [sta, ...r] = a.slice(3);
    if (sta === 'core' && r[0] === 'install') { lazno.alati = true; return 'Platform installed\n'; }
    if (sta === 'core' && r[0] === 'list') return JSON.stringify({ platforms: lazno.alati ? [{ id: 'STMicroelectronics:stm32', installed_version: '3.1.0' }] : [] });
    if (sta === 'board') return JSON.stringify({ detected_ports: [{ port: { address: 'COM3', protocol_label: 'Serial Port' } }, { port: { address: 'COM5', properties: { vid: '0x0483', pid: '0x374E' } } }] });
    if (sta === 'compile') {
      const [putanja, tekst] = Object.entries(disk).find(([p]) => p.startsWith(`${a.at(-1)}/`) && p.endsWith('.ino'));
      const red = tekst.split('\n').findIndex((x) => x.includes('nepostoji')) + 1;
      if (red) return [1, `${putanja}:${red}:5: error: 'nepostoji' was not declared in this scope\n`];
    }
    return 'у реду\n';
  };
  window.srbinNaprava = { napravi: async () => ({
    platforma: 'win32', arh: 'x64', koren: K, stanje: async () => 'granted', dozvoli: async () => 'granted', spremi: async () => {},
    postoji: async (p) => p in disk || (p === cli && lazno.alati), citaj: async (p) => disk[p], upisi: async (p, t) => { disk[p] = t; }, napravi: async () => {},
    spisak: async (p) => Object.keys(disk).filter((x) => x.startsWith(`${p}/`)).map((x) => x.slice(p.length + 1)), obrisi: async (p) => { delete disk[p]; },
    pokreni(program, arg, naTekst) {
      if (!(arg.includes('core') && arg.includes('list'))) lazno.pozivi.push([program, ...arg]);
      if (arg.includes('monitor')) {
        let kraj;
        setTimeout(() => naTekst('здраво са плоче\r\n'), 20);
        return { gotovo: new Promise((d) => { kraj = d; }), prekini: () => kraj(-1), posalji: (t) => { lazno.poslato += t; } };
      }
      const o = [odgovor(program, arg)].flat(), [kod, tekst] = o.length === 2 ? o : [0, o[0]];
      return { gotovo: new Promise((d) => { setTimeout(() => { naTekst(tekst); d(kod); }, 5); }), prekini() {}, posalji() {} };
    },
  }) };
}

/** Исти лажни рачунар, али кроз могућност „desktop“ инсталиране странице, која прво тражи дозволу. */
function prekoClaudea() {
  const obecanje = window.srbinNaprava.napravi();
  delete window.srbinNaprava;
  let dozvoljeno = false;
  const uz = (f) => async (...a) => { if (!dozvoljeno) throw new Error('EPERM: није дозвољено'); return f(await obecanje, ...a); };
  window.claude = { use: async (ime) => (ime !== 'desktop' ? null : {
    install: { state: async () => 'installed' },
    permissions: { state: async () => (dozvoljeno ? 'granted' : 'prompt'), request: async (l) => { window.lazno.trazeno = l; dozvoljeno = true; return { 'full-access': 'granted' }; } },
    app: { dock: { setIcon: async (x) => { window.lazno.ikonica = x; return { written: true }; } } },
    os: { platform: async () => 'win32', arch: async () => 'x64', homedir: uz(async () => 'C:\\Users\\Ana') },
    fs: {
      exists: uz((n, x) => n.postoji(x)), readFile: uz((n, x) => n.citaj(x)), writeFile: uz((n, x, t) => n.upisi(x, t)), mkdir: uz(async () => {}), rm: uz((n, x) => n.obrisi(x)),
      readdir: uz(async (n, x) => (await n.spisak(x)).map((name) => ({ name, isFile: true }))),
    },
    childProcess: { spawn(program, arg) {
      const s = {};
      obecanje.then((n) => { const c = n.pokreni(program, arg, (t) => s.data(t)); c.gotovo.then((k) => s.close(k, null)); });
      return { stdout: { on: (_, f) => { s.data = f; } }, stderr: { on() {} }, stdin: { write: async () => {} }, on: (d, f) => { s[d] = f; }, kill: async () => {} };
    } },
  }) };
}

test('апликација', opcije, async (t) => {
  await Promise.all([
    t.test('латинична тастатура куца ћирилицу, а Enter увлачи и затвара блокове', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.type('program Proba;\n\nprocedura njixi(x: ceo);\npocxetak');
      await p.keyboard.press('Escape');
      await p.keyboard.press('Enter');
      await p.keyboard.type("x := 1; // sxljiva i injjekcija");
      await p.cekaj();
      assert.equal(await p.tekst(), 'програм Проба;\n\nпроцедура њиџи(џ: цео);\nпочетак\n  џ := 1; // шљива и инјекција\nкрај;');
      await p.kraj();
    }),
    t.test('F2 враћа латиницу, а у C++ блоку је латиница увек', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.type('a');
      await p.keyboard.press('F2');
      await p.keyboard.type('b');
      await p.keyboard.press('F2');
      await p.keyboard.type(' cpp HAL_Delay(5); ');
      await p.cekaj();
      assert.equal(await p.tekst(), 'аb цпп HAL_Delay(5); ');
      await p.kraj();
    }),
    t.test('грешке се виде у статусној траци, а клик води на ред', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText("програм П;\nпроменљива\n  а: цео;\nпочетак\n  а := 1\n  а := бројка;\nкрај.");
      await p.cekaj();
      assert.match(await p.textContent('#stanje'), /1 грешка, 1 упозорење/);
      await p.click('#stanje');
      await p.click('#problemi button >> nth=0');
      assert.match(await p.textContent('#mesto'), /Ред [56]/);
      await p.kraj();
    }),
    t.test('допуњавање нуди чланове објекта после тачке', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('програм П;\nкористи осцилоскоп;\nпроменљива\n  осц: ТОсцилоскоп;\nпочетак\n  осц');
      await p.cekaj();
      await p.keyboard.type('.pri');
      await p.waitForSelector('.cm-tooltip-autocomplete >> text=прикажи');
      const predlozi = await p.locator('.cm-tooltip-autocomplete .cm-completionLabel').allTextContents();
      assert.ok(predlozi.includes('прикажи'), predlozi.join());
      assert.ok(!predlozi.includes('програм'));
      await p.waitForTimeout(150);
      await p.keyboard.press('Enter');
      await p.cekaj();
      assert.match(await p.tekst(), /осц\.прикажи/);
      await p.kraj();
    }),
    t.test('чување, отварање и питање пре затварања', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('програм Змија;\nпочетак\nкрај.\n');
      await p.click('#nova');
      await p.isprazni();
      await p.keyboard.insertText('програм Тенк;\nпочетак\nкрај.\n');
      const [preuzeto] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+S')]);
      assert.equal(preuzeto.suggestedFilename(), 'тенк.txt');
      assert.equal(readFileSync(await preuzeto.path(), 'utf8'), 'програм Тенк;\nпочетак\nкрај.\n');
      const f = join(mkdtempSync(join(tmpdir(), 'srbin-')), 'друга.срб');
      writeFileSync(f, '\uFEFFпрограм Друга;\r\nпочетак\r\nкрај.\r\n');
      const [biraj] = await Promise.all([p.waitForEvent('filechooser'), p.click('#otvori')]);
      await biraj.setFiles(f);
      await p.waitForSelector('.kartica[data-aktivna] >> text=друга.txt');
      await p.cekaj();
      assert.equal(await p.tekst(), 'програм Друга;\nпочетак\nкрај.\n');
      assert.equal(await p.locator('.menjano').count(), 1); // само прва картица
      await p.click('.kartica >> nth=0 >> button >> nth=1');
      await p.click('#pitanje >> text=Одустани');
      assert.equal(await p.locator('.kartica').count(), 3);
      await p.click('.kartica >> nth=0 >> button >> nth=1');
      await p.click('#pitanje >> text=Не чувај');
      await p.waitForFunction(() => document.querySelectorAll('.kartica').length === 2);
      await p.cekaj();
      await p.reload();
      assert.deepEqual(await p.locator('.kartica button:first-child').allTextContents(), ['тенк.txt', 'друга.txt']);
      await p.kraj();
    }),
    t.test('сви примери су без грешака, и могу да се отворе из менија', async () => {
      const p = await strana();
      const n = readdirSync(new URL('../primeri/', import.meta.url)).filter((f) => f.endsWith('.txt')).length;
      for (let i = 0; i < n; i++) {
        await p.click('#primeri');
        await p.click(`#iskakac button >> nth=${i}`);
        assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању');
      }
      assert.equal(await p.locator('.kartica').count(), n);
      await p.kraj();
    }),
    t.test('слова која се куцају са два тастера увек се виде и могу да се кликну', async () => {
      const p = await strana();
      await p.isprazni();
      assert.deepEqual(await p.locator('#azbuka button').allTextContents(), ['шsx', 'чcx', 'ћcy', 'жzx', 'ђdx', 'џdy', 'љlj', 'њnj', 'нјnjj', 'лјljj']);
      await p.click('#azbuka >> text=ђ');
      await p.click('#azbuka >> text=ш', { modifiers: ['Shift'] });
      await p.keyboard.type('a');
      await p.cekaj();
      assert.equal(await p.tekst(), 'ђШа');
      // Свака пречица са траке заиста даје то слово.
      await p.isprazni();
      await p.keyboard.type('sx cx cy zx dx dy lj nj njj ljj');
      await p.cekaj();
      assert.equal(await p.tekst(), 'ш ч ћ ж ђ џ љ њ нј лј');
      await p.keyboard.press('F2');
      assert.match(await p.textContent('#azbuka-napomena'), /искључена/);
      await p.kraj();
    }),
    t.test('старе .срб датотеке из памћења постају .txt', async () => {
      const p = await strana({}, () => localStorage.setItem('srbin.dokumenti', JSON.stringify({ aktivan: 0, dokumenti: [{ ime: 'игра.срб', tekst: 'програм Игра;\nпочетак\nкрај.\n' }] })));
      assert.deepEqual(await p.locator('.kartica button:first-child').allTextContents(), ['игра.txt']);
      await p.kraj();
    }),
    t.test('превод се гледа у другој картици, за оба циља, и преузима као ZIP', async () => {
      const p = await strana();
      assert.equal(await p.textContent('#na-cpp'), 'STM32duino C++');
      await p.click('#prevedi');
      await p.waitForSelector('#cpp .cm-line >> text=namespace program');
      assert.equal(await p.locator('#uredjivac').isVisible(), false);
      assert.equal(await p.inputValue('#cpp-datoteka'), 'lisazxu.ino');
      assert.equal(await p.locator('#cpp .cm-content').getAttribute('aria-readonly'), 'true');
      await p.selectOption('#cpp-datoteka', 'srb_osnova.hpp');
      await p.waitForSelector('#cpp .cm-line >> text=#pragma once');
      const zip = async () => {
        const [d] = await Promise.all([p.waitForEvent('download'), p.click('#preuzmi')]);
        assert.equal(d.suggestedFilename(), 'lisazxu.zip');
        return execFileSync('unzip', ['-Z1', await d.path()], { encoding: 'utf8' }).trim().split('\n');
      };
      const a = await zip();
      assert.ok(a.includes('lisazxu/lisazxu.ino') && a.includes('lisazxu/srb_izlaz_h533.cpp') && a.includes('lisazxu/UPUTSTVO.txt'), a.join());
      await p.selectOption('#cilj', 'kocka');
      await p.waitForFunction(() => document.querySelector('#cpp-datoteka').options[0].value === 'lisazxu.cpp');
      assert.equal(await p.textContent('#na-cpp'), 'STM32CubeIDE C++');
      const k = await zip();
      assert.ok(k.includes('lisazxu/Core/Src/lisazxu.cpp') && k.includes('lisazxu/Core/Inc/srb_osciloskop.hpp'), k.join());
      await p.click('#na-srbin');
      assert.equal(await p.locator('#uredjivac').isVisible(), true);
      assert.equal(await p.locator('#cpp').isVisible(), false);
      await p.kraj();
    }),
    t.test('грешке преводиоца се виде код програма и нестају кад се исправе', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText("програм П;\nпроменљива\n  а: цео;\nпочетак\n  а := 'текст';\nкрај.\n");
      await p.cekaj();
      assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању'); // брза провера не гледа типове
      await p.click('#na-cpp');
      await p.waitForSelector('#cpp-prazno >> text=1 грешку');
      await p.click('#cpp-prazno button');
      assert.match(await p.textContent('#problemi'), /Ред 5.*Овде треба „цео“, а ово је текст/);
      assert.match(await p.textContent('#mesto'), /Ред 5/);
      await p.waitForSelector('#uredjivac .cm-lintRange-error');
      await p.keyboard.press('End');
      await p.keyboard.type(' ');
      await p.cekaj();
      assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању');
      await p.kraj();
    }),
    t.test('модул из друге картице се проверава и преводи са програмом', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('{ помоћ }\nмодул Рачун;\nинтерфејс\nфункција дупло(х: цео): цео;\nимплементација\nфункција дупло(х: цео): цео;\nпочетак\n  резултат := х * 2;\nкрај;\nкрај.\n');
      await p.click('#nova');
      await p.isprazni();
      await p.keyboard.insertText('програм П;\nкористи рачун;\nпочетак\n  пиши(дупло(4));\nкрај.\n');
      await p.cekaj();
      assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању');
      await p.click('#prevedi');
      await p.waitForSelector('#cpp:not([hidden])');
      const d = await p.locator('#cpp-datoteka optgroup >> nth=0').locator('option').allTextContents();
      assert.ok(d.includes('racxun.hpp') && d.includes('racxun.cpp'), d.join());
      await p.kraj();
    }),
    t.test('у обичном прегледачу „Пошаљи на плочу“ објашњава шта треба, а плоча може да се изабере', async () => {
      const p = await strana();
      await p.click('#posalji');
      await p.waitForSelector('#port-spisak >> text=не сме до USB портова');
      assert.match(await p.textContent('#ploca-spisak [aria-pressed=true]'), /Nucleo H533RE/);
      await p.fill('#ploca-trazi', 'f446re');
      await p.click('#ploca-spisak button >> nth=0');
      assert.match(await p.textContent('#ploca-napomena'), /само за NUCLEO-H533RE/);
      await p.click('#izbor-gotovo');
      assert.match(await p.textContent('#ploca'), /Nucleo F446RE/);
      await p.kraj();
    }),
    t.test('слање на плочу: инсталира алате, налази порт, преводи и шаље', async () => {
      const p = await strana({}, laznaNaprava);
      await p.click('#posalji');
      await p.click('#pitanje >> text=Инсталирај');
      await p.waitForSelector('#izlaz-stanje >> text=Послато. Програм ради на плочи Nucleo H533RE.');
      assert.match(await p.textContent('#port'), /COM5 \(ST-LINK\)/);
      const { pozivi, disk } = await p.evaluate(() => window.lazno);
      const cli = pozivi.filter((x) => x[0].endsWith('arduino-cli.exe')).map((x) => x.slice(4).join(' '));
      assert.deepEqual(cli, [
        'core update-index', 'core install STMicroelectronics:stm32@3.1.0', 'board list --json',
        'compile --fqbn STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_H533RE,upload_method=MassStorage --warnings none C:/Users/Ana/SrbinPlusPlus/skice/lisazxu',
        'upload --fqbn STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_H533RE,upload_method=MassStorage --port COM5 C:/Users/Ana/SrbinPlusPlus/skice/lisazxu',
      ]);
      assert.ok(disk['C:/Users/Ana/SrbinPlusPlus/skice/lisazxu/lisazxu.ino'].includes('void setup()'));
      assert.ok(pozivi.some((x) => x[0] === 'C:/Windows/System32/curl.exe' && x.at(-1).endsWith('/v1.5.1/arduino-cli_1.5.1_Windows_64bit.zip')));
      // Други пут нема питања; ручке мењају језгро, па имају свој кеш.
      await p.click('#primeri');
      await p.click('#iskakac button >> text=хардвер');
      await p.click('#posalji');
      await p.waitForFunction(() => window.lazno.pozivi.some((x) => x.includes('upload') && x.at(-1).endsWith('/hardver')));
      const kes = await p.evaluate(() => window.lazno.pozivi.find((x) => x.includes('compile') && x.at(-1).endsWith('/hardver'))[2]);
      assert.match(kes, /podesavanja\/tim_uart/);
      // Порт се бира са списка.
      await p.click('#port');
      await p.click('#port-spisak button >> text=COM3');
      await p.click('#izbor-gotovo');
      assert.match(await p.textContent('#port'), /COM3/);
      // Монитор
      await p.click('#monitor');
      await p.waitForSelector('#izlaz-tekst >> text=здраво са плоче');
      await p.fill('#monitor-tekst', 'а');
      await p.keyboard.press('Enter');
      assert.equal(await p.evaluate(() => window.lazno.poslato), 'а\n');
      await p.click('#monitor');
      await p.waitForSelector('#izlaz-stanje >> text=заустављен');
      await p.kraj();
    }),
    t.test('светла и тамна тема: прво системска, па изабрана, и памти се', async () => {
      const p = await strana({ colorScheme: 'dark' });
      const papir = () => p.evaluate(() => getComputedStyle(document.querySelector('.cm-editor')).backgroundColor);
      const tamna = await papir();
      assert.equal(await p.getAttribute('#tema', 'title'), 'Пређи на светлу тему');
      await p.click('#tema');
      const svetla = await papir();
      assert.notEqual(svetla, tamna);
      await p.reload(); await p.waitForSelector('.cm-content');
      assert.equal(await papir(), svetla);
      await p.click('#tema');
      assert.equal(await papir(), tamna);
      assert.ok(await p.evaluate(() => document.getElementById('logo').naturalWidth) > 100);
      await p.kraj();
    }),
    t.test('стара реч „пром“ ради и једним кликом се мења свуда', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('програм П;\nпром а: цео;\nпроцедура н(пром б: цео);\nпочетак б := 1; крај;\nпочетак\n  н(а);\nкрај.\n');
      await p.cekaj();
      assert.equal(await p.textContent('#stanje'), '1 упозорење');
      await p.click('#prevedi');
      await p.waitForSelector('#cpp:not([hidden]) .cm-line');
      await p.click('#na-srbin'); await p.click('#stanje'); await p.click('#problemi button');
      await p.cekaj();
      assert.equal(await p.tekst(), 'програм П;\nпроменљива а: цео;\nпроцедура н(променљива б: цео);\nпочетак б := 1; крај;\nпочетак\n  н(а);\nкрај.\n');
      assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању');
      await p.kraj();
    }),
    t.test('инсталирана страница (Claude „desktop“) тражи дозволу, па шаље на плочу', async () => {
      const p = await strana({}, `(${laznaNaprava})(); (${prekoClaudea})();`);
      await p.evaluate(() => { window.lazno.alati = true; });
      await p.click('#posalji');
      await p.waitForSelector('#izlaz-stanje >> text=Послато');
      const l = await p.evaluate(() => window.lazno);
      assert.deepEqual(l.trazeno, ['full-access']);
      assert.ok(l.ikonica.startsWith('data:image/png;base64,') && l.ikonica.length < 256 * 1024);
      assert.ok(l.pozivi.some((x) => x.includes('upload')));
      await p.kraj();
    }),
    t.test('у Claude апликацији страница нуди инсталирање', async () => {
      const p = await strana({}, () => {
        window.trazeno = 0;
        window.claude = { use: async (ime) => (ime === 'desktop' ? { install: { state: async () => 'available', request: async () => { window.trazeno++; return 'cancelled'; } } } : null) };
      });
      await p.click('#port');
      await p.click('#port-spisak >> text=Инсталирај Србин++ као апликацију');
      assert.equal(await p.evaluate(() => window.trazeno), 1);
      await p.kraj();
    }),
    t.test('слање на плочу: грешка из C++ блока води на ред у програму', async () => {
      const p = await strana({}, laznaNaprava);
      await p.evaluate(() => { window.lazno.alati = true; });
      await p.isprazni();
      await p.keyboard.insertText('програм П;\nпочетак\n  цпп\n    nepostoji();\n  крајцпп\nкрај.\n');
      await p.click('#posalji');
      await p.waitForSelector('#izlaz-stanje >> text=C++ преводилац је нашао грешку.');
      assert.match(await p.textContent('#problemi'), /Ред 4.*C\+\+: 'nepostoji' was not declared/);
      assert.match(await p.textContent('#mesto'), /^Ред 4,/);
      // Поновно слање истог програма не удваја грешку.
      const broj = await p.locator('#problemi button').count();
      await p.click('#posalji');
      await p.waitForFunction(() => window.lazno.pozivi.filter((x) => x.includes('compile')).length === 2);
      await p.waitForSelector('#izlaz-stanje >> text=C++ преводилац је нашао грешку.');
      assert.equal(await p.locator('#problemi button').count(), broj);
      await p.kraj();
    }),
    t.test('подсетник се претражује и латиницом и Паскалом, и убацује реч', async () => {
      const p = await strana();
      await p.isprazni();
      await p.fill('#trazi', 'while');
      assert.equal(await p.textContent('#spisak .rec code'), 'док');
      await p.fill('#trazi', 'TKrug');
      await p.click('#spisak .rec >> nth=0');
      await p.cekaj();
      assert.equal(await p.tekst(), 'ТКруг');
      await p.kraj();
    }),
    t.test('тражење у програму такође куца ћирилицом', async () => {
      const p = await strana();
      await p.click('.cm-content');
      await p.keyboard.press('Control+F');
      await p.keyboard.type('pomak');
      assert.equal(await p.inputValue('.cm-search [name=search]'), 'помак');
      assert.ok(await p.locator('.cm-searchMatch').count() > 1);
      assert.equal(await p.evaluate(() => document.scrollingElement.scrollTop), 0);
      await p.kraj();
    }),
    t.test('на телефону ништа не излази из екрана', async () => {
      const p = await strana({ viewport: { width: 360, height: 700 } });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
      await p.click('#podsetnik-dugme');
      await p.click('#spisak .rec >> nth=0');
      assert.equal(await p.locator('#podsetnik').isVisible(), false);
      await p.kraj();
    }),
    t.test('ради и кад прегледач не дозвољава памћење', async () => {
      const p = await strana({}, () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('нема'); } }));
      assert.ok(await p.locator('.cm-line').count() > 3);
      const spreg = await p.locator('#stanje').boundingBox();
      assert.ok(spreg.y + spreg.height <= 800, 'статусна трака мора да се види');
      await p.kraj();
    }),
  ]);
});
