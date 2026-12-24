// Преводилац (Python): слаже се са уређивачем, а преведени програми заиста раде.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { koren, citaj, moduli, srbDatoteke } from './pomoc.js';
import { REZERVISANE, DIREKTIVE_POTPROGRAMA, UPUTSTVA, TIPOVI, UGRADJENO } from '../jezik/reci.js';
import { AZBUKA, uCppIme } from '../jezik/slova.js';
import { parsiraj } from '../jezik/parser.js';

const imaGpp = spawnSync('g++', ['--version']).status === 0;
const privremeno = fs.mkdtempSync(path.join(os.tmpdir(), 'srbin-'));
test.after(() => fs.rmSync(privremeno, { recursive: true, force: true }));
const TEKSTOVI = Object.fromEntries(Object.entries(moduli).map(([ime, m]) => [ime, m.tekst]));

/** Python враћа места у знаковима; за текст ван основне равни JavaScript их броји друкчије, али провере њега не користе. */
function python(zadaci) {
  const r = spawnSync('python3', [path.join(koren, 'testovi/prevodilac/most.py')], { input: JSON.stringify(zadaci), encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const prevedi = (tekst, cilj = 'kocka', dodatni = {}) => ({ sta: 'prevedi', tekst, cilj, moduli: { ...TEKSTOVI, ...dodatni } });
const primeri = srbDatoteke('primeri').map((f) => [f, citaj(`primeri/${f}`)]);

test('речи, типови и слова су исти у преводиоцу и у уређивачу', () => {
  const imena = [...AZBUKA, 'њушкало', 'ЏЕП', 'class', 'цласс', 'инт', 'брзина_2', 'Ђорђе', 'ауто'];
  const [t, cpp] = python([{ sta: 'tabele' }, { sta: 'imena', imena }]);
  assert.deepEqual(t.rezervisane, Object.keys(REZERVISANE).sort());
  assert.deepEqual(t.direktive, DIREKTIVE_POTPROGRAMA);
  assert.deepEqual(t.uputstva, Object.keys(UPUTSTVA).sort());
  assert.deepEqual(Object.keys(t.tipovi).sort(), Object.keys(TIPOVI).sort());
  assert.deepEqual(t.ugradjeno, Object.keys(UGRADJENO).sort());
  assert.equal(t.azbuka, AZBUKA);
  assert.deepEqual(cpp, imena.map(uCppIme));
});

test('исте грешке у писању налазе и преводилац и уређивач', () => {
  const tekstovi = [];
  for (const [, t] of [primeri[2], primeri[3], ...srbDatoteke('testovi/prevodilac').map((f) => [f, citaj(`testovi/prevodilac/${f}`)])]) {
    for (let i = 40; i < t.length; i += Math.ceil(t.length / 25)) tekstovi.push(t.slice(0, i), t.slice(0, i) + t.slice(i + 13));
  }
  const py = python(tekstovi.map((tekst) => ({ sta: 'pisanje', tekst })));
  tekstovi.forEach((t, i) => assert.deepEqual(py[i], parsiraj(t).greske.map((g) => [g.od, g.poruka]), t.slice(-60)));
});

test('сви примери се преводе за оба циља', () => {
  const svi = primeri.flatMap(([, t]) => [prevedi(t, 'arduino'), prevedi(t, 'kocka')]);
  python(svi).forEach((r, i) => {
    assert.deepEqual(r.greske, []);
    const glavna = r.datoteke.find((d) => d.ime === r.glavna);
    assert.match(glavna.ime, svi[i].cilj === 'arduino' ? /\.ino$/ : /\.cpp$/);
    assert.equal(glavna.mapa.length, glavna.tekst.split('\n').length - 1);
    assert.ok(Math.max(...glavna.mapa) <= svi[i].tekst.split('\n').length);
    for (const d of r.biblioteka) assert.ok(fs.existsSync(path.join(koren, 'biblioteka', d)), d);
    for (const d of r.datoteke) assert.doesNotMatch(d.tekst, /[\x01-\x08]/);
  });
});

/** Преводи програм па га покреће на рачунару, са проверама приступа меморији. */
function naRacunaru(ime, dodatni = {}) {
  const [r] = python([prevedi(citaj(`testovi/prevodilac/${ime}.txt`), 'kocka', dodatni)]);
  assert.deepEqual(r.greske, []);
  const dir = path.join(privremeno, r.naziv), izlaz = path.join(dir, 'program');
  fs.mkdirSync(dir, { recursive: true });
  for (const d of r.datoteke) fs.writeFileSync(path.join(dir, d.ime), d.tekst);
  const cpp = [...r.datoteke.filter((d) => d.ime.endsWith('.cpp')).map((d) => path.join(dir, d.ime)), path.join(koren, 'testovi/prevodilac/pokreni.cpp'),
    ...['srb_osnova', 'srb_osciloskop', 'srb_slova'].map((n) => path.join(koren, `biblioteka/${n}.cpp`)), path.join(koren, 'testovi/racunar.cpp')];
  const g = spawnSync('g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function', '-DSRB_RACUNAR', '-g', '-O1', '-fsanitize=address,undefined', '-fno-sanitize-recover=all',
    `-I${dir}`, `-I${path.join(koren, 'biblioteka')}`, `-I${path.join(koren, 'testovi')}`, ...cpp, '-o', izlaz], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const p = spawnSync(izlaz, { encoding: 'utf8', timeout: 20_000 });
  assert.equal(p.status, 0, `${p.stdout}\n${p.stderr}`);
  return p.stdout;
}
test('преведен програм „све“ ради: свака наредба даје што треба', { skip: !imaGpp && 'нема g++' }, () => {
  assert.match(naRacunaru('све', { бодови: citaj('testovi/prevodilac/бодови.txt') }), /прошло 105, пало 0/);
});
test('преведен програм „имена“ ради: имена се не сударају са C++-ом', { skip: !imaGpp && 'нема g++' }, () => {
  assert.match(naRacunaru('имена'), /прошло 24, пало 0/);
});

test('погрешне наредбе добијају јасну поруку на правом месту', () => {
  const okvir = (n) => `програм П; користи плоча;
тип ТБоја = (Црвена, Зелена, Плава); ТОбј = класа приватно тајно: цео; јавно процедура ради_нешто; крај;
конст ТРИ = 3;
променљива а, б: цео; р: реалан; т: логички; с: ниска; м: бајт; низови: низ[1..5] од цео; боја: ТБоја; обј: ТОбј;
процедура ТОбј.ради_нешто; почетак крај;
функција збир(а, б: цео): цео; почетак резултат := а + б; крај;
процедура попут(променљива а: цео); почетак а := 1; крај;
почетак
${n};
крај.`;
  const lose = {
    "а := 'текст'": /треба „цео“, а ово је текст/, 'а := р': /цео/, 'с := 5': /у_ниску/, 'збир(1)': /аргумен/, 'ТРИ := 5': /констант/i, 'низови[7] := 1': /1\.\.5/,
    'ако а онда б := 1': /логички/, 'за р := 1 до 3 ради а := 1': /цео|број/, 'прекини': /петљ/, 'м := 300': /бајт/, 'боја := 1': /ТБоја/, 'а^ := 5': /показивач/,
    'низови.х := 1': /„х“/, 'скочи негде': /негде/, 'обј.нема': /нема/, 'обј := 3': /ТОбј/, 'попут(5)': /променљив/, 'т := т + т': /./, 'случај а од 1: б := 1; 1: б := 2; крај': /већ постоји/,
    'непознато := 1': /непознато/, 'а := попут(б)': /./,
  };
  const r = python(Object.keys(lose).map((n) => prevedi(okvir(n))));
  Object.entries(lose).forEach(([n, poruka], i) => {
    assert.equal(r[i].uredu, false, n);
    assert.match(r[i].greske[0].poruka, poruka, n);
    assert.equal(r[i].greske[0].red, 9, `${n}: ${r[i].greske[0].poruka}`);
  });
});

test('сваки ред C++ блока зна свој ред у програму', () => {
  const [r] = python([prevedi('програм П;\nпочетак\n  цпп\n\n    prvo();\n    drugo();\n  крајцпп\nкрај.\n', 'arduino')]);
  const d = r.datoteke[0], redovi = d.tekst.split('\n');
  assert.equal(d.mapa[redovi.findIndex((x) => x.includes('prvo()'))], 5);
  assert.equal(d.mapa[redovi.findIndex((x) => x.includes('drugo()'))], 6);
});

test('прекиди и HAL-ове повратне функције имају C++ потпис који HAL очекује', () => {
  const t = `програм П; користи плоча; променљива к: испарљив цео;
процедура дугме; прекид 'EXTI13_IRQHandler'; почетак HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_13); крај;
процедура откуцај(променљива т: TIM_HandleTypeDef); прекид 'HAL_TIM_PeriodElapsedCallback'; почетак ако т.Instance = TIM3 онда увећај(к); крај;
почетак HAL_TIM_Base_Start_IT(@htim3); крај.`;
  const [r] = python([prevedi(t, 'arduino')]), d = (ime) => r.datoteke.find((x) => x.ime === ime)?.tekst ?? '';
  assert.deepEqual(r.greske, []);
  assert.ok(d('p.ino').includes('extern "C" void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef* t_p) {\n    TIM_HandleTypeDef& t = *t_p;'), d('p.ino'));
  assert.match(d('srb_rucke.cpp'), /HAL_NVIC_EnableIRQ\(EXTI13_IRQn\)/);
  assert.ok(d('srb_rucke.cpp').includes('extern "C" void TIM3_IRQHandler() { HAL_TIM_IRQHandler(&htim3); }'), d('srb_rucke.cpp'));
  assert.match(d('srb_rucke.cpp'), /HAL_NVIC_EnableIRQ\(TIM3_IRQn\)/);
  assert.deepEqual(d('build_opt.h').trim().split('\n').sort(), ['-DHAL_EXTI_MODULE_DISABLED', '-DHAL_TIM_MODULE_ONLY']);
});

test('цели програми из упутстава се преводе', () => {
  const svi = ['README.md', ...fs.readdirSync(path.join(koren, 'dokumentacija')).filter((f) => f.endsWith('.md')).map((f) => `dokumentacija/${f}`)]
    .flatMap((f) => [...citaj(f).matchAll(/```pascal\n([\s\S]*?)```/g)].map((m) => [f, m[1]])).filter(([, k]) => /^\s*(\{[^$][^}]*\}\s*)?програм/.test(k));
  assert.ok(svi.length > 3);
  python(svi.map(([, k]) => prevedi(k, 'arduino'))).forEach((r, i) => assert.deepEqual(r.greske.map((g) => `${g.red}: ${g.poruka}`), [], svi[i][0]));
});

test('командна линија прави Arduino скицу и датотеке за CubeIDE', () => {
  const p = (...a) => spawnSync('python3', ['-m', 'prevodilac', ...a], { cwd: koren, encoding: 'utf8' });
  assert.equal(p('primeri/03-понг.txt', '-o', privremeno).status, 0);
  assert.ok(fs.existsSync(path.join(privremeno, 'pong/pong.ino')) && fs.existsSync(path.join(privremeno, 'pong/srb_izlaz_h533.cpp')));
  assert.equal(p('primeri/03-понг.txt', '--cilj', 'cube', '-o', path.join(privremeno, 'cube')).status, 0);
  assert.ok(fs.existsSync(path.join(privremeno, 'cube/pong/Core/Src/pong.cpp')) && fs.existsSync(path.join(privremeno, 'cube/pong/Core/Inc/srb_osciloskop.hpp')));
  assert.equal(p('testovi/prevodilac/све.txt', '--prikazi').status, 0); // модул „бодови“ је у истој фасцикли
  const f = path.join(privremeno, 'lose.txt');
  fs.writeFileSync(f, 'програм П;\nпочетак\n  а := 1;\nкрај.\n');
  const g = p(f);
  assert.equal(g.status, 1);
  assert.match(g.stderr, /lose\.txt:3:3: грешка: /);
});

const mpy = path.join(koren, 'aplikacija/node_modules/@micropython/micropython-webassembly-pyscript');
test('у апликацији (MicroPython) превод је исти као у обичном Python-у', { skip: !fs.existsSync(mpy) && 'npm install у фасцикли aplikacija' }, async () => {
  const { zakrpi, pokreniPrevodilac } = await import('../aplikacija/src/python.js');
  const mjs = path.join(privremeno, 'micropython.mjs');
  fs.writeFileSync(mjs, zakrpi(fs.readFileSync(path.join(mpy, 'micropython.mjs'), 'utf8')));
  const { loadMicroPython } = await import(mjs);
  const izvori = Object.fromEntries(fs.readdirSync(path.join(koren, 'prevodilac')).filter((f) => f.endsWith('.py') && f !== '__main__.py').map((f) => [f, citaj(`prevodilac/${f}`)]));
  const prevodi = await pokreniPrevodilac(loadMicroPython, fs.readFileSync(path.join(mpy, 'micropython.wasm')), izvori);
  const bodovi = { бодови: citaj('testovi/prevodilac/бодови.txt') };
  const zadaci = [...primeri.map(([, t]) => t), citaj('testovi/prevodilac/све.txt'), citaj('testovi/prevodilac/имена.txt'), "програм П; променљива а: цео; почетак а := 'б'; в := 1; крај."]
    .flatMap((t) => [prevedi(t, 'arduino', bodovi), prevedi(t, 'kocka', bodovi)]);
  python(zadaci).forEach((r, i) => assert.deepEqual(prevodi(zadaci[i].tekst, zadaci[i].cilj, zadaci[i].moduli), r));
  // Превише угнежђених заграда не обара преводилац.
  const duboko = prevodi(`програм П; променљива а: цео; почетак а := ${'('.repeat(4000)}1${')'.repeat(4000)}; крај.`, 'arduino', TEKSTOVI);
  assert.match(duboko.greske[0].poruka, /превише угнежђених/);
  assert.equal(prevodi(primeri[0][1], 'arduino', TEKSTOVI).uredu, true);
});
