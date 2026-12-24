// Провера програма док се куца: синтакса (parser.js) и имена.
// Имена се проверавају попустљиво: реч је позната ако је декларисана било где у
// датотеци, уграђена у језик или потиче из укљученог модула. Типови се не проверавају.
import { parsiraj } from './parser.js';
import { TIPOVI, UGRADJENO, REZERVISANE, STARE_RECI, KONTEKSTUALNE } from './reci.js';

const LISTOVI = ['konst', 'tip', 'prom', 'polje', 'potprogram', 'svojstvo'];

/** Све што датотека декларише: { ime, pisano, vrsta, potpis, dok, vlasnik, od, do }. */
export function simboli(stablo, tekst) {
  const izlaz = [];
  if (!stablo) return izlaz;
  const isecak = (c) => tekst.slice(c.od, c.do).replace(/\s+/g, ' ').replace(/;\s*$/, '');
  const dodaj = (n, vrsta, potpis, dok = '', vlasnik = null) =>
    n && izlaz.push({ ime: n.ime, pisano: n.pisano, vrsta, potpis, dok, vlasnik, od: n.od, do: n.do });

  function tip(t, vlasnik) {
    if (!t) return;
    if (t.v === 'tNabrajanje') for (const n of t.vrednosti) dodaj(n, 'vrednost', `${n.pisano}: ${vlasnik ?? 'набрајање'}`);
    if (t.v === 'tSlog') for (const p of t.polja) dekl(p, vlasnik);
    if (t.v === 'tKlasa') for (const c of t.clanovi) dekl(c, vlasnik);
    if (t.tip) tip(t.tip, vlasnik);
  }
  function dekl(d, vlasnik = null) {
    if (d.v === 'konst') dodaj(d.naziv, 'konstanta', isecak(d).slice(0, 80), d.dok);
    if (d.v === 'tip') {
      const unapred = d.tip.unapred;
      if (!unapred) dodaj(d.naziv, 'tip', d.tip.v === 'tKlasa' ? `${d.naziv.pisano} = класа${d.tip.osnova ? `(${d.tip.osnova.pisano})` : ''}` : isecak(d).slice(0, 120), d.dok);
      tip(d.tip, d.naziv.pisano);
    }
    if (d.v === 'prom' || d.v === 'polje') {
      for (const n of d.imena) dodaj(n, d.v === 'polje' ? 'polje' : 'promenljiva', `${n.pisano}: ${isecak(d.tip).slice(0, 60)}`, d.dok, vlasnik);
      tip(d.tip, vlasnik);
    }
    if (d.v === 'svojstvo') dodaj(d.naziv, 'svojstvo', isecak(d), d.dok, vlasnik);
    if (d.v === 'potprogram') {
      if (!d.vlasnik && d.vrsta !== 'оператор') dodaj(d.naziv, vlasnik ? 'metoda' : 'potprogram', d.potpis, d.dok, vlasnik);
      for (const p of d.param) for (const n of p.imena) dodaj(n, 'parametar', `${n.pisano}: ${isecak(p.tip)}`, '', d.naziv.pisano);
      for (const u of d.dekl ?? []) dekl(u, null);
    }
  }
  for (const d of [...stablo.dekl, ...(stablo.impl?.dekl ?? [])]) dekl(d);
  return izlaz;
}

/** @param izvori { 'осцилоскоп': 'текст датотеке', … } */
export function pripremiModule(izvori) {
  const moduli = {};
  for (const [ime, tekst] of Object.entries(izvori)) {
    const r = parsiraj(tekst);
    moduli[ime] = {
      ime, tekst, stablo: r.stablo, greske: r.greske,
      simboli: simboli(r.stablo, tekst).filter((s) => s.vrsta !== 'parametar'),
    };
  }
  return moduli;
}

const DVOJNICI = { a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', x: 'х', y: 'у', j: 'ј', h: 'н', k: 'к', m: 'м', t: 'т', b: 'в' };
const kaoCirilica = (r) => [...r.toLowerCase()].map((z) => DVOJNICI[z] ?? '?').join('');

function razlika(a, b) { // Левенштајново растојање
  let red = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const novi = [i];
    for (let j = 1; j <= b.length; j++) novi[j] = Math.min(red[j] + 1, novi[j - 1] + 1, red[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    red = novi;
  }
  return red[b.length];
}
function najblize(rec, kandidati) {
  let najbolji = null, d = Math.min(3, Math.floor(rec.length / 3) + 1);
  for (const k of kandidati) {
    if (Math.abs(k.length - rec.length) >= d) continue;
    const r = razlika(rec, k);
    if (r < d) { d = r; najbolji = k; }
  }
  return najbolji;
}

export function proveri(tekst, moduli) {
  const { stablo, greske, komentari, tokeni } = parsiraj(tekst);
  const svoji = simboli(stablo, tekst);
  const rezultat = { stablo, tokeni, komentari, simboli: svoji, koristi: [], dijagnostike: [...greske] };
  // Довољно је једно упозорење: замена мења реч у целом програму.
  const stari = tokeni.filter((t) => t.vrsta === 'rec' && Object.hasOwn(STARE_RECI, t.tekst.toLowerCase()));
  if (stari.length) {
    const { od, do: kraj, tekst: stara, vrednost: nova } = stari[0];
    rezultat.dijagnostike.push({ od, do: kraj, tezina: 'upozorenje', poruka: `„${stara}“ се сада пише „${nova}“. Програм ради и овако.`, zameni: stari.map((t) => ({ od: t.od, do: t.do, tekst: t.vrednost })) });
  }
  if (!stablo) return rezultat;
  const upozori = (n, poruka) => rezultat.dijagnostike.push({ od: n.od, do: n.do, poruka, tezina: 'upozorenje' });

  const poznata = new Map([...Object.keys(TIPOVI), ...Object.keys(UGRADJENO)].map((r) => [r, r]));
  const dodajModul = (m) => { for (const s of m.simboli) poznata.set(s.ime, s.pisano); };
  const trazeni = [...stablo.koristi, ...(stablo.impl?.koristi ?? [])];
  if (moduli['систем']) dodajModul(moduli['систем']);
  for (const k of trazeni) {
    if (moduli[k.ime]) { dodajModul(moduli[k.ime]); poznata.set(k.ime, k.pisano); rezultat.koristi.push(k.ime); }
    else {
      const slican = najblize(k.ime, Object.keys(moduli));
      upozori(k, `Модул „${k.pisano}“ не постоји.${slican ? ` Можда „${slican}“?` : ''} Ако је твој, отвори и његову датотеку.`);
      rezultat.nepoznatModul = true;
    }
  }
  for (const s of svoji) poznata.set(s.ime, s.pisano);

  const prijavljeno = new Set();
  function upotreba(n) {
    if (!n || prijavljeno.has(n.od)) return;
    if (n.cpp) {
      const cir = kaoCirilica(n.ime);
      if (!cir.includes('?') && (poznata.has(cir) || n.ime.length === 1)) {
        prijavljeno.add(n.od);
        upozori(n, `„${n.pisano}“ је написано латиницом, па значи C++ име. Ако мислиш на ћирилично „${poznata.get(cir) ?? cir}“, откуцај га ћирилицом.`);
      }
      return;
    }
    if (poznata.has(n.ime) || rezultat.nepoznatModul) return;
    prijavljeno.add(n.od);
    const izModula = Object.values(moduli).find((m) => m.simboli.some((s) => s.ime === n.ime && !s.vlasnik));
    if (izModula) return upozori(n, `„${n.pisano}“ је у модулу „${izModula.ime}“. Додај га: користи ${izModula.ime};`);
    const slicna = najblize(n.ime, [...poznata.keys(), ...Object.keys(REZERVISANE), ...Object.keys(KONTEKSTUALNE)]);
    upozori(n, `Реч „${n.pisano}“ нигде није декларисана.${slicna ? ` Можда „${poznata.get(slicna) ?? slicna}“?` : ''}`);
  }
  function obidji(c) {
    if (!c || typeof c !== 'object') return;
    if (Array.isArray(c)) { c.forEach(obidji); return; }
    switch (c.v) {
      case 'ime': return upotreba(c);
      case 'clan': obidji(c.a); return upotreba(c.clan);
      case 'nasledjeno': return upotreba(c.naziv);
      case 'tIme': upotreba(c.naziv); return obidji(c.duzina);
      case 'slogVrednost': for (const p of c.polja) { upotreba(p.naziv); obidji(p.vrednost); } return;
      case 'tNabrajanje': case 'skoci': case 'oznake': return;
      case 'oznaka': return obidji(c.naredba);
      case 'potprogram': if (c.vlasnik) upotreba(c.vlasnik); break;
      case 'param': obidji(c.tip); return obidji(c.vrednost);
    }
    for (const [k, v] of Object.entries(c)) {
      if (LISTOVI.includes(c.v) && (k === 'naziv' || k === 'imena')) continue;
      if (k === 'vlasnik' || (c.v === 'program' && k === 'naziv') || k === 'koristi') continue;
      if (v && typeof v === 'object') obidji(v);
    }
  }
  obidji(stablo.dekl);
  obidji(stablo.telo);
  if (stablo.impl) { obidji(stablo.impl.dekl); obidji(stablo.impl.telo); }
  rezultat.dijagnostike.sort((a, b) => a.od - b.od);
  return rezultat;
}
