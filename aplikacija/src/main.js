// Србин++ уређивач: картице, датотеке, проблеми и везивање дугмади.
import MODULI from 'srbin:moduli';
import PRIMERI from 'srbin:primeri';
import { pripremiModule, proveri } from '../../jezik/provera.js';
import { napraviUredjivac } from './uredjivac.js';
import { otkucaj } from '../../jezik/slova.js';
import { napraviPodsetnik } from './podsetnik.js';
import { otvoriDatoteke, sacuvajDatoteku, procitaj } from './datoteke.js';

const $ = (id) => document.getElementById(id);
const moduli = pripremiModule(MODULI);
const pamti = {
  citaj(k) { try { return JSON.parse(localStorage.getItem(`srbin.${k}`)); } catch { return null; } },
  pisi(k, v) { try { localStorage.setItem(`srbin.${k}`, JSON.stringify(v)); } catch { /* без памћења апликација и даље ради */ } },
};
const mreza = (n) => n.toLocaleString('sr-Cyrl');
const oblik = (n, jedan, dva, pet) => (n % 10 === 1 && n % 100 !== 11 ? jedan : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? dva : pet);

// ---- документи ----
const PRAZAN = "програм Игра;\n\nкористи осцилоскоп;\n\nпром\n  осц: ТОсцилоскоп;\n\nпочетак\n  осц.направи(800, 600);\n  осц.постави_ограничење_слика(60);\n\n  док осц.отворен ради\n  почетак\n    осц.обриши;\n    \n    осц.прикажи;\n  крај;\nкрај.\n";
let dokumenti = [], aktivan = null, sledeci = 1;

const cist = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
/** Нова датотека се зове као програм у њој. */
const imeDok = (d) => d.ime ?? `${tekstDok(d).match(/^\s*(?:програм|модул)\s+([\p{L}\p{N}_]+)/imu)?.[1]?.toLowerCase() ?? 'програм'}.срб`;
const tekstDok = (d) => (d === aktivan ? u.view.state : d.stanje).doc.toString();
const menjan = (d) => tekstDok(d) !== d.sacuvano;

function dodaj({ ime = null, tekst, sacuvano = tekst, putanja, rucka }) {
  tekst = cist(tekst);
  const d = { id: sledeci++, ime, sacuvano: cist(sacuvano), putanja, rucka, stanje: u.novoStanje(tekst) };
  dokumenti.push(d);
  return d;
}
function prikazi(d) {
  if (aktivan) aktivan.stanje = u.view.state;
  aktivan = d;
  u.postaviStanje(d.stanje);
  kartice(); zapamti();
  u.view.focus();
}
function kartice() {
  $('kartice').replaceChildren(...dokumenti.map((d) => {
    const k = document.createElement('div'); k.className = 'kartica';
    if (d === aktivan) k.dataset.aktivna = '';
    const b = document.createElement('button'); b.textContent = imeDok(d); b.role = 'tab'; b.ariaSelected = String(d === aktivan);
    b.title = d.putanja ?? imeDok(d); b.classList.toggle('menjano', menjan(d)); b.onclick = () => prikazi(d);
    const x = document.createElement('button'); x.textContent = '×'; x.ariaLabel = `Затвори ${imeDok(d)}`; x.onclick = () => zatvori(d);
    k.append(b, x);
    return k;
  }));
  $('kartice').querySelector('[data-aktivna]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
async function zatvori(d) {
  if (menjan(d)) {
    const o = await pitaj(`Сачувати измене у датотеци „${imeDok(d)}“?`, ['Одустани', 'Не чувај', 'Сачувај']);
    if (o === 'Сачувај' ? !(await sacuvaj(d)) : o !== 'Не чувај') return;
  }
  const i = dokumenti.indexOf(d);
  dokumenti.splice(i, 1);
  if (!dokumenti.length) dodaj({ tekst: PRAZAN });
  if (d === aktivan) { aktivan = null; prikazi(dokumenti[Math.min(i, dokumenti.length - 1)]); } else { kartice(); zapamti(); }
}
let odlozeno;
function zapamti(odmah) {
  clearTimeout(odlozeno);
  const upisi = () => pamti.pisi('dokumenti', { aktivan: dokumenti.indexOf(aktivan), dokumenti: dokumenti.map((d) => ({ ime: d.ime, tekst: tekstDok(d), sacuvano: d.sacuvano, putanja: d.putanja })) });
  if (odmah) upisi(); else odlozeno = setTimeout(upisi, 400);
}
addEventListener('pagehide', () => zapamti(true));

async function sacuvaj(d = aktivan, kao = false) {
  const tekst = tekstDok(d);
  try {
    const r = await sacuvajDatoteku({ ime: imeDok(d), tekst, putanja: d.putanja, rucka: d.rucka }, kao);
    if (!r) return false;
    Object.assign(d, r, { sacuvano: tekst });
    kartice(); zapamti();
    javi(`Сачувано: ${d.ime}`);
    return true;
  } catch (g) {
    javi(`Није сачувано: ${g.message}`);
    return false;
  }
}
function otvorene(lista) {
  let d;
  for (const f of lista) {
    d = f.putanja && dokumenti.find((x) => x.putanja === f.putanja);
    if (!d) d = dodaj(f);
  }
  if (d) prikazi(d);
}
async function otvori() {
  try { otvorene(await otvoriDatoteke($('biraj'))); } catch (g) { javi(`Датотека није отворена: ${g.message}`); }
}

// ---- поруке и питања ----
let gasi;
function javi(tekst) {
  $('obavestenje').textContent = tekst; $('obavestenje').classList.add('vidi');
  clearTimeout(gasi); gasi = setTimeout(() => $('obavestenje').classList.remove('vidi'), 3500);
}
function pitaj(tekst, odgovori) {
  const d = $('pitanje');
  d.firstElementChild.textContent = tekst;
  return new Promise((gotovo) => {
    d.lastElementChild.replaceChildren(...odgovori.map((o, i) => {
      const b = document.createElement('button'); b.textContent = o; b.autofocus = i === odgovori.length - 1;
      b.onclick = () => d.close(o);
      return b;
    }));
    d.returnValue = '';
    d.onclose = () => gotovo(d.returnValue);
    d.showModal();
  });
}

// ---- уређивач ----
let poslednja = null;
const u = napraviUredjivac({
  roditelj: $('uredjivac'), moduli,
  pismoUkljuceno: pamti.citaj('cirilica') ?? true,
  proveri: (t) => proveri(t, moduli),
  priIzmeni() {
    const k = $('kartice').querySelector('[data-aktivna] button');
    if (k) { k.textContent = imeDok(aktivan); k.classList.toggle('menjano', menjan(aktivan)); }
    zapamti();
  },
  priPomeranju(s) {
    const m = s.selection.main, red = s.doc.lineAt(m.head);
    $('mesto').textContent = `Ред ${mreza(red.number)}, место ${m.head - red.from + 1}${m.empty ? '' : ` (означено ${mreza(m.to - m.from)})`}`;
  },
  priProveri(p, view) {
    poslednja = p;
    const g = p.dijagnostike.filter((d) => d.tezina === 'greska').length, up = p.dijagnostike.length - g;
    const deo = [];
    if (g) deo.push(`${g} ${oblik(g, 'грешка', 'грешке', 'грешака')}`);
    if (up) deo.push(`${up} ${oblik(up, 'упозорење', 'упозорења', 'упозорења')}`);
    $('stanje').textContent = deo.join(', ') || 'Нема грешака у писању';
    $('stanje').dataset.t = g ? 'greska' : up ? 'upozorenje' : 'dobro';
    $('stanje').disabled = !deo.length;
    if (!deo.length) otvoriProbleme(false);
    $('problemi').replaceChildren(...p.dijagnostike.slice(0, 200).map((d) => {
      const b = document.createElement('button'); b.dataset.t = d.tezina;
      const r = document.createElement('b'), o = document.createElement('span');
      r.textContent = `Ред ${view.state.doc.lineAt(Math.min(d.od, view.state.doc.length)).number}`; o.textContent = d.poruka;
      b.append(r, o); b.onclick = () => u.idiNa(Math.min(d.od, u.view.state.doc.length));
      return b;
    }));
  },
});
function otvoriProbleme(da) { $('problemi').hidden = !da; $('stanje').ariaExpanded = String(da); }
$('stanje').onclick = () => otvoriProbleme($('problemi').hidden);

function pismo(da) { $('pismo').ariaChecked = String(da); u.postaviPismo(da); pamti.pisi('cirilica', da); }
$('pismo').onclick = () => { pismo($('pismo').ariaChecked !== 'true'); u.view.focus(); };

// Исто куцање важи и у пољима за тражење и замену.
$('uredjivac').addEventListener('beforeinput', (e) => {
  const p = e.target;
  if (!p.matches('.cm-textfield') || e.inputType !== 'insertText' || $('pismo').ariaChecked !== 'true' || e.data?.length !== 1) return;
  const o = otkucaj(p.value.slice(0, p.selectionStart).slice(-1), e.data);
  if (!o) return;
  e.preventDefault();
  p.setRangeText(o.umetni, p.selectionStart - o.brisi, p.selectionEnd, 'end');
  p.dispatchEvent(new Event('change', { bubbles: true }));
});

// ---- искакачи ----
let izvor = null;
function iskakac(dugme, sadrzaj) {
  const p = $('iskakac');
  if (izvor) izvor.ariaExpanded = 'false';
  if (izvor === dugme || !dugme) { p.hidden = true; izvor = null; return; }
  izvor = dugme; dugme.ariaExpanded = 'true';
  p.replaceChildren(...sadrzaj); p.hidden = false;
  const r = dugme.getBoundingClientRect();
  p.style.top = `${r.bottom + 4}px`;
  p.style.left = `${Math.max(12, Math.min(r.left, innerWidth - p.offsetWidth - 12))}px`;
  p.querySelector('button')?.focus();
}
addEventListener('pointerdown', (e) => { if (izvor && !$('iskakac').contains(e.target) && !izvor.contains(e.target)) iskakac(null); });
$('primeri').onclick = () => iskakac($('primeri'), Object.entries(PRIMERI).map(([ime, { opis, tekst }]) => {
  const b = document.createElement('button'), s = document.createElement('small');
  b.textContent = ime; s.textContent = opis; b.append(s);
  b.onclick = () => { iskakac(null); prikazi(dokumenti.find((d) => d.ime === `${ime}.срб` && !menjan(d)) ?? dodaj({ ime: `${ime}.срб`, tekst })); };
  return b;
}));
$('slova').onclick = () => {
  const d = document.createElement('div'); d.className = 'slova';
  const uvod = document.createElement('p'); uvod.textContent = 'Латинична тастатура куца ћирилицу. Слова којих нема на енглеској тастатури:';
  const t = document.createElement('div');
  t.append(...[['ш', 'sx'], ['ч', 'cx'], ['ћ', 'cy'], ['ж', 'zx'], ['ђ', 'dx'], ['џ', 'dy'], ['љ', 'lj'], ['њ', 'nj']].map(([c, l]) => {
    const s = document.createElement('span'), b = document.createElement('b'); b.textContent = c; s.append(b, l); return s;
  }));
  const kraj = document.createElement('p');
  kraj.textContent = 'Српска латинична тастатура ради и директно: š, č, ć, ž, đ. За нј и лј откуцајте njj и ljj. У C++ блоку (цпп … крајцпп) слова остају латинична, а имена из C++ и HAL-а куцајте кад искључите ћирилицу тастером F2.';
  d.append(uvod, t, kraj);
  iskakac($('slova'), [d]);
};

// ---- подсетник ----
napraviPodsetnik({ spisak: $('spisak'), trazi: $('trazi'), moduli, umetni: (t) => { if (uzak.matches) podsetnik(false); u.umetni(t); } });
const uzak = matchMedia('(max-width: 900px)');
function podsetnik(da) { document.querySelector('main').classList.toggle('bez-podsetnika', !da); $('podsetnik-dugme').ariaExpanded = String(da); if (!uzak.matches) pamti.pisi('podsetnik', da); }
$('podsetnik-dugme').onclick = () => podsetnik($('podsetnik-dugme').ariaExpanded !== 'true');
podsetnik(!uzak.matches && (pamti.citaj('podsetnik') ?? true));
uzak.onchange = () => podsetnik(!uzak.matches && (pamti.citaj('podsetnik') ?? true));

// ---- дугмад и пречице ----
$('nova').onclick = () => prikazi(dodaj({ tekst: PRAZAN }));
$('otvori').onclick = otvori;
$('sacuvaj').onclick = () => sacuvaj();
$('kopiraj').onclick = async () => {
  try { await navigator.clipboard.writeText(tekstDok(aktivan)); javi('Код је копиран'); } catch { javi('Копирање није успело: означите код и притисните Ctrl+C'); }
};
addEventListener('keydown', (e) => {
  // Пречице важе и са ћириличним распоредом, па се гледа положај тастера, не слово.
  if (e.key === 'F2') { e.preventDefault(); $('pismo').click(); }
  else if (e.key === 'Escape' && izvor) { const d = izvor; iskakac(null); d.focus(); }
  else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (e.code === 'KeyS') { e.preventDefault(); sacuvaj(aktivan, e.shiftKey); }
    else if (e.code === 'KeyO' && !e.shiftKey) { e.preventDefault(); otvori(); }
    else if (e.code === 'KeyN' && !e.shiftKey) { e.preventDefault(); $('nova').click(); }
  }
});
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async (e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); otvorene(await procitaj(e.dataTransfer.files)); } }, true);

// ---- покретање ----
$('znak-trag').setAttribute('d', 'M' + Array.from({ length: 121 }, (_, i) => { const t = (i / 60) * Math.PI; return `${(16 + 11 * Math.sin(3 * t + 0.5)).toFixed(1)} ${(13 + 8 * Math.sin(2 * t)).toFixed(1)}`; }).join('L'));
const zapamceno = pamti.citaj('dokumenti');
if (zapamceno?.dokumenti?.length) { for (const d of zapamceno.dokumenti) dodaj(d); prikazi(dokumenti[zapamceno.aktivan] ?? dokumenti[0]); }
else { const [ime, p] = Object.entries(PRIMERI)[1]; prikazi(dodaj({ ime: `${ime}.срб`, tekst: p.tekst })); }
