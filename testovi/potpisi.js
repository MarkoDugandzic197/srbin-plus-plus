// Од декларација у moduli/*.срб прави C++ код који се преводи само ако C++ библиотека
// има баш те функције, методе, типове и константе. Тако модул и библиотека не могу да
// се разиђу. Правила за типове и параметре су иста она из dokumentacija/prevod-u-cpp.md.
import { uCppIme } from '../jezik/slova.js';
import { TIPOVI } from '../jezik/reci.js';
import { moduli } from './pomoc.js';

const klase = new Set();
for (const m of Object.values(moduli)) for (const d of m.stablo.dekl) if (d.v === 'tip' && d.tip.v === 'tKlasa') klase.add(d.naziv.ime);

const cppIme = (n) => (n.cpp ? n.ime : `srb::${uCppIme(n.ime)}`);
function cppTip(t) {
  if (t.v === 'tPokazivac') return `${cppTip(t.na)}*`;
  if (t.v === 'tPotprogram') return `${t.vraca ? cppTip(t.vraca) : 'void'} (*)(${cppParam(t.param)})`;
  return t.naziv.cpp ? t.naziv.ime : TIPOVI[t.naziv.ime]?.cpp ?? cppIme(t.naziv);
}
function cppParam(param) {
  return param.flatMap((p) => p.imena.map(() => {
    if (p.tip.v === 'tNiz') return `srb::otvoren_niz<${p.prenos === 'променљива' ? '' : 'const '}${cppTip(p.tip.tip)}>`;
    const t = cppTip(p.tip);
    if (p.prenos === 'променљива' || (p.prenos === 'конст' && klase.has(p.tip.naziv.ime))) return `${t}&`;
    return p.prenos === 'конст' ? `const ${t}&` : t;
  })).join(', ');
}
const vrednost = (v, cilj) => (v.v === 'ime' ? cppIme(v) : `${v.vrednost}${cilj === 'realan' ? 'f' : ''}`);

export function potpisi(imena) {
  const c = ['#include <type_traits>', ...imena.map((i) => `#include "${moduli[i].stablo.spoljni}"`), 'void provera() {'];
  const potprogram = (d, klasa) => {
    const ime = d.vrsta === 'оператор' ? `srb::operator${d.naziv.ime}` : `srb::${klasa ? `${uCppIme(klasa)}::` : ''}${uCppIme(d.naziv.ime)}`;
    c.push(`  (void)static_cast<${d.vraca ? cppTip(d.vraca) : 'void'} (${klasa ? `srb::${uCppIme(klasa)}::` : ''}*)(${cppParam(d.param)})>(&${ime});`);
  };
  for (const i of imena) for (const d of moduli[i].stablo.dekl) {
    if (d.v === 'potprogram') potprogram(d);
    if (d.v === 'konst') c.push(`  static_assert(${cppIme(d.naziv)} == ${vrednost(d.vrednost, d.vrednost.v)});`);
    if (d.v !== 'tip') continue;
    const ime = cppIme(d.naziv), t = d.tip;
    if (t.v === 'tNabrajanje') t.vrednosti.forEach((n, k) => c.push(`  static_assert(${cppIme(n)} == ${k} && std::is_same_v<decltype(${cppIme(n)}), ${ime}>);`));
    else if (t.v === 'tSlog') for (const p of t.polja) for (const n of p.imena) c.push(`  static_assert(std::is_same_v<decltype(${ime}::${uCppIme(n.ime)}), ${cppTip(p.tip)}>);`);
    else if (t.v === 'tKlasa') {
      if (t.osnova) c.push(`  static_assert(std::is_base_of_v<${cppIme(t.osnova)}, ${ime}>);`);
      for (const m of t.clanovi) potprogram(m, d.naziv.ime);
    } else c.push(`  static_assert(std::is_same_v<${ime}, ${cppTip(t)}>);`);
  }
  c.push('}');
  return c.join('\n');
}
