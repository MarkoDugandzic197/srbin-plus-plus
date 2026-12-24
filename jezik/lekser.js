// Лексер: текст програма → низ токена.
// Токен: { vrsta, tekst, vrednost, od, do }   (od/do су места у тексту)
//   vrsta: 'rec' (резервисана), 'ime' (ћирилично), 'cpp' (латинично, C++ име),
//          'broj', 'realan', 'niska', 'znak', 'sirovo' (садржај цпп/асм блока), 'kraj'
import { REZERVISANE, STARE_RECI, UPUTSTVA } from './reci.js';
import { pismo, stranoSlovo } from './slova.js';

const ZNACI = ['..', ':=', '<=', '>=', '<>', '<<', '>>', '+=', '-=', '*=', '/=',
  '+', '-', '*', '/', '=', '<', '>', '(', ')', '[', ']', ',', ';', ':', '.', '^', '@'];
const HEKSA = { а: 10, б: 11, ц: 12, д: 13, е: 14, ф: 15, a: 10, b: 11, c: 12, d: 13, e: 14, f: 15 };

const jeSlovo = (z) => z !== undefined && /[\p{L}_]/u.test(z);
const jeCifra = (z) => z !== undefined && z >= '0' && z <= '9';

export function leksiraj(tekst) {
  const tokeni = [], greske = [], komentari = [];
  let i = 0;
  const greska = (od, kraj, poruka) => greske.push({ od, do: Math.max(kraj, od + 1), poruka, tezina: 'greska' });
  const dodaj = (vrsta, od, vrednost) =>
    tokeni.push({ vrsta, tekst: tekst.slice(od, i), vrednost, od, do: i });

  function sirovBlok(zavrsna) {
    const od = i;
    const nadjeno = tekst.slice(i).search(new RegExp(`(?<![\\p{L}\\p{N}_])${zavrsna}(?![\\p{L}\\p{N}_])`, 'iu'));
    if (nadjeno < 0) {
      i = tekst.length;
      greska(od, od + 1, `Блок није затворен: недостаје „${zavrsna}“.`);
    } else i = od + nadjeno;
    dodaj('sirovo', od, tekst.slice(od, i));
  }

  function broj() {
    const od = i;
    const cifre = (osnova) => {
      let v = 0, n = 0;
      for (; i < tekst.length; i++) {
        const z = tekst[i].toLowerCase();
        if (z === '_') continue;
        const c = jeCifra(z) ? +z : osnova === 16 ? HEKSA[z] : undefined;
        if (c === undefined || c >= osnova) break;
        v = v * osnova + c; n++;
      }
      return n ? v : NaN;
    };
    if (tekst[i] === '$' || tekst[i] === '%') {
      const osnova = tekst[i] === '$' ? 16 : 2;
      i++;
      const v = cifre(osnova);
      if (Number.isNaN(v)) greska(od, i, osnova === 16 ? 'После $ иде хексадекадни број, нпр. $FF.' : 'После % иде бинарни број, нпр. %1010.');
      return dodaj('broj', od, v);
    }
    let realan = false;
    cifre(10);
    if (tekst[i] === '.' && jeCifra(tekst[i + 1])) { realan = true; i++; cifre(10); }
    if (/[eе]/i.test(tekst[i] ?? '') && /^[eе][+-]?\d/i.test(tekst.slice(i, i + 3))) {
      realan = true; i++;
      if (tekst[i] === '+' || tekst[i] === '-') i++;
      cifre(10);
    }
    if (jeSlovo(tekst[i])) {
      while (jeSlovo(tekst[i]) || jeCifra(tekst[i])) i++;
      greska(od, i, `„${tekst.slice(od, i)}“: име не сме да почне цифром.`);
      return dodaj('broj', od, NaN);
    }
    const v = Number(tekst.slice(od, i).replace(/_/g, '').replace(/[еЕ]/g, 'e'));
    dodaj(realan ? 'realan' : 'broj', od, v);
  }

  // Ниска је низ делова 'текст' и #код без размака: 'Крај'#13#10
  function niska() {
    const od = i;
    let v = '';
    while (tekst[i] === "'" || (tekst[i] === '#' && jeCifra(tekst[i + 1]))) {
      if (tekst[i] === '#') {
        i++;
        let k = '';
        while (jeCifra(tekst[i])) k += tekst[i++];
        v += String.fromCharCode(+k);
        continue;
      }
      i++;
      for (;;) {
        if (i >= tekst.length || tekst[i] === '\n') {
          greska(od, i, 'Текст није затворен: недостаје знак \' на крају.');
          return dodaj('niska', od, v);
        }
        if (tekst[i] === "'") {
          if (tekst[i + 1] === "'") { v += "'"; i += 2; continue; }
          i++; break;
        }
        v += tekst[i++];
      }
    }
    dodaj('niska', od, v);
  }

  function rec() {
    const od = i;
    while (jeSlovo(tekst[i]) || jeCifra(tekst[i])) i++;
    const r = tekst.slice(od, i), napisano = r.toLowerCase(), malo = Object.hasOwn(STARE_RECI, napisano) ? STARE_RECI[napisano] : napisano, p = pismo(r);
    if (p === 'mesano') {
      const lat = [...r].filter((z) => pismo(z) === 'latinica').join(', ');
      greska(od, i, `„${r}“ меша ћирилицу и латиницу (латинично: ${lat}). Напиши целу реч ћирилицом.`);
      return dodaj('ime', od, malo);
    }
    if (p === 'latinica') return dodaj('cpp', od, r);
    const strano = stranoSlovo(r);
    if (strano) greska(od, i, `Слово „${strano}“ није из српске азбуке.`);
    if (malo.length > 1 && malo.endsWith('_')) greska(od, i, 'Име не сме да се заврши доњом цртом.');
    if (!Object.hasOwn(REZERVISANE, malo)) return dodaj('ime', od, malo);
    dodaj('rec', od, malo);
    if (malo === 'цпп') sirovBlok('крајцпп');
    if (malo === 'асм') sirovBlok('крајасм');
  }

  function komentar(zatvara, uvod) {
    const od = i, k = tekst.indexOf(zatvara, i + uvod);
    if (k < 0) { greska(od, od + uvod, `Коментар није затворен: недостаје ${zatvara}`); i = tekst.length; } else i = k + zatvara.length;
    const sadrzaj = tekst.slice(od + uvod, k < 0 ? undefined : k);
    if (zatvara === '}' && sadrzaj.startsWith('$')) {
      const m = sadrzaj.match(/^\$\s*([\p{L}]+)/u);
      if (!m || !Object.hasOwn(UPUTSTVA, m[1].toLowerCase())) {
        greska(od, i, `Непознато упутство „${sadrzaj}“. Постоје: ${Object.keys(UPUTSTVA).join(', ')}.`);
      }
    }
    komentari.push({ od, do: i, tekst: sadrzaj });
  }

  while (i < tekst.length) {
    const z = tekst[i], par = tekst.slice(i, i + 2);
    if (/[\s\uFEFF]/.test(z)) i++;
    else if (par === '//') {
      const od = i;
      while (i < tekst.length && tekst[i] !== '\n') i++;
      komentari.push({ od, do: i, tekst: tekst.slice(od + 2, i).replace(/\r$/, ''), red: true });
    } else if (z === '{') komentar('}', 1);
    else if (par === '(*') komentar('*)', 2);
    else if (jeCifra(z) || ((z === '$' || z === '%') && /[0-9a-fа-ф]/i.test(tekst[i + 1] ?? ''))) broj();
    else if (z === "'" || (z === '#' && jeCifra(tekst[i + 1]))) niska();
    else if (jeSlovo(z)) rec();
    else {
      const simbol = ZNACI.find((s) => tekst.startsWith(s, i));
      const od = i;
      if (simbol) { i += simbol.length; dodaj('znak', od, simbol); } else {
        i += tekst.codePointAt(i) > 0xffff ? 2 : 1;
        const saveti = { '"': 'Текст се пише између знакова \' и \'.', '“': 'Текст се пише између знакова \' и \'.', '„': 'Текст се пише између знакова \' и \'.', '!': 'Негација се пише речју „не“, а различито са <>.', '&': 'Логичко и се пише речју „и“.', '|': 'Логичко или се пише речју „или“.' };
        greska(od, i, `Знак „${tekst.slice(od, i)}“ не постоји у језику. ${saveti[z] ?? ''}`.trim());
      }
    }
  }
  tokeni.push({ vrsta: 'kraj', tekst: '', vrednost: null, od: tekst.length, do: tekst.length });
  return { tokeni, greske, komentari };
}
