// Склапа емулатор у фасциклу gradnja/: страница, две нити (плоча и преводилац), и оно што оне учитавају.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zakrpi } from '../aplikacija/src/python.js';
import { zakrpiClang } from './src/zakrpe.js';
import { napravi } from './src/gradnja.js';

const ovde = path.dirname(fileURLToPath(import.meta.url)), koren = path.join(ovde, '..'), van = path.join(ovde, 'gradnja');
const citaj = (...p) => fs.readFileSync(path.join(ovde, ...p), 'utf8');
const svi = (dir, kraj) => fs.readdirSync(path.join(koren, dir)).filter((f) => kraj.test(f)).sort().map((f) => [f.normalize(), citaj('..', dir, f)]);
const CLANG = path.join(ovde, 'node_modules/microbit-clang-wasm/gen');
fs.mkdirSync(van, { recursive: true });

// ---- примери ----
const prvaRecenica = (t) => t.trim().replace(/\s+/g, ' ').split(/(?<=[.!?])\s/)[0];
const srbin = [...svi('emulator/primeri/srbin', /^(?!почетни).*\.txt$/), ...svi('primeri', /\.txt$/)].map(([f, tekst]) => {
  const ime = f.replace(/^\d+-/, ''), naslov = ime.slice(0, -4);
  return { ime, naslov: naslov[0].toUpperCase() + naslov.slice(1), tekst, opis: prvaRecenica(tekst.match(/\{([^$}][^}]*)\}/)?.[1] ?? ''), prvi: ime === 'Џојстици.txt' };
});
const cpp = (dir, kraj, glavna) => svi(`emulator/primeri/${dir}`, kraj).filter(([f]) => /^\d/.test(f)).map(([f, tekst]) => ({
  ime: glavna, naslov: f.replace(/^\d+-|\.\w+$/g, ''), tekst, opis: prvaRecenica(tekst.match(/^\/\/ .*(?:\n\/\/ .*)*/m)[0].replace(/^\/\/ ?/gm, '')) }));
const primeri = {
  srbin: { pocetni: citaj('primeri/srbin/почетни.txt'), lista: srbin },
  arduino: { pocetni: citaj('primeri/arduino/pocetni.ino'), lista: cpp('arduino', /\.ino$/, 'skica.ino') },
  kocka: { pocetni: citaj('primeri/cube/pocetni.c'), lista: cpp('cube', /\.c$/, 'main.c') },
};

// ---- примери унапред преведени: раде одмах, без преузимања преводиоца ----
async function gotovi() {
  const ostava = path.join(ovde, 'node_modules/.gotovo'), GOTOVO = {};
  fs.mkdirSync(ostava, { recursive: true });
  const poslovi = [];
  for (const cilj of ['arduino', 'kocka']) {
    for (const p of primeri[cilj].lista) poslovi.push([cilj, { [p.ime]: p.tekst }, p.naslov]);
    const tekstovi = JSON.stringify(primeri.srbin.lista.map((p) => p.tekst));
    const r = JSON.parse(execFileSync(process.env.PYTHON ?? 'python3', ['-c', `import sys, json
from prevodilac import prevedi
m = {i: open(f'moduli/{i}.txt', encoding='utf-8').read() for i in ${JSON.stringify(svi('moduli', /\.txt$/).map(([f]) => f.slice(0, -4)))}}
print(json.dumps([prevedi(t, '${cilj}', m) for t in json.load(sys.stdin)]))`], { cwd: koren, input: tekstovi, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }));
    r.forEach((x, i) => {
      if (!x.uredu) throw new Error(`${primeri.srbin.lista[i].naslov}: ${x.greske[0].poruka}`);
      const d = Object.fromEntries(x.datoteke.filter((y) => y.ime !== 'UPUTSTVO.txt').sort((a, b) => (b.ime === x.glavna) - (a.ime === x.glavna)).map((y) => [y.ime, y.tekst]));
      if (x.cubemx) d['srb_rucke.cpp'] = x.cubemx;
      poslovi.push([cilj, d, primeri.srbin.lista[i].naslov]);
    });
  }
  // Преведени примери важе док се не промени иједан део од којег настају.
  const verzija = createHash('sha256');
  for (const f of ['paket/biblioteke.tar.gz', 'src/gradnja.js', 'src/dopuna.js', 'src/pravila.js', 'src/skica.js']) verzija.update(fs.readFileSync(path.join(ovde, f)));
  const v = verzija.digest('hex').slice(0, 8);
  let s = null, bajtova = 0;
  for (const [cilj, datoteke, naslov] of poslovi) {
    const h = createHash('sha256').update(JSON.stringify([cilj, datoteke])).digest('hex').slice(0, 24), f = path.join(ostava, `${h}-${v}.elf`);
    if (!fs.existsSync(f)) {
      if (!s) {
        const js = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clang-')), 'clang.mjs'); fs.writeFileSync(js, zakrpiClang(fs.readFileSync(path.join(CLANG, 'bundle.js'), 'utf8')));
        const m = await import(pathToFileURL(js)); m.setAssetLoader((i) => new Uint8Array(i.endsWith('.tar') ? zlib.gunzipSync(fs.readFileSync(path.join(ovde, 'paket/biblioteke.tar.gz'))) : fs.readFileSync(path.join(CLANG, i)))); s = m.createSession();
      }
      const r = await napravi(s, cilj, datoteke);
      if (!r.uredu) throw new Error(`${naslov} (${cilj}): ${r.poruke[0]?.poruka ?? r.izlaz}`);
      if (r.poruke.length) console.warn(`${naslov} (${cilj}):`, r.poruke.map((p) => p.poruka).join('; '));
      fs.writeFileSync(f, r.elf);
    }
    const ime = `primer-${h}.wasm`; // наставак који сваки сервер уме да пошаље
    fs.copyFileSync(f, path.join(van, ime)); bajtova += fs.statSync(f).size;
    GOTOVO[h] = ime;
  }
  console.log(`Преведени примери: ${poslovi.length}, ${(bajtova / 1024).toFixed(0)} KB`);
  return GOTOVO;
}

// ---- датотеке преводиоца ----
function datotekeClanga() {
  const DATOTEKE = {};
  for (const [ime, put, izvor] of [['llvm.core.wasm', 'clang.wasm', null], ...[2, 3, 4].map((n) => [`llvm.core${n}.wasm`, `clang${n}.wasm`, null]), ['llvm-resources.tar', 'biblioteke.wasm', 'paket/biblioteke.tar.gz']]) {
    const cilj = path.join(van, put), veliko = ime === 'llvm.core.wasm', polazno = izvor ? path.join(ovde, izvor) : path.join(CLANG, ime);
    if (veliko && !(fs.existsSync(cilj) && fs.statSync(cilj).mtimeMs > fs.statSync(polazno).mtimeMs)) fs.writeFileSync(cilj, zlib.gzipSync(fs.readFileSync(polazno), { level: 9 }));
    else if (!veliko) fs.copyFileSync(polazno, cilj);
    DATOTEKE[ime] = { put, bajtova: fs.statSync(cilj).size, sabijeno: veliko || Boolean(izvor) };
  }
  return DATOTEKE;
}

const upy = path.join(ovde, 'node_modules/@micropython/micropython-webassembly-pyscript');
const podaci = {
  moduli: () => Object.fromEntries(svi('moduli', /\.txt$/).map(([f, t]) => [f.slice(0, -4), t])),
  biblioteka: () => Object.fromEntries(svi('biblioteka', /\.[ch]pp$/)),
  python: () => Object.fromEntries(svi('prevodilac', /\.py$/).filter(([f]) => f !== '__main__.py')),
  'primeri-emulatora': () => primeri,
};
const srbinDodatak = {
  name: 'srbin', setup(b) {
    b.onResolve({ filter: /^srbin:/ }, (a) => ({ path: a.path.slice(6), namespace: 'srbin' }));
    b.onLoad({ filter: /^micropython$/, namespace: 'srbin' }, () => ({ contents: zakrpi(fs.readFileSync(path.join(upy, 'micropython.mjs'), 'utf8')), loader: 'js' }));
    b.onLoad({ filter: /^clang$/, namespace: 'srbin' }, () => ({ contents: zakrpiClang(fs.readFileSync(path.join(CLANG, 'bundle.js'), 'utf8')), loader: 'js' }));
    b.onLoad({ filter: /.*/, namespace: 'srbin' }, (a) => ({ contents: JSON.stringify(podaci[a.path]()), loader: 'json' }));
    // Делови прве апликације користе исте пакете, и то ове одавде, да уређивач не би био склопљен из два издања.
    b.onResolve({ filter: /^@/ }, (a) => (a.resolveDir.startsWith(ovde) ? null : b.resolve(a.path, { resolveDir: ovde, kind: a.kind })));
  },
};
const spakuj = async (ulaz, define = {}) => (await build({
  entryPoints: [path.join(ovde, ulaz)], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none', loader: { '.wasm': 'binary' },
  external: ['node:*'], define: { 'import.meta.url': '"https://srbin.invalid/"', ...Object.fromEntries(Object.entries(define).map(([k, v]) => [k, JSON.stringify(v)])) }, plugins: [srbinDodatak], logLevel: 'warning',
})).outputFiles[0].text;

const OPSEG = { cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116', latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD' };
const slova = [['onest', 'Onest', 400], ['onest', 'Onest', 500], ['onest', 'Onest', 600], ['onest', 'Onest', 700], ['jetbrains-mono', 'JetBrains Mono', 400], ['jetbrains-mono', 'JetBrains Mono', 600]].flatMap(([paket, ime, debljina]) => Object.entries(OPSEG).map(([pismo, opseg]) => (
  `@font-face{font-family:"${ime}";font-weight:${debljina};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(ovde, `node_modules/@fontsource/${paket}/files/${paket}-${pismo}-${debljina}-normal.woff2`)).toString('base64')}) format("woff2");unicode-range:${opseg}}`))).join('\n');

for (const f of fs.readdirSync(van)) if (f.startsWith('primer-')) fs.rmSync(path.join(van, f));
const GOTOVO = await gotovi();
const [glavni, plocaJs, clangJs] = await Promise.all([spakuj('src/main.js', { GOTOVO }), spakuj('src/ploca-radnik.js'), spakuj('src/clang-radnik.js', { DATOTEKE: datotekeClanga() })]);
const html = citaj('src/index.html').replaceAll('LOGO', () => `data:image/png;base64,${fs.readFileSync(path.join(koren, 'aplikacija/src/logo.png')).toString('base64')}`)
  .replace('/*STIL*/', () => citaj('src/stil.css').replace('/*SLOVA*/', () => slova)).replace('/*PROGRAM*/', () => glavni.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync(path.join(van, 'index.html'), html);
fs.writeFileSync(path.join(van, 'ploca-radnik.js'), plocaJs);
fs.writeFileSync(path.join(van, 'clang-radnik.js'), clangJs);
fs.copyFileSync(path.join(ovde, 'jezgro.wasm'), path.join(van, 'jezgro.wasm'));
if (fs.existsSync(path.join(ovde, 'LICENCE.txt'))) fs.copyFileSync(path.join(ovde, 'LICENCE.txt'), path.join(van, 'LICENCE.txt'));
for (const f of fs.readdirSync(van).filter((x) => !x.startsWith('primer-'))) console.log(f.padEnd(18), `${(fs.statSync(path.join(van, f)).size / 1024).toFixed(0)} KB`);
