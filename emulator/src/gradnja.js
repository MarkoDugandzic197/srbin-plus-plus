// Прави програм за NUCLEO-H533RE од датотека из картице: превођење, допуна и повезивање.
import { ZASTAVICE, UKLJUCI, VARIJANTE } from './pravila.js';
import { dopuna } from './dopuna.js';
import { skicaUCpp } from './skica.js';

const RAD = 'rad';
const tekst = (b) => new TextDecoder().decode(b);

/** Покреће алат и враћа { kod, tekst } свега што је исписао. */
async function alat(s, komanda) {
  const delovi = [];
  const uhvati = (b) => { if (b) delovi.push(tekst(b)); };
  const kod = await s.run(komanda, { stdout: uhvati, stderr: uhvati });
  return { kod, tekst: delovi.join('') };
}

const PORUKA = /^(?:\/?rad\/)?([^\n:]+):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/gm;
function poruke(izlaz) {
  return [...izlaz.matchAll(PORUKA)].map(([, ime, red, kolona, vrsta, poruka]) => (
    { ime, red: +red, kolona: +kolona, vrsta: vrsta.replace('fatal ', ''), poruka })).filter((p) => p.vrsta !== 'note');
}

/** Имена која .o датотеке дају и траже. */
async function imena(s, objekti) {
  const { tekst: t } = await alat(s, ['llvm-nm', ...objekti]);
  const ima = new Set(), trazi = new Set();
  for (const [, vrsta, ime] of t.matchAll(/^(?:[0-9a-f]+)?\s*([A-Za-z]) (\S+)$/gm)) (vrsta === 'U' || vrsta === 'w' ? trazi : ima).add(ime);
  for (const i of ima) trazi.delete(i);
  return { ima, trazi };
}

/**
 * @param s сесија Clang-а (createSession)
 * @param {'arduino'|'kocka'} cilj
 * @param {Record<string,string>} datoteke име → текст
 * @param {(sta: string) => void} javi напредак
 * @returns {{ uredu, elf?, poruke, izlaz, napomene, dopuna?, vreme }}
 */
export async function napravi(s, cilj, datoteke, javi = () => {}) {
  const pocetak = performance.now();
  await s.remove(RAD);
  const upisi = (ime, t) => s.writeFile(`${RAD}/${ime}`, t);
  const izvori = [];
  let opcije = [];
  if (cilj === 'arduino') {
    const skice = Object.keys(datoteke).filter((i) => i.endsWith('.ino'));
    for (const [ime, t] of Object.entries(datoteke)) if (!ime.endsWith('.ino')) await upisi(ime, t);
    if (skice.length) { await upisi('skica.ino.cpp', skicaUCpp(skice.map((ime) => ({ ime, tekst: datoteke[ime] })))); izvori.push('skica.ino.cpp'); }
    opcije = (datoteke['build_opt.h'] ?? '').split(/\s+/).filter((o) => /^-[DUfW]/.test(o));
  } else {
    for (const [ime, t] of Object.entries(datoteke)) await upisi(ime, t);
  }
  izvori.push(...Object.keys(datoteke).filter((i) => /\.(c|cc|cpp|cxx|s)$/i.test(i)));

  const sve = { uredu: false, poruke: [], izlaz: '', napomene: [] };
  const kraj = (jos) => ({ ...sve, ...jos, vreme: performance.now() - pocetak });
  const prevedi = async (ime) => {
    const cpp = !/\.(c|s)$/i.test(ime), o = `${RAD}/${ime}.o`;
    const r = await alat(s, [cpp ? 'clang++' : 'clang', ...ZASTAVICE.sve, ...(cpp ? ZASTAVICE.cpp : ZASTAVICE.c), '-Wall', '-Wno-unused-const-variable', '-Wno-unknown-pragmas',
      '-fno-caret-diagnostics', '-fdiagnostics-color=never', '-fmessage-length=0', ...opcije, `-I${RAD}`, ...UKLJUCI[cilj].flatMap((o) => (o.startsWith('-I') ? ['-isystem', o.slice(2)] : [o])), '-c', `${RAD}/${ime}`, '-o', o]);
    sve.izlaz += r.tekst;
    sve.poruke.push(...poruke(r.tekst));
    return r.kod === 0 ? o : null;
  };
  const objekti = [];
  for (const ime of izvori) {
    javi(`Преводим ${ime}`);
    const o = await prevedi(ime);
    if (o) objekti.push(o); else return kraj();
  }
  if (!objekti.length) return kraj({ izlaz: 'Нема шта да се преведе.' });

  if (cilj === 'kocka') {
    const d = dopuna(await imena(s, objekti), Object.values(datoteke).join('\n'));
    await upisi('dopuna.c', d.tekst);
    sve.dopuna = d.tekst; sve.napomene = d.napomene;
    const o = await prevedi('dopuna.c');
    if (!o) return kraj();
    objekti.push(o);
  }

  javi('Повезујем');
  const L = '/usr/lib';
  let biblioteke;
  if (cilj === 'arduino') {
    const v = VARIJANTE.find((x) => x.zastavice.length === opcije.filter((o) => VARIJANTE[7].zastavice.includes(o)).length && x.zastavice.every((z) => opcije.includes(z)));
    biblioteke = [`${L}/ard_start.o`, '--whole-archive', `${L}/libomotac.a`, `${L}/libomotac_${v.ime}.a`, '--no-whole-archive',
      '--start-group', `${L}/libdodaci.a`, `${L}/libsrb_ard.a`, `${L}/libjezgro.a`, `${L}/libjezgro_${v.ime}.a`];
  } else {
    biblioteke = [`${L}/kocka_start.o`, '--whole-archive', `${L}/libkocka.a`, '--no-whole-archive', '--start-group', `${L}/libsrb_kocka.a`];
  }
  const r = await alat(s, ['ld.lld', '--color-diagnostics=never', '--gc-sections', '--entry=Reset_Handler', '--no-warn-mismatch', '-T', cilj === 'arduino' ? '/usr/ard/program.ld' : '/usr/kocka/program.ld',
    ...objekti, ...biblioteke, `${L}/libc.a`, `${L}/libm.a`, `${L}/libc++.a`, `${L}/libc++abi.a`, `${L}/libclang_rt.builtins.a`, '--end-group', '-o', `${RAD}/program.elf`]);
  sve.izlaz += r.tekst;
  if (r.kod) { sve.poruke.push(...greskePovezivanja(r.tekst)); return kraj(); }
  return kraj({ uredu: true, elf: await s.readFile(`${RAD}/program.elf`) });
}

/** lld прича о симболима. Овде се издваја име и место у којем се користи. */
function greskePovezivanja(t) {
  const l = [];
  for (const [ceo, sta] of t.matchAll(/^ld\.lld: error: (.*(?:\n>>>.*)*)/gm)) {
    const nema = sta.match(/^undefined symbol: (.+)/), dvaput = sta.match(/^duplicate symbol: (.+)/);
    const gde = ceo.match(/referenced by ([\w.+-]+?)(?:\.ino)?\.\w+:?(\d*)/);
    const ime = (nema ?? dvaput)?.[1].split('\n')[0];
    l.push({ ime: null, red: 0, kolona: 0, vrsta: 'error', simbol: ime ?? null, iz: gde?.[1],
      poruka: nema ? `Нигде није написано „${ime}“, а програм то користи.` : dvaput ? `„${ime}“ постоји два пута.` : sta.split('\n')[0] });
  }
  return l;
}
