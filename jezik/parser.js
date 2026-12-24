// Парсер: токени → синтаксно стабло (AST). Правила су описана у jezik/gramatika.ebnf.
// Парсер не проверава типове и ништа не преводи. То је посао будућег преводиоца,
// који добија исто ово стабло.
import { leksiraj } from './lekser.js';
import { DIREKTIVE_POTPROGRAMA } from './reci.js';

const POREDJENJA = ['=', '<>', '<', '<=', '>', '>=', 'међу'];
const SABIRANJE = ['+', '-', 'или', 'ексили'];
const MNOZENJE = ['*', '/', 'дел', 'ост', 'и', 'помл', 'помд', '<<', '>>'];
const DODELE = [':=', '+=', '-=', '*=', '/='];
const POTPROGRAMI = ['процедура', 'функција', 'конструктор', 'деструктор', 'оператор'];
const ODELJCI = ['конст', 'тип', 'променљива', 'ознака', ...POTPROGRAMI];
const VIDLJIVOST = ['јавно', 'заштићено', 'приватно'];
const OPERATORI = ['+', '-', '*', '/', '=', '<>', '<', '<=', '>', '>=', 'дел', 'ост', 'и', 'или', 'не', 'ексили', 'помл', 'помд'];
// Речи на којима парсер може поново да „ухвати ритам“ после грешке.
const POCECI_NAREDBI = ['почетак', 'ако', 'случај', 'за', 'док', 'понављај', 'са', 'скочи', 'прекини', 'настави', 'изађи', 'цпп', 'асм'];

class SintaksnaGreska extends Error {
  constructor(od, kraj, poruka) { super(poruka); this.od = od; this.do = kraj; }
}

export function parsiraj(tekst) {
  const { tokeni, greske, komentari } = leksiraj(tekst);
  let p = 0;

  // ---- помоћне радње ----
  const tok = (k = 0) => tokeni[Math.min(p + k, tokeni.length - 1)];
  const je = (t, k = 0) => (tok(k).vrsta === 'rec' || tok(k).vrsta === 'znak') && tok(k).vrednost === t;
  const jeNeki = (lista, k = 0) => lista.some((t) => je(t, k));
  const jeRec = (t, k = 0) => tok(k).vrsta === 'ime' && tok(k).vrednost === t; // контекстуална реч
  const jeIme = (k = 0) => tok(k).vrsta === 'ime' || tok(k).vrsta === 'cpp';
  const uzmi = () => tokeni[p < tokeni.length - 1 ? p++ : p];
  const ako = (t) => (je(t) ? uzmi() : null);
  const kraj = () => (p > 0 ? tokeni[p - 1].do : 0);
  const opisTokena = () => {
    const t = tok();
    if (t.vrsta === 'kraj') return 'крај датотеке';
    return t.vrsta === 'rec' ? `реч „${t.tekst}“` : `„${t.tekst.length > 24 ? t.tekst.slice(0, 24) + '…' : t.tekst}“`;
  };
  const baci = (poruka, t = tok()) => { throw new SintaksnaGreska(t.od, Math.max(t.do, t.od + 1), poruka); };
  const zabelezi = (g) => {
    if (!(g instanceof SintaksnaGreska)) throw g;
    const zadnja = greske.at(-1);
    if (!zadnja || zadnja.od !== g.od) greske.push({ od: g.od, do: g.do, poruka: g.message, tezina: 'greska' });
  };
  const mora = (t, gde = '') => ako(t) ?? baci(`Очекује се „${t}“${gde && ' ' + gde}, а нађено је ${opisTokena()}.`);
  const cvor = (v, od, ostalo) => ({ v, od, do: kraj(), ...ostalo });

  /** Тачка-запета: ако фали, грешка се везује за крај претходне речи и парсирање тече даље. */
  function tz(gde = '') {
    if (ako(';')) return;
    const od = Math.max(kraj() - 1, 0);
    zabelezi(new SintaksnaGreska(od, kraj(), `Недостаје „;“${gde && ' ' + gde}.`));
  }
  function ime(sta = 'име') {
    const t = tok();
    if (!jeIme()) {
      baci(t.vrsta === 'rec'
        ? `„${t.tekst}“ је резервисана реч и не може да буде ${sta}.${t.vrednost === 'и' ? ' За бројач петље узми, на пример, „ј“, „к“ или „н“.' : ''}`
        : `Очекује се ${sta}, а нађено је ${opisTokena()}.`);
    }
    uzmi();
    return { v: 'ime', ime: t.vrsta === 'cpp' ? t.tekst : t.vrednost, pisano: t.tekst, cpp: t.vrsta === 'cpp', od: t.od, do: t.do };
  }
  function lista(f, razdvaja = ',') { const l = [f()]; while (ako(razdvaja)) l.push(f()); return l; }
  function preskociDo(reci) { while (tok().vrsta !== 'kraj' && !jeNeki(reci)) uzmi(); }

  /** Редови /// непосредно изнад декларације су њен опис. */
  function opis(od) {
    const redovi = [];
    let granica = od;
    for (let k = komentari.length - 1; k >= 0; k--) {
      const c = komentari[k];
      if (c.do > granica) continue;
      if (!c.red || !c.tekst.startsWith('/') || tekst.slice(c.do, granica).trim() !== '') break;
      redovi.unshift(c.tekst.slice(1).trim());
      granica = c.od;
    }
    return redovi.join(' ');
  }

  // ---- целине ----
  function datoteka() {
    if (je('модул')) return modul();
    const od = tok().od;
    mora('програм', 'на почетку');
    const naziv = ime('име програма'); tz('после имена програма');
    const koristi = deoKoristi();
    const dekl = deklaracije(true);
    let telo = null;
    try { telo = blok(); mora('.', 'после последњег „крај“'); } catch (g) { zabelezi(g); return cvor('program', od, { naziv, koristi, dekl, telo }); }
    if (tok().vrsta !== 'kraj') zabelezi(new SintaksnaGreska(tok().od, tok().do, 'После „крај.“ не сме да буде кода.'));
    return cvor('program', od, { naziv, koristi, dekl, telo });
  }
  function modul() {
    const od = tok().od; uzmi();
    const naziv = ime('име модула'); tz('после имена модула');
    let spoljni = null;
    if (jeRec('спољни')) { uzmi(); spoljni = niska('име C++ заглавља'); tz(); }
    mora('интерфејс');
    const koristi = deoKoristi();
    const dekl = deklaracije(false);
    let impl = null;
    if (!spoljni) {
      mora('имплементација');
      impl = { koristi: deoKoristi(), dekl: deklaracije(true), telo: null };
      if (je('почетак')) { impl.telo = blok(); } else mora('крај', 'на крају модула');
    } else mora('крај', 'на крају модула');
    try { mora('.', 'после последњег „крај“'); } catch (g) { zabelezi(g); }
    return cvor('modul', od, { naziv, spoljni, koristi, dekl, impl });
  }
  function deoKoristi() {
    if (!ako('користи')) return [];
    const l = lista(() => ime('име модула')); tz('после списка модула');
    return l;
  }
  function niska(sta) {
    if (tok().vrsta !== 'niska') baci(`Очекује се ${sta} између знакова ', а нађено је ${opisTokena()}.`);
    return uzmi().vrednost;
  }

  // ---- декларације ----
  function deklaracije(saTelima) {
    const izlaz = [];
    for (;;) {
      try {
        if (je('конст')) { uzmi(); odeljak(izlaz, konstanta); }
        else if (je('тип')) { uzmi(); odeljak(izlaz, tipDekl); }
        else if (je('променљива')) { uzmi(); odeljak(izlaz, () => promDekl('prom')); }
        else if (ako('ознака')) { const od = kraj(); izlaz.push(cvor('oznake', od, { imena: lista(() => ime('име ознаке')) })); tz(); }
        else if (jeNeki(POTPROGRAMI)) izlaz.push(potprogram(saTelima));
        else if (jeNeki(['почетак', 'крај', 'имплементација']) || tok().vrsta === 'kraj') return izlaz;
        else baci(`Очекује се декларација (конст, тип, променљива, процедура, функција) или „почетак“, а нађено је ${opisTokena()}.`);
      } catch (g) {
        zabelezi(g);
        const pre = p;
        preskociDo([...ODELJCI, 'почетак', 'крај', 'имплементација']);
        if (p === pre && jeNeki(['крај'])) return izlaz;
        if (p === pre && !jeNeki(['почетак'])) uzmi();
      }
    }
  }
  function odeljak(izlaz, f) {
    if (!jeIme()) ime(); // даје јасну поруку
    while (jeIme()) {
      const pre = p;
      try { izlaz.push(f()); } catch (g) {
        zabelezi(g);
        preskociDo([';', ...ODELJCI, 'почетак', 'крај', 'имплементација']);
        ako(';');
        if (p === pre) uzmi();
      }
    }
  }
  function konstanta() {
    const od = tok().od, dok = opis(od), naziv = ime('име константе');
    const t = ako(':') ? tip() : null;
    if (je(':=')) baci('Константа се задаје знаком „=“, не „:=“.');
    mora('=', 'после имена константе');
    const vrednost = pocetna(); tz('после константе');
    return cvor('konst', od, { naziv, tip: t, vrednost, dok });
  }
  function tipDekl() {
    const od = tok().od, dok = opis(od), naziv = ime('име типа');
    mora('=', 'после имена типа');
    const t = tip(); tz('после типа');
    return cvor('tip', od, { naziv, tip: t, dok });
  }
  function promDekl(v) {
    const od = tok().od, dok = opis(od), imena = lista(() => ime('име променљиве'));
    mora(':', 'после имена променљиве');
    const t = tip();
    let adresa = null, vrednost = null;
    if (jeRec('апсолутно')) { uzmi(); adresa = izraz(); }
    if (je(':=')) baci('Почетна вредност се у декларацији задаје знаком „=“, не „:=“.');
    if (ako('=')) vrednost = pocetna();
    if (v === 'polje' && je('крај')) return cvor(v, od, { imena, tip: t, vrednost, dok }); // последње поље сме без ;
    tz('после декларације');
    return cvor(v, od, { imena, tip: t, adresa, vrednost, dok });
  }
  /** Почетна вредност: израз, (1, 2, 3) за низ или (х: 1; у: 2) за слог. */
  function pocetna() {
    if (!je('(')) return izraz();
    const pre = p, od = tok().od;
    uzmi();
    if (jeIme() && je(':', 1)) {
      const polja = lista(() => { const n = ime(); mora(':'); return { naziv: n, vrednost: pocetna() }; }, ';');
      mora(')');
      return cvor('slogVrednost', od, { polja });
    }
    const l = lista(pocetna);
    if (l.length > 1 || (l[0].v === 'nizVrednost' && je(')') && !jeNeki(MNOZENJE.concat(SABIRANJE), 1))) {
      mora(')');
      return cvor('nizVrednost', od, { elementi: l });
    }
    p = pre;
    return izraz();
  }

  // ---- типови ----
  function tip() {
    const od = tok().od;
    if (ako('испарљив')) return cvor('tIsparljiv', od, { tip: tip() });
    if (ako('^')) return cvor('tPokazivac', od, { na: nazivTipa() });
    if (ako('паковано')) {
      if (!jeNeki(['слог', 'низ'])) baci('После „паковано“ иде „слог“ или „низ“.');
      const t = tip(); t.pakovano = true; return t;
    }
    if (ako('низ')) {
      let opsezi = null;
      if (ako('[')) { opsezi = lista(opseg); mora(']'); }
      mora('од', 'после „низ“');
      const el = tip();
      return cvor('tNiz', od, { opsezi, tip: el });
    }
    if (ako('скуп')) { mora('од', 'после „скуп“'); const el = tip(); return cvor('tSkup', od, { tip: el }); }
    if (ako('слог')) {
      const polja = [];
      while (jeIme()) {
        try { polja.push(promDekl('polje')); } catch (g) { zabelezi(g); preskociDo([';', 'крај', 'почетак']); ako(';'); }
      }
      mora('крај', 'на крају слога');
      return cvor('tSlog', od, { polja });
    }
    if (je('класа')) return klasa();
    if (jeNeki(['процедура', 'функција'])) {
      const fja = uzmi().vrednost === 'функција';
      const param = parametri();
      let vraca = null;
      if (fja) { mora(':', 'и тип резултата функције'); vraca = nazivTipa(); }
      return cvor('tPotprogram', od, { param, vraca });
    }
    if (ako('(')) {
      const el = lista(() => { const n = ime('име вредности'); n.dok = ''; if (ako('=')) n.vrednost = izraz(); return n; });
      mora(')', 'на крају набрајања');
      return cvor('tNabrajanje', od, { vrednosti: el });
    }
    if (jeIme() && !je('..', 1) && !jeNeki(SABIRANJE.concat(MNOZENJE), 1)) return nazivTipa();
    if (tok().vrsta === 'rec' && tok().vrednost !== 'не') baci(`Очекује се тип, а нађено је ${opisTokena()}.`);
    return opseg();
  }
  function nazivTipa() {
    const od = tok().od, naziv = ime('име типа');
    let duzina = null;
    if (naziv.ime === 'ниска' && ako('[')) { duzina = izraz(); mora(']'); }
    return cvor('tIme', od, { naziv, duzina });
  }
  function opseg() {
    const od = tok().od, a = prostIzraz();
    if (!je('..')) {
      if (a.v === 'ime') return cvor('tIme', od, { naziv: a, duzina: null }); // низ[ТБоја] од …
      baci('Опсег се пише са две тачке, на пример 1..10.');
    }
    uzmi();
    const b = prostIzraz();
    return cvor('tOpseg', od, { a, b });
  }
  function klasa() {
    const od = tok().od; uzmi();
    if (je(';')) return cvor('tKlasa', od, { osnova: null, clanovi: [], unapred: true });
    let osnova = null;
    if (ako('(')) { osnova = ime('име основне класе'); mora(')'); }
    const clanovi = [];
    let vidljivost = 'јавно';
    while (!je('крај')) {
      if (tok().vrsta === 'kraj') baci('Класа није затворена: недостаје „крај“.');
      const pre = p;
      try {
        if (jeNeki(VIDLJIVOST)) { vidljivost = uzmi().vrednost; continue; }
        const clan = je('својство') ? svojstvo()
          : jeNeki(POTPROGRAMI) ? potprogram(false, true)
          : jeIme() ? promDekl('polje')
          : baci(`Очекује се поље, метода или својство класе, а нађено је ${opisTokena()}.`);
        clanovi.push(Object.assign(clan, { vidljivost }));
      } catch (g) {
        zabelezi(g);
        preskociDo([';', 'крај', ...VIDLJIVOST, ...POTPROGRAMI, 'почетак']);
        if (je('почетак')) throw g;
        ako(';');
        if (p === pre) uzmi();
      }
    }
    mora('крај');
    return cvor('tKlasa', od, { osnova, clanovi });
  }
  function svojstvo() {
    const od = tok().od, dok = opis(od); uzmi();
    const naziv = ime('име својства'); mora(':'); const t = nazivTipa();
    let cita = null, pise = null;
    if (jeRec('чита')) { uzmi(); cita = ime(); }
    if (jeRec('пише')) { uzmi(); pise = ime(); }
    if (!cita && !pise) baci('Својство мора да има „чита“ или „пише“.');
    tz('после својства');
    return cvor('svojstvo', od, { naziv, tip: t, cita, pise, dok });
  }

  // ---- потпрограми ----
  function parametri() {
    if (!ako('(')) return [];
    if (ako(')')) return [];
    const l = lista(() => {
      const od = tok().od;
      const prenos = ako('променљива') ? 'променљива' : ako('конст') ? 'конст' : null;
      const imena = lista(() => ime('име параметра'));
      mora(':', 'и тип параметра');
      const t = je('низ') ? tip() : nazivTipa();
      const vrednost = ako('=') ? izraz() : null;
      return cvor('param', od, { prenos, imena, tip: t, vrednost });
    }, ';');
    mora(')', 'на крају списка параметара');
    return l;
  }
  function potprogram(saTelom, uKlasi = false) {
    const od = tok().od, dok = opis(od), vrsta = uzmi().vrednost;
    let naziv, vlasnik = null;
    if (vrsta === 'оператор') {
      if (!jeNeki(OPERATORI)) baci('После „оператор“ иде знак, на пример +.');
      const t = uzmi();
      naziv = { v: 'ime', ime: t.vrednost, pisano: t.tekst, od: t.od, do: t.do };
    } else {
      naziv = ime('име потпрограма');
      if (!uKlasi && ako('.')) { vlasnik = naziv; naziv = ime('име методе'); }
    }
    const param = parametri();
    let vraca = null;
    if (vrsta === 'функција' || vrsta === 'оператор') {
      if (!je(':')) baci('Функција мора да има тип резултата, на пример „: цео“.');
      uzmi(); vraca = nazivTipa();
    } else if (je(':')) baci(`Само функција враћа вредност, а ово је ${vrsta}.`);
    const potpis = tekst.slice(od, kraj()).replace(/\s+/g, ' ');
    tz('после заглавља');
    const dir = [];
    while (tok().vrsta === 'ime' && DIREKTIVE_POTPROGRAMA.includes(tok().vrednost)) {
      const d = { ime: uzmi().vrednost };
      if (d.ime === 'спољна' || d.ime === 'прекид') d.cppIme = niska(d.ime === 'прекид' ? 'име обраде прекида (нпр. \'TIM2_IRQHandler\')' : 'C++ име');
      tz(`после „${d.ime}“`);
      dir.push(d);
    }
    const cv = { vrsta, naziv, vlasnik, param, vraca, dir, dok, potpis };
    if (!saTelom || dir.some((d) => d.ime === 'унапред' || d.ime === 'спољна')) return cvor('potprogram', od, cv);
    cv.dekl = deklaracije(true);
    cv.telo = blok();
    tz('после „крај“ потпрограма');
    return cvor('potprogram', od, cv);
  }

  // ---- наредбе ----
  function blok() {
    const od = tok().od;
    mora('почетак');
    const n = naredbe(['крај']);
    if (!ako('крај')) baci('Блок није затворен: недостаје „крај“.');
    return cvor('blok', od, { naredbe: n });
  }
  /** Низ наредби до неке од завршних речи. */
  function naredbe(do_) {
    const l = [];
    for (;;) {
      while (ako(';'));
      if (jeNeki([...do_, '.']) || tok().vrsta === 'kraj') return l;
      if (jeNeki([...POTPROGRAMI, 'променљива', 'конст', 'тип', 'имплементација'])) return l; // претходни блок није затворен
      const pre = p;
      try {
        l.push(naredba());
        if (je('иначе') && !do_.includes('иначе')) baci(tokeni[p - 1].vrednost === ';' ? 'Испред „иначе“ не сме да стоји „;“.' : '„Иначе“ је овде без свог „ако“.');
        if (!jeNeki([...do_, ';'])) tz('на крају наредбе');
      } catch (g) {
        zabelezi(g);
        while (tok().vrsta !== 'kraj' && !jeNeki([';', ...do_, ...POCECI_NAREDBI, ...POTPROGRAMI, 'крај'])) uzmi();
        if (p === pre && !jeNeki(do_)) uzmi();
      }
    }
  }
  /** Једна наредба иза онда / иначе / ради. */
  function podnaredba() {
    if (jeNeki([';', 'крај', 'иначе', 'до'])) return cvor('prazna', tok().od, {});
    return naredba();
  }
  function naredba() {
    const od = tok().od;
    if (je('почетак')) return blok();
    if (ako('ако')) {
      const uslov = izraz(); mora('онда', 'после услова');
      const onda = podnaredba();
      if (je(';') && je('иначе', 1)) {
        const t = uzmi();
        zabelezi(new SintaksnaGreska(t.od, t.do, 'Испред „иначе“ не сме да стоји „;“.'));
      }
      const inace = ako('иначе') ? podnaredba() : null;
      return cvor('ako', od, { uslov, onda, inace });
    }
    if (ako('док')) { const uslov = izraz(); mora('ради', 'после услова'); const telo = podnaredba(); return cvor('dok', od, { uslov, telo }); }
    if (ako('понављај')) { const l = naredbe(['до']); mora('до', 'и услов на крају петље „понављај“'); const uslov = izraz(); return cvor('ponavljaj', od, { naredbe: l, uslov }); }
    if (ako('за')) {
      if (jeRec('сваки') && jeIme(1)) {
        uzmi();
        const prom = ime('име променљиве'); mora('из'); const niz = izraz(); mora('ради');
        const telo = podnaredba();
        return cvor('zaSvaki', od, { prom, niz, telo });
      }
      const prom = ime('бројач петље'); mora(':=', 'после бројача'); const od_ = izraz();
      if (!jeNeki(['до', 'надоле'])) baci(`Очекује се „до“ или „надоле“, а нађено је ${opisTokena()}.`);
      const nadole = uzmi().vrednost === 'надоле', do_ = izraz();
      let korak = null;
      if (jeRec('корак')) { uzmi(); korak = izraz(); }
      mora('ради', 'после граница петље');
      const telo = podnaredba();
      return cvor('za', od, { prom, pocetak: od_, granica: do_, nadole, korak, telo });
    }
    if (ako('случај')) {
      const sta = izraz(); mora('од', 'после израза');
      const grane = []; let inace = null;
      while (!jeNeki(['крај', 'иначе']) && tok().vrsta !== 'kraj') {
        const vrednosti = lista(() => { const a = prostIzraz(); return ako('..') ? cvor('opseg', a.od, { a, b: prostIzraz() }) : a; });
        mora(':', 'после вредности');
        const telo = podnaredba();
        grane.push({ vrednosti, telo });
        if (!jeNeki(['крај', 'иначе'])) tz('после гране');
      }
      if (ako('иначе')) { ako(':'); inace = naredbe(['крај']); }
      mora('крај', 'на крају наредбе „случај“');
      return cvor('slucaj', od, { sta, grane, inace });
    }
    if (ako('са')) { const l = lista(izraz); mora('ради'); const telo = podnaredba(); return cvor('sa', od, { objekti: l, telo }); }
    if (ako('скочи')) return cvor('skoci', od, { oznaka: ime('име ознаке') });
    if (ako('прекини')) return cvor('prekini', od, {});
    if (ako('настави')) return cvor('nastavi', od, {});
    if (ako('изађи')) { let vrednost = null; if (ako('(')) { vrednost = izraz(); mora(')'); } return cvor('izadji', od, { vrednost }); }
    if (jeNeki(['цпп', 'асм'])) {
      const jezik = uzmi().vrednost, sadrzaj = uzmi().vrednost;
      mora(jezik === 'цпп' ? 'крајцпп' : 'крајасм');
      return cvor('sirovo', od, { jezik, sadrzaj });
    }
    if (je('иначе')) baci('„Иначе“ је овде без свог „ако“. Можда је испред њега вишак „;“.');
    if (jeIme() && je(':', 1)) { const oznaka = ime(); uzmi(); const naredba_ = podnaredba(); return cvor('oznaka', od, { oznaka, naredba: naredba_ }); }
    if (!jeIme() && !jeNeki(['наслеђено', 'себе', '('])) baci(`Очекује се наредба, а нађено је ${opisTokena()}.`);
    const levo = cinilac();
    if (jeNeki(DODELE)) { const op = uzmi().vrednost; return cvor('dodela', od, { levo, op, desno: izraz() }); }
    if (je('=')) baci('Додела вредности се пише „:=“. Знак „=“ само пореди.');
    if (!['poziv', 'ime', 'clan', 'nasledjeno'].includes(levo.v)) baci('Ово је израз, а овде мора да стоји наредба.', tokeni[p - 1]);
    return cvor('pozivNaredba', od, { izraz: levo });
  }

  // ---- изрази (приоритети као у Паскалу) ----
  function izraz() {
    const od = tok().od;
    const a = prostIzraz();
    if (!jeNeki(POREDJENJA)) return a;
    const op = uzmi().vrednost, b = prostIzraz();
    if (jeNeki(POREDJENJA)) baci('Свако поређење иде у своје заграде: (а > 1) и (б < 5).');
    return cvor('binarni', od, { op, a, b });
  }
  function prostIzraz() {
    const od = tok().od;
    let a = jeNeki(['-', '+']) ? (() => { const op = uzmi().vrednost; return cvor('unarni', od, { op, a: clanIzraza() }); })() : clanIzraza();
    while (jeNeki(SABIRANJE)) { const op = uzmi().vrednost, b = clanIzraza(); a = cvor('binarni', od, { op, a, b }); }
    return a;
  }
  function clanIzraza() {
    const od = tok().od;
    let a = cinilac();
    while (jeNeki(MNOZENJE)) { const op = uzmi().vrednost, b = cinilac(); a = cvor('binarni', od, { op, a, b }); }
    return a;
  }
  function cinilac() {
    const t = tok(), od = t.od;
    if (['broj', 'realan', 'niska'].includes(t.vrsta)) { uzmi(); return cvor(t.vrsta, od, { vrednost: t.vrednost }); }
    if (jeNeki(['тачно', 'нетачно'])) return cvor('logicki', od, { vrednost: uzmi().vrednost === 'тачно' });
    if (ako('ништа')) return cvor('nista', od, {});
    if (jeNeki(['не', '-', '+'])) { const op = uzmi().vrednost, a = cinilac(); return cvor('unarni', od, { op, a }); }
    if (ako('@')) { const a = cinilac(); return cvor('adresa', od, { a }); }
    if (ako('[')) {
      const el = je(']') ? [] : lista(() => { const a = izraz(); return ako('..') ? cvor('opseg', a.od, { a, b: izraz() }) : a; });
      mora(']', 'на крају скупа');
      return cvor('skup', od, { elementi: el });
    }
    let a;
    if (ako('(')) { const u = izraz(); mora(')', 'за отворену заграду'); a = cvor('zagrade', od, { a: u }); }
    else if (ako('себе')) a = cvor('sebe', od, {});
    else if (ako('наслеђено')) a = cvor('nasledjeno', od, { naziv: jeIme() ? ime() : null });
    else if (jeIme()) a = ime();
    else baci(tok().vrsta === 'rec' ? `Очекује се израз, а „${t.tekst}“ је резервисана реч.` : `Очекује се израз, а нађено је ${opisTokena()}.`);
    for (;;) {
      if (ako('.')) a = cvor('clan', od, { a, clan: ime('име поља или методе') });
      else if (ako('^')) a = cvor('sadrzaj', od, { a });
      else if (ako('[')) { const ind = lista(izraz); mora(']', 'за отворену заграду'); a = cvor('indeks', od, { a, indeksi: ind }); }
      else if (ako('(')) { const arg = je(')') ? [] : lista(izraz); mora(')', 'на крају позива'); a = cvor('poziv', od, { a, arg }); }
      else return a;
    }
  }

  let stablo = null;
  try { stablo = datoteka(); } catch (g) { zabelezi(g); }
  greske.sort((x, y) => x.od - y.od);
  return { stablo, greske, tokeni, komentari };
}
