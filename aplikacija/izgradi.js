// Склапа апликацију у једну HTML датотеку: код, изглед, слова, модуле и примере.
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { zakrpi } from './src/python.js';

const ovde = new URL('.', import.meta.url), koren = new URL('../', ovde);
const citaj = (put, od = ovde) => readFileSync(new URL(put, od), 'utf8');
const svi = (dir, kraj) => readdirSync(new URL(dir, koren)).filter((f) => kraj.test(f)).sort().map((f) => [f.normalize(), citaj(dir + encodeURIComponent(f), koren)]);
const srb = (dir) => svi(dir, /\.txt$/).map(([f, tekst]) => [f.slice(0, -4), tekst]);
const upy = new URL('node_modules/@micropython/micropython-webassembly-pyscript/', ovde);

const podaci = {
  moduli: () => Object.fromEntries(srb('moduli/')),
  // Опис примера је први коментар у датотеци; редни број служи само за редослед.
  primeri: () => Object.fromEntries(srb('primeri/').map(([ime, tekst]) => [ime.replace(/^\d+-/, ''), { opis: tekst.match(/\{([^$}][^}]*)\}/)?.[1].trim().split(/(?<=\.)\s/)[0].replace(/\s+/g, ' ') ?? '', tekst }])),
  biblioteka: () => Object.fromEntries(svi('biblioteka/', /\.[ch]pp$/)),
  python: () => Object.fromEntries(svi('prevodilac/', /\.py$/).filter(([f]) => f !== '__main__.py')),
};
const r = await build({
  entryPoints: [new URL('src/main.js', ovde).pathname], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none',
  nodePaths: [new URL('node_modules', ovde).pathname], loader: { '.wasm': 'binary' },
  external: ['node:*'], define: { 'import.meta.url': '"file:///"' }, // део MicroPython-а који важи само за Node
  plugins: [{
    name: 'srbin', setup(b) {
      b.onResolve({ filter: /^srbin:/ }, (a) => ({ path: a.path.slice(6), namespace: 'srbin' }));
      b.onLoad({ filter: /^micropython$/, namespace: 'srbin' }, () => ({ contents: zakrpi(citaj('micropython.mjs', upy)), loader: 'js' }));
      b.onLoad({ filter: /.*/, namespace: 'srbin' }, (a) => ({ contents: JSON.stringify(podaci[a.path]()), loader: 'json' }));
    },
  }],
});

const OPSEG = { cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116', latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' };
const slova = [['fira-code', 'Fira Code', 400], ['fira-code', 'Fira Code', 600], ['fira-sans-condensed', 'Fira Sans Condensed', 400], ['fira-sans-condensed', 'Fira Sans Condensed', 600], ['fira-sans-condensed', 'Fira Sans Condensed', 700]]
  .flatMap(([paket, ime, debljina]) => Object.entries(OPSEG).map(([pismo, opseg]) => {
    const f = readFileSync(new URL(`node_modules/@fontsource/${paket}/files/${paket}-${pismo}-${debljina}-normal.woff2`, ovde)).toString('base64');
    return `@font-face{font-family:"${ime}";font-weight:${debljina};src:url(data:font/woff2;base64,${f}) format("woff2");unicode-range:${opseg}}`;
  })).join('\n');

const html = citaj('src/index.html')
  .replaceAll('LOGO', () => `data:image/png;base64,${readFileSync(new URL('src/logo.png', ovde)).toString('base64')}`)
  .replace('/*STIL*/', () => citaj('src/stil.css').replace('/*SLOVA*/', () => slova))
  .replace('/*PROGRAM*/', () => r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
const izlaz = new URL(encodeURIComponent('Србин++.html'), ovde);
writeFileSync(izlaz, html);
console.log(`Србин++.html: ${(html.length / 1024).toFixed(0)} KB`);
