// Провере емулатора: пут млаза, везе контролера, рад плоче у Node-у, и цела страница у прегледачу.
// Тражи „npm ci && npm run izgradi“ у фасцикли emulator; без тога се провере плоче и странице прескачу.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { koren } from './pomoc.js';
import { napraviZrak, SIGNAL, BROJEVA_PO_DUZI } from '../emulator/src/zrak.js';
import { vezeIzKoda, dopuniVeze, naNozicama, nozicaOd } from '../emulator/src/veze.js';
import { skicaUCpp } from '../emulator/src/skica.js';
import { napraviPlocu } from '../emulator/src/ploca.js';

const E = path.join(koren, 'emulator'), GRADNJA = path.join(E, 'gradnja');
const signal = (o = {}) => { const s = structuredClone(SIGNAL); s.x.volti = s.y.volti = 0.4; return { ...s, sum: 0, podeokaX: 10, podeokaY: 8, ...o }; };
const duzi = (z) => { const d = z.uzmi(), l = []; for (let i = 0; i < d.length; i += BROJEVA_PO_DUZI) l.push([...d.subarray(i, i + BROJEVA_PO_DUZI)]); return l; };
const nivo = (x, y) => x | y << 12;

// ---- пут млаза ----
test('млаз: средина опсега је средина екрана, а крајеви су на ±4,125 подеока', () => {
  const z = napraviZrak();
  z.dodaj(Float64Array.of(10, 100, 200), Uint32Array.of(nivo(2048, 2048), nivo(0, 4095), nivo(4095, 0)), 300, signal());
  const l = duzi(z), na = (x, y) => l.some((d) => Math.abs(d[2] - x) < 0.01 && Math.abs(d[3] - y) < 0.01);
  assert.ok(na(0, 0) && na(-4.125, 4.125) && na(4.125, -4.125));
  const trajanje = l.reduce((s, d) => s + d[4], 0);
  assert.ok(Math.abs(trajanje - 290) < 0.01, `млаз светли ${trajanje} µs`);
  for (let i = 1; i < l.length; i++) assert.deepEqual(l[i].slice(0, 2), l[i - 1].slice(2, 4), 'путања је непрекидна');
});
test('млаз: прелаз између тачака је бржи, па бледи, од стајања на тачки', () => {
  const z = napraviZrak(); z.dodaj(Float64Array.of(1, 50), Uint32Array.of(nivo(0, 0), nivo(4095, 0)), 100, signal());
  const l = duzi(z), prelaz = l.filter((d) => Math.abs(d[2] - d[0]) > 0.3);
  assert.ok(prelaz.length >= 3);
  assert.ok(prelaz.reduce((s, d) => s + d[4], 0) < 1.5, 'прелаз траје испод 1,5 µs');
});
test('млаз: временска база креће на окидач и иде слева надесно', () => {
  const z = napraviZrak(), t = [], v = [];
  for (let i = 0; i < 400; i++) { t.push(i * 50 + 1); v.push(nivo(i % 20 < 10 ? 500 : 3500, 0)); } // правоугаони, период 1 ms
  const p = signal({ rezim: 'yt', kanali: 'x', vreme: 200, okidac: { izvor: 'x', nivo: 1.65, ivica: 'rast', nacin: 'cekaj' } });
  z.dodaj(Float64Array.from(t), Uint32Array.from(v), 20000, p);
  const l = duzi(z), poceci = l.filter((d, i) => i === 0 || d[0] < l[i - 1][0] - 1);
  assert.ok(poceci.length > 3);
  for (const d of l) assert.ok(d[2] >= d[0] - 1e-6 && d[2] <= 5.001);
  for (const d of poceci) assert.ok(Math.abs(d[0] + 5) < 0.05, `потез креће на ${d[0]}`);
  const posle = l.filter((d) => d[0] > -4.5 && d[0] < -3); assert.ok(posle.every((d) => d[3] > 2), 'иза растуће ивице сигнал је горе');
});
test('млаз: AC одваја једносмерни део, GND даје нулу, а „обрни“ мења знак', () => {
  for (const [veza, ocekivano] of [['ac', 0], ['gnd', -4.125]]) {
    const z = napraviZrak(), s = signal(); s.x.veza = veza;
    z.dodaj(Float64Array.of(1), Uint32Array.of(nivo(3000, 0)), 2e6, s); z.uzmi(); z.stoji(10, s);
    assert.ok(Math.abs(duzi(z).at(-1)[2] - ocekivano) < 0.02, veza);
  }
  const z = napraviZrak(), s = signal(); s.x.obrni = true; z.dodaj(Float64Array.of(1), Uint32Array.of(nivo(4095, 0)), 100, s);
  assert.ok(Math.abs(duzi(z).at(-1)[2] + 4.125) < 0.01);
});

// ---- везе контролера ----
const stanje = (o = {}) => ({ L: { x: 0, y: 0 }, D: { x: 0, y: 0 }, dugmad: new Set(), ...o });
test('везе: имена ножица', () => {
  assert.deepEqual(['D2', '2', 'srb::d2', 'A0', 'PB_3', 'pb3', 'USER_BTN', 'nesto'].map(nozicaOd), ['PC8', 'PC8', 'PC8', 'PA0', 'PB3', 'PB3', 'PC13', null]);
});
test('везе: дугмад из Србин++-а, а у Понгу дА и дБ раде и на десном џојстику', () => {
  const v = vezeIzKoda('srb::povezxi_dugme(srb::dgore, srb::d2); srb::povezxi_dugme(srb::ddole, srb::d3); srb::povezxi_dugme(srb::da, srb::d4); srb::povezxi_dugme(srb::db, srb::d5);');
  assert.deepEqual(v.map((x) => [x.nozica, x.izvori.join()]), [['PC8', 'L.gore'], ['PB3', 'L.dole'], ['PB5', 'A,D.gore'], ['PB4', 'B,D.dole']]);
  const na = (s) => Object.fromEntries(naNozicama(v, stanje(s)).nozice);
  assert.deepEqual(na({}), { PC8: 2, PB3: 2, PB5: 2, PB4: 2 });
  assert.equal(na({ L: { x: 0, y: -1 } }).PC8, 0);
  assert.equal(na({ D: { x: 0, y: 1 } }).PB4, 0);
  assert.equal(na({ dugmad: new Set(['A']) }).PB5, 0);
  assert.equal(na({ dugmad: new Set(['K.gore']) }).PC8, 0);
});
test('везе: имена из Arduino и CubeMX кода', () => {
  const a = vezeIzKoda('#define LEVO 4\nconst int dugmeDesno = D5;\nconst int JOY_Y = A2;\nvoid setup() { pinMode(LEVO, INPUT_PULLUP); pinMode(dugmeDesno, INPUT_PULLUP); analogRead(JOY_Y); }');
  assert.deepEqual(a.map((x) => [x.nozica, x.vrsta, x.izvori[0]]), [['PB5', 'dugme', 'L.levo'], ['PB4', 'dugme', 'L.desno'], ['PB1', 'osa', 'L.y']]);
  assert.deepEqual(vezeIzKoda('#define GORE_Pin GPIO_PIN_10\n#define GORE_GPIO_Port GPIOB\n').map((x) => [x.nozica, x.izvori[0]]), [['PB10', 'L.gore']]);
});
test('везе: остале ножице добијају оно што је слободно', () => {
  const v = dopuniVeze([], ['PA0', 'PA1', 'PB1', 'PB0'], [['PC8', 'gore'], ['PB3', 'dole']]);
  assert.deepEqual(v.map((x) => x.izvori[0]), ['L.x', 'L.y', 'D.x', 'D.y', 'A', 'B']);
  assert.equal(v[5].pritisnuto, 1, 'отпорник ка маси: дугме спаја на 3,3 V');
  assert.equal(dopuniVeze(v, ['PA0'], [['PC8', 'gore']]), v);
  const { analogno } = naNozicama(v, stanje({ L: { x: 1, y: -1 } }));
  assert.deepEqual(analogno.slice(0, 2), [['PA0', 1], ['PA1', 0]]);
  assert.equal(naNozicama(v, stanje({ L: { x: 0, y: -1 } }), true).analogno[1][1], 1);
});
test('скица: декларације функција иду испред прве, а бројеви редова остају', () => {
  const t = skicaUCpp([{ ime: 'a.ino', tekst: 'int x;\nvoid setup() { f(); }\nvoid f() {}\nvoid loop() {}\n' }]);
  assert.match(t, /#include <Arduino\.h>/); assert.match(t, /void f\(\);/);
  assert.ok(t.indexOf('void f();') < t.indexOf('void setup() {')); assert.match(t, /#line 2 "a\.ino"\nvoid setup\(\) \{ f\(\); \}/);
});

// ---- плоча: већ преведени примери ----
const izgradjeno = fs.existsSync(path.join(GRADNJA, 'index.html'));
const primeri = izgradjeno ? fs.readdirSync(GRADNJA).filter((f) => f.startsWith('primer-')) : [];
test('плоча: сваки пример ради 0,6 s без грешке', { skip: !izgradjeno && 'емулатор није склопљен' }, async () => {
  const modul = await WebAssembly.compile(fs.readFileSync(path.join(E, 'jezgro.wasm')));
  assert.ok(primeri.length >= 16);
  let crta = 0;
  for (const f of primeri) {
    const p = await napraviPlocu(modul);
    p.ucitaj(new Uint8Array(fs.readFileSync(path.join(GRADNJA, f))));
    for (let i = 0; i < 6; i++) assert.equal(p.radi(100000), 'radi', `${f}: ${JSON.stringify(p.kvar())}`);
    assert.equal(p.mhz(), 250, f); if (p.izlaz().t.length > 1000) crta++;
    assert.deepEqual(p.upozorenja().filter((u) => !/I2C/.test(u)), [], f);
  }
  assert.ok(crta >= primeri.length - 2, `цртају: ${crta}`);
});

// ---- страница ----
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* прескочи */ }
const opcije = { skip: (!chromium && 'нема Playwright-а') || (!izgradjeno && 'емулатор није склопљен') };
let pregledac, server, adresa;
before(async () => {
  if (opcije.skip) return;
  server = http.createServer((z, o) => { const f = path.join(GRADNJA, z.url === '/' ? 'index.html' : path.basename(z.url)); if (!fs.existsSync(f)) { o.writeHead(404).end(); return; } o.writeHead(200, { 'content-type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' }[path.extname(f)] ?? 'text/plain' }); fs.createReadStream(f).pipe(o); });
  await new Promise((g) => server.listen(0, '127.0.0.1', g)); adresa = `http://localhost:${server.address().port}/`;
  pregledac = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
});
after(async () => { await pregledac?.close(); server?.close(); });

async function strana(o = {}, pre) {
  const c = await pregledac.newContext({ viewport: { width: 1280, height: 820 }, ...o }), p = await c.newPage(), greske = [];
  p.on('pageerror', (g) => greske.push(g.message));
  await pre?.(p);
  await p.goto(adresa); await p.waitForSelector('#u-pas .cm-content');
  p.kod = (l) => p.evaluate((x) => { document.getElementById(`j-${x}`).click(); return [...document.querySelectorAll(`#${x === 'srbin' ? 'u-pas' : 'u-cpp'} .cm-line`)].map((r) => r.textContent).join('\n').trim(); }, l);
  p.unesi = async (l, t) => { await p.click(`#j-${l}`); await p.locator(l === 'srbin' ? '#u-pas .cm-content' : '#u-cpp .cm-content').focus(); await p.keyboard.press('Control+A'); await p.evaluate((x) => { const d = new DataTransfer(); d.setData('text/plain', x); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t); };
  p.radi = () => p.waitForFunction(() => /MHz|не стиже/.test(document.getElementById('stanje').textContent), null, { timeout: 60000 });
  p.serijski = (r) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById('serijski-tekst').textContent), r, { timeout: 60000 }).catch(async () => { assert.fail(`серијски: ${await p.textContent('#serijski-tekst')} | ${await p.textContent('#poruke')} | ${await p.textContent('#stanje')}`); });
  p.kraj = async () => { assert.deepEqual(greske, []); await c.close(); };
  return p;
}

test('страница: пример ради одмах, а превод стоји уз Србин++', opcije, async () => {
  const p = await strana(); await p.radi();
  assert.match(await p.kod('srbin'), /програм Џојстици/);
  assert.equal(await p.getAttribute('#j-arduino', 'data-ima'), 'prevod');
  assert.match(await p.kod('arduino'), /srb::tosciloskop osc/);
  assert.equal(await p.kod('kocka'), '');
  await p.click('#j-srbin'); await p.selectOption('#cilj', 'kocka'); await p.click('#prevedi');
  await p.waitForFunction(() => document.getElementById('j-kocka').ariaSelected === 'true');
  assert.match(await p.textContent('#datoteke'), /dyojstici\.cpp/); assert.match(await p.kod('kocka'), /srb::tosciloskop osc/);
  await p.kraj();
});
test('страница: куцање у једној картици брише остале, а „Врати“ их враћа', opcije, async () => {
  const p = await strana(); await p.radi();
  await p.click('#j-kocka'); await p.locator('#u-cpp .cm-content').focus(); await p.keyboard.type('int a;');
  assert.equal(await p.kod('srbin'), ''); assert.equal(await p.kod('arduino'), ''); assert.equal(await p.kod('kocka'), 'int a;');
  await p.click('#obavestenje button');
  assert.match(await p.kod('srbin'), /програм Џојстици/); assert.equal(await p.kod('kocka'), '');
  // Измена превода прави од њега програм, а Србин++ се брише.
  await p.click('#j-arduino'); await p.locator('#u-cpp .cm-content').focus(); await p.keyboard.press('Control+Home'); await p.keyboard.type('// moje');
  assert.match(await p.kod('arduino'), /^\/\/ moje/); assert.equal(await p.kod('srbin'), ''); assert.equal(await p.getAttribute('#j-arduino', 'data-ima'), 'da');
  // Куцање у Србин++-у брише C++.
  await p.click('#j-srbin'); await p.locator('#u-pas .cm-content').focus(); await p.keyboard.type('program ');
  assert.equal(await p.kod('srbin'), 'програм'); assert.equal(await p.kod('arduino'), '');
  await p.reload(); await p.waitForSelector('#u-pas .cm-content'); assert.equal(await p.kod('srbin'), 'програм');
  await p.kraj();
});
test('страница: WASD, стрелице, Space и плаво дугме стижу до Arduino програма', opcije, async () => {
  const p = await strana();
  await p.unesi('arduino', `void setup() { Serial.begin(115200); analogReadResolution(12); pinMode(D2, INPUT_PULLUP); pinMode(USER_BTN, INPUT); }
void loop() { Serial.printf("L%d,%d D%d,%d S%d P%d\\n", analogRead(A0), analogRead(A1), analogRead(A2), analogRead(A3), digitalRead(D2), digitalRead(USER_BTN)); delay(20); }`);
  await p.click('#pokreni'); await p.serijski('L2048,2048 D2048,2048 S1 P0');
  const drzi = async (taster, r) => { await p.keyboard.down(taster); await p.serijski(`${r}[^\\n]*\\n$`); await p.keyboard.up(taster); };
  await drzi('KeyW', 'L2048,0 '); await drzi('KeyS', 'L2048,4095 '); await drzi('KeyA', 'L0,2048 '); await drzi('KeyD', 'L4095,2048 ');
  await drzi('ArrowUp', 'D2048,0 '); await drzi('ArrowDown', 'D2048,4095 '); await drzi('ArrowLeft', 'D0,2048 '); await drzi('ArrowRight', 'D4095,2048 ');
  await drzi('Space', 'S0 '); await drzi('Enter', 'P1');
  // Мишем: џојстик се вуче, дугме А се притиска.
  const s = await p.locator('#k-L').boundingBox(); await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width / 2 + 80, s.y + s.height / 2); await p.serijski('L4095,[^\\n]*\\n$'); await p.mouse.up(); await p.serijski('L2048,2048[^\\n]*\\n$');
  // Док се куца код, тастатура не помера контролер.
  await p.locator('#u-cpp .cm-content').focus(); await p.keyboard.down('KeyW'); await p.waitForTimeout(300); assert.equal(await p.locator('[data-smer=gore].dole').count(), 0); await p.keyboard.up('KeyW');
  await p.kraj();
});
test('страница: CubeMX код се преводи, а грешке показују ред', opcije, async () => {
  const p = await strana();
  await p.unesi('kocka', '#include "main.h"\nint main(void)\n{\n  HAL_Init();\n  SystemClock_Config();\n  nepoznato = 3;\n  while (1) {}\n}');
  await p.click('#pokreni'); await p.waitForSelector('#poruke .poruka[data-v=greska]', { timeout: 60000 });
  assert.match(await p.textContent('#poruke .poruka[data-v=greska]'), /main\.c: 6.*„nepoznato“ није декларисано/);
  await p.click('#poruke .poruka[data-v=greska]'); assert.match(await p.textContent('#mesto'), /Ред 6/);
  await p.unesi('kocka', '#include "main.h"\nint main(void) { HAL_Init(); SystemClock_Config(); *(volatile int*)0x10 = 5; while (1) {} }');
  await p.click('#pokreni'); await p.waitForFunction(() => /Процесор је стао.*празан показивач/.test(document.getElementById('poruke').textContent), null, { timeout: 60000 });
  await p.kraj();
});
test('страница: грешка у Србин++-у показује ред', opcije, async () => {
  const p = await strana(); await p.radi();
  await p.unesi('srbin', 'програм П;\n\nпроменљива\n  а: цео;\n\nпочетак\n  а := б;\nкрај.');
  await p.click('#pokreni'); await p.waitForSelector('#poruke .poruka[data-v=greska]');
  assert.match(await p.textContent('#poruke .poruka[data-v=greska]'), /Ред 7/);
  await p.kraj();
});
test('страница: подешавања екрана мењају слику и памте се', opcije, async () => {
  const p = await strana(); await p.radi();
  const pre = await p.locator('#ekran').boundingBox();
  await p.click('#s-ekran'); await p.locator('#a-velicina').fill('300'); await p.waitForTimeout(200);
  assert.equal(Math.round((await p.locator('#ekran').boundingBox()).width), 300); assert.notEqual(Math.round(pre.width), 300);
  await p.locator('#p-ekran select').first().selectOption('8x8'); const kv = await p.locator('#ekran').boundingBox(); assert.ok(Math.abs(kv.width - kv.height) < 2);
  await p.click('#s-zrak'); await p.click('.fosfori button:nth-child(4)');
  await p.locator('#p-zrak .brojcanik').first().focus(); await p.keyboard.press('Home'); assert.match(await p.locator('#p-zrak output').first().textContent(), /^0 %/);
  await p.keyboard.press('End');
  const boja = async () => { await p.waitForTimeout(400); return p.evaluate(() => { const c = document.createElement('canvas'), m = document.getElementById('mlaz'); c.width = m.width; c.height = m.height; const x = c.getContext('2d'); x.drawImage(m, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, r = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 240) { n++; r = r.map((v, k) => v + d[i + k]); } return { n, b: r.map((v) => v / Math.max(1, n)) }; }); };
  const plavi = await boja(); assert.ok(plavi.n > 100, `светлих тачака ${plavi.n}`); assert.ok(plavi.b[2] > plavi.b[1] * 0.95);
  await p.reload(); await p.waitForSelector('#u-pas .cm-content'); await p.click('#s-zrak'); assert.equal(await p.getAttribute('.fosfori button:nth-child(4)', 'aria-pressed'), 'true');
  await p.click('#s-ekran'); await p.click('#a-vrati'); assert.equal(await p.isChecked('#a-prikaz-popuni'), true);
  await p.click('#s-signal'); await p.click('.birac button:nth-child(2)'); assert.ok(await p.isVisible('text=Време и окидање'));
  await p.kraj();
});
test('страница: светла и тамна тема, и телефон без хоризонталног померања', opcije, async () => {
  const p = await strana({ viewport: { width: 360, height: 740 }, hasTouch: true });
  await p.radi(); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await p.click('#na-sto'); assert.ok(await p.isVisible('#ekran')); assert.equal(await p.isVisible('#kod'), false);
  assert.ok(await p.evaluate(() => document.getElementById('sto').scrollWidth <= document.getElementById('sto').clientWidth));
  for (const [w, h, najmanje] of [[360, 740, 300], [768, 1024, 420], [1000, 700, 260], [1920, 1080, 600]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
    const k = await p.locator('#ekran').boundingBox(); assert.ok(k.width >= najmanje, `екран је широк ${k.width} на ${w}`); assert.ok(k.x >= 0 && k.x + k.width <= w);
  }
  await p.setViewportSize({ width: 360, height: 740 });
  const boja = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor), pre = await boja();
  await p.click('#tema'); assert.notEqual(await boja(), pre); await p.reload(); assert.notEqual(await boja(), pre);
  await p.kraj();
});
test('страница: отварање и преузимање датотека, серијски улаз, „Намести“ и звук', opcije, async () => {
  const p = await strana({ acceptDownloads: true }); await p.radi();
  await p.setInputFiles('#biraj', { name: 'eho.ino', mimeType: 'text/plain', buffer: Buffer.from('void setup() { Serial.begin(115200); analogWriteResolution(12); tone(D9, 440); }\nvoid loop() { while (Serial.available()) { Serial.write(Serial.read()); Serial.write(46); } analogWrite(PA4, 1000); delayMicroseconds(50); analogWrite(PA4, 1400); delayMicroseconds(50); }\n') });
  await p.waitForFunction(() => document.getElementById('j-arduino').ariaSelected === 'true');
  assert.match(await p.kod('arduino'), /tone\(D9, 440\)/); assert.equal(await p.kod('srbin'), ''); await p.click('#j-arduino');
  const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { delete window.showSaveFilePicker; document.getElementById('preuzmi').click(); })]);
  assert.match(d.suggestedFilename(), /eho\.ino$|\.zip$/);
  await p.click('#pokreni'); await p.waitForFunction(() => document.getElementById('poruke').textContent.includes('Преведено за Arduino IDE'), null, { timeout: 60000 }); await p.radi();
  await p.click('#i-serijski'); await p.fill('#serijski-unos', 'abc'); await p.press('#serijski-unos', 'Enter'); await p.serijski('a\\.b\\.c\\.');
  await p.click('#namesti'); await p.waitForTimeout(200);
  assert.match(await p.locator('#p-signal output').first().textContent(), /^0,0[1-9]|^0,1/, 'мали сигнал тражи осетљивији канал');
  assert.equal(await p.getAttribute('#zvuk', 'aria-pressed'), 'true'); await p.click('#zvuk'); assert.equal(await p.getAttribute('#zvuk', 'aria-pressed'), 'false');
  await p.click('#pauza'); assert.match(await p.textContent('#stanje'), /[Пп]ауза|застала|заустављена/); await p.click('#stani'); assert.match(await p.textContent('#stanje'), /искључена/);
  const pre = (await p.locator('#kod').boundingBox()).width; await p.focus('#razdelnik'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); assert.ok((await p.locator('#kod').boundingBox()).width > pre);
  await p.kraj();
});
test('страница: ради и кад на серверу нема унапред преведених примера', opcije, async () => {
  let clang = 0;
  const p = await strana({}, async (p) => { await p.route('**/primer-*.elf', (r) => r.fulfill({ status: 404 })); p.on('request', (z) => { if (z.url().endsWith('clang.wasm.gz')) clang++; }); });
  await p.waitForFunction(() => /Притисни „Покрени“/.test(document.getElementById('stanje').textContent));
  assert.equal(clang, 0, 'преводилац се не преузима сам од себе');
  await p.click('#pokreni'); await p.radi(); assert.equal(clang, 1); assert.match(await p.textContent('#poruke'), /Преведено за Arduino IDE за/);
  await p.kraj();
});
