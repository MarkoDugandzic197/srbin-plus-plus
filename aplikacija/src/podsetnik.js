// Списак речи језика и свега из библиотеке, са претрагом. Прави се из jezik/reci.js
// и модула, па не може да се разиђе са оним што уређивач проверава.
import { REZERVISANE, KONTEKSTUALNE, TIPOVI, UGRADJENO, UPUTSTVA } from '../../jezik/reci.js';
import { otkucaj } from '../../jezik/slova.js';

const OPIS_MODULA = { осцилоскоп: 'цртање и игре', плоча: 'NUCLEO-H533RE', систем: 'увек укључен' };

/** „krug“ → „круг“, да претрага ради и латиницом. */
function uCirilicu(tekst) {
  let izlaz = '';
  for (const z of tekst) {
    const o = otkucaj(izlaz.slice(-1), z);
    izlaz = o ? izlaz.slice(0, izlaz.length - o.brisi) + o.umetni : izlaz + z;
  }
  return izlaz;
}

function grupe(moduli) {
  const rec = (v) => ([r, x]) => ({ kod: x.oblik ?? r, umetni: r, v, opis: x.pas && x.pas !== '–' ? `${x.pas} · ${x.opis}` : x.opis });
  const reci = Object.entries({ ...REZERVISANE, ...KONTEKSTUALNE }).map(rec('rec'));
  const g = [
    { naslov: 'Речи језика', uz: 'и шта су у Паскалу', stavke: reci },
    { naslov: 'Типови', uz: 'бројеви, знакови, показивачи', stavke: Object.entries(TIPOVI).map(rec('tip')) },
    { naslov: 'Уграђене функције', uz: 'увек доступне', stavke: Object.entries(UGRADJENO).map(rec('potprogram')) },
    { naslov: 'Упутства преводиоцу', uz: '{$…}', stavke: Object.entries(UPUTSTVA).map(([r, x]) => ({ ...rec('rec')([r, x]), umetni: `{$${r}}`, kod: x.oblik ?? `{$${r}}` })) },
  ];
  const modul = (ime) => {
    const { simboli } = moduli[ime];
    const vazno = (s) => (s.ime === 'тосцилоскоп' ? 0 : s.vrsta === 'tip' ? 1 : s.vrsta === 'potprogram' ? 2 : 3);
    const stavke = simboli.filter((s) => !s.vlasnik && s.vrsta !== 'vrednost').sort((a, b) => vazno(a) - vazno(b)).flatMap((s) => [
      { kod: s.vrsta === 'tip' ? s.pisano : s.potpis, umetni: s.pisano, v: s.vrsta, opis: s.dok || (s.vrsta === 'tip' ? s.potpis : '') },
      ...(s.vrsta !== 'tip' ? [] : simboli.filter((c) => c.vlasnik === s.pisano || (c.vrsta === 'vrednost' && c.potpis.endsWith(`: ${s.pisano}`)))
        .map((c) => ({ kod: c.vrsta === 'vrednost' ? c.pisano : c.potpis, umetni: c.pisano, v: 'clan', opis: c.dok, uz: s.pisano }))),
    ]);
    return { naslov: `Модул ${ime}`, uz: OPIS_MODULA[ime], stavke };
  };
  return [modul('осцилоскоп'), ...g.slice(0, 3), modul('плоча'), modul('систем'), g[3]];
}

export function napraviPodsetnik({ spisak, trazi, moduli, umetni }) {
  const sve = grupe(moduli);
  const red = (s) => {
    const b = document.createElement('button');
    b.className = 'rec'; b.dataset.v = s.v; b.title = 'Убаци у програм';
    const c = document.createElement('code'); c.textContent = s.kod;
    b.append(c);
    if (s.opis) { const o = document.createElement('small'); o.textContent = s.opis; b.append(o); }
    b.onclick = () => umetni(s.umetni);
    return b;
  };
  function prikazi() {
    const upit = trazi.value.trim().toLowerCase(), cir = uCirilicu(upit);
    const odgovara = (s) => [s.kod, s.opis ?? '', s.umetni, s.uz ?? ''].some((x) => { x = x.toLowerCase(); return x.includes(upit) || x.includes(cir); });
    spisak.replaceChildren();
    for (const [i, g] of sve.entries()) {
      const stavke = upit ? g.stavke.filter(odgovara) : g.stavke;
      if (!stavke.length) continue;
      const d = document.createElement('details'), n = document.createElement('summary');
      d.open = Boolean(upit) || i === 0;
      n.textContent = g.naslov;
      const uz = document.createElement('small'); uz.textContent = g.uz; n.append(uz);
      d.append(n);
      // Тачније се налази: прво оно чије име почиње упитом.
      if (upit) stavke.sort((a, b) => b.umetni.toLowerCase().startsWith(cir) - a.umetni.toLowerCase().startsWith(cir));
      const popuni = () => { if (d.open && d.childElementCount === 1) d.append(...stavke.map(red)); };
      d.ontoggle = popuni; popuni();
      spisak.append(d);
    }
    if (!spisak.childElementCount) {
      const p = document.createElement('p'); p.className = 'nema'; p.textContent = `Нема ничега за „${trazi.value.trim()}“.`; spisak.append(p);
    }
    spisak.scrollTop = 0;
  }
  trazi.oninput = prikazi;
  prikazi();
}
