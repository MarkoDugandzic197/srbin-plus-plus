// Помоћ за уређивач: шта може да стоји на месту курсора и шта реч под курсором значи.
import { REZERVISANE, KONTEKSTUALNE, TIPOVI, UGRADJENO } from './reci.js';

const nazivTipa = (s) => s?.potpis.match(/:\s*(?:испарљив\s+)?([\p{L}\p{N}_]+)\s*(?:;|$|=|чита|пише)/iu)?.[1]?.toLowerCase()
  ?? s?.potpis.match(/\)\s*:\s*([\p{L}\p{N}_]+)/u)?.[1]?.toLowerCase();

/** Сва имена видљива у датотеци: из укључених модула и сопствена. */
export function vidljivi(provera, moduli) {
  const ime = ['систем', ...provera.koristi];
  return [...ime.flatMap((m) => moduli[m].simboli), ...provera.simboli];
}

/** Основна класа, по запису „ТКруг = класа(ТОблик)“. */
const osnovaKlase = (svi, tip) => svi.find((s) => s.vrsta === 'tip' && s.ime === tip)?.potpis.match(/класа\((.+)\)$/)?.[1]?.toLowerCase();

/** Чланови типа, са наслеђеним. */
export function clanovi(svi, tip) {
  const izlaz = new Map();
  for (let t = tip, n = 0; t && n < 20; t = osnovaKlase(svi, t), n++) {
    for (const s of svi) if (s.vlasnik?.toLowerCase() === t && ['metoda', 'polje', 'svojstvo'].includes(s.vrsta) && !izlaz.has(s.ime)) izlaz.set(s.ime, s);
  }
  return [...izlaz.values()];
}

/** Тип израза облика „а.б[1].ц“ који стоји испред тачке, или null. */
export function tipIzraza(svi, izraz) {
  const delovi = izraz.toLowerCase().replace(/\[[^\]]*\]/g, '[]').replace(/\([^()]*\)/g, '').replace(/\^/g, '').split('.');
  let tip = null;
  for (const [i, deo] of delovi.entries()) {
    const ime = deo.replace('[]', '').trim();
    const s = i === 0 ? svi.findLast((x) => x.ime === ime && x.vrsta !== 'tip' && !(x.vrsta === 'metoda')) : clanovi(svi, tip).find((x) => x.ime === ime);
    if (!s) return null;
    tip = s.potpis.match(/од\s+([\p{L}\p{N}_]+)\s*$/iu)?.[1]?.toLowerCase() ?? nazivTipa(s);
    if (!tip) return null;
  }
  return tip;
}

/** Опис речи за облачић: { naslov, opis } или null. */
export function objasni(rec, svi) {
  const r = rec.toLowerCase();
  const j = REZERVISANE[r] ?? TIPOVI[r];
  const s = svi.findLast((x) => x.ime === r && x.dok) ?? svi.findLast((x) => x.ime === r);
  if (s && !j) return { naslov: s.vlasnik && s.vrsta !== 'parametar' ? `${s.potpis}   (${s.vlasnik})` : s.potpis, opis: s.dok };
  if (UGRADJENO[r]) return { naslov: UGRADJENO[r].oblik, opis: UGRADJENO[r].opis };
  const k = j ?? KONTEKSTUALNE[r];
  return k ? { naslov: `${r}  (Паскал: ${k.pas})`, opis: k.opis } : null;
}
