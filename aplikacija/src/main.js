// Србин++ уређивач: картице, датотеке, проблеми и везивање дугмади.
import MODULI from 'srbin:moduli';
import PRIMERI from 'srbin:primeri';
import { pripremiModule, proveri } from '../../jezik/provera.js';
import { napraviUredjivac } from './uredjivac.js';
import { otkucaj } from '../../jezik/slova.js';
import { napraviPodsetnik } from './podsetnik.js';
import { otvoriDatoteke, sacuvajDatoteku, preuzmi, procitaj } from './datoteke.js';
import { CILJEVI, pripremi, prevedi, skica, projekat } from './prevodilac.js';
import { napraviPrikaz } from './cppPrikaz.js';
import { napraviSlanje } from './slanje.js';
import { napraviZip } from './zip.js';

const $ = (id) => document.getElementById(id);
const moduli = pripremiModule(MODULI); // овде се додају и модули из других картица
const pamti = {
  citaj(k) { try { return JSON.parse(localStorage.getItem(`srbin.${k}`)); } catch { return null; } },
  pisi(k, v) { try { localStorage.setItem(`srbin.${k}`, JSON.stringify(v)); } catch { /* без памћења апликација и даље ради */ } },
};
const mreza = (n) => n.toLocaleString('sr-Cyrl');
const oblik = (n, jedan, dva, pet) => (n % 10 === 1 && n % 100 !== 11 ? jedan : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? dva : pet);

// ---- документи ----
const PRAZAN = "програм Игра;\n\nкористи осцилоскоп;\n\nпроменљива\n  осц: ТОсцилоскоп;\n\nпочетак\n  осц.направи(800, 600);\n  осц.постави_ограничење_слика(60);\n\n  док осц.отворен ради\n  почетак\n    осц.обриши;\n    \n    осц.прикажи;\n  крај;\nкрај.\n";
let dokumenti = [], aktivan = null, sledeci = 1;

const cist = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
/** Нова датотека се зове као програм у њој. */
const imeDok = (d) => d.ime ?? `${tekstDok(d).match(/^\s*(?:програм|модул)\s+([\p{L}\p{N}_]+)/imu)?.[1]?.toLowerCase() ?? 'програм'}.txt`;
const tekstDok = (d) => (d === aktivan ? u.view.state : d.stanje).doc.toString();
const menjan = (d) => tekstDok(d) !== d.sacuvano;

function dodaj({ ime = null, tekst, sacuvano = tekst, putanja, rucka }) {
  tekst = cist(tekst);
  // Раније су датотеке биле .срб; ко није везан за датотеку на диску, постаје .txt.
  if (ime && !putanja && !rucka) ime = ime.replace(/\.(срб|srb)(\.txt)?$/i, '.txt');
  const d = { id: sledeci++, ime, sacuvano: cist(sacuvano), putanja, rucka, stanje: u.novoStanje(tekst) };
  dokumenti.push(d);
  return d;
}
function prikazi(d) {
  if (aktivan) aktivan.stanje = u.view.state;
  aktivan = d;
  pogled('srbin');
  osveziModule();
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

// ---- модули из других картица ----
const IME_MODULA = /^(?:\s|\{[^}]*\}|\(\*[\s\S]*?\*\)|\/\/[^\n]*\n)*модул\s+([\p{L}_][\p{L}\p{N}_]*)/iu;
const modulU = (d) => tekstDok(d).match(IME_MODULA)?.[1].toLowerCase();
/** Свака друга отворена датотека која је модул може да се користи: користи њено_име. */
function osveziModule() {
  const moji = new Map(dokumenti.filter((d) => d !== aktivan).map((d) => [modulU(d), d]).filter(([ime]) => ime && !Object.hasOwn(MODULI, ime)));
  for (const ime of Object.keys(moduli)) if (!Object.hasOwn(MODULI, ime) && !moji.has(ime)) delete moduli[ime];
  for (const [ime, d] of moji) if (moduli[ime]?.tekst !== tekstDok(d)) Object.assign(moduli, pripremiModule({ [ime]: tekstDok(d) }));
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
let poslednja = null, greskePrevoda = null;
const u = napraviUredjivac({
  roditelj: $('uredjivac'), moduli,
  pismoUkljuceno: pamti.citaj('cirilica') ?? true,
  proveri(t) {
    const r = proveri(t, moduli);
    // Преводилац зна и типове, па уме да нађе више од брзе провере. Његове грешке важе док се текст не промени.
    if (greskePrevoda?.tekst === t) {
      const redOd = (m) => t.slice(0, m).split('\n').length;
      const vecIma = new Set(r.dijagnostike.filter((d) => d.tezina === 'greska').map((d) => redOd(d.od)));
      r.dijagnostike.push(...greskePrevoda.lista.filter((g) => g.modul || !vecIma.has(redOd(g.od))));
      r.dijagnostike.sort((a, b) => a.od - b.od);
    }
    return r;
  },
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
      r.textContent = `Ред ${d.modul ? d.red : view.state.doc.lineAt(Math.min(d.od, view.state.doc.length)).number}`; o.textContent = d.zameni ? `${d.poruka} Кликни да се замени свуда.` : d.poruka;
      b.append(r, o); b.onclick = () => (d.zameni ? u.zameni(d.zameni) : idiNaGresku(d));
      return b;
    }));
  },
});
function otvoriProbleme(da) { $('problemi').hidden = !da; $('stanje').ariaExpanded = String(da); }
$('stanje').onclick = () => otvoriProbleme($('problemi').hidden);

function pismo(da) {
  $('pismo').ariaChecked = String(da); u.postaviPismo(da); pamti.pisi('cirilica', da);
  $('azbuka').classList.toggle('iskljuceno', !da);
  $('azbuka-napomena').textContent = da ? 'F2: латиница' : 'Ћирилица је искључена, F2 је враћа';
}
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
  b.onclick = () => { iskakac(null); prikazi(dokumenti.find((d) => d.ime === `${ime}.txt` && !menjan(d)) ?? dodaj({ ime: `${ime}.txt`, tekst })); };
  return b;
}));

// ---- слова која се куцају са два тастера ----
const SLOVA = [['ш', 'sx'], ['ч', 'cx'], ['ћ', 'cy'], ['ж', 'zx'], ['ђ', 'dx'], ['џ', 'dy'], ['љ', 'lj'], ['њ', 'nj'], ['нј', 'njj'], ['лј', 'ljj']];
$('azbuka').append(...SLOVA.map(([slovo, tasteri]) => {
  const b = document.createElement('button'), v = document.createElement('b'), k = document.createElement('kbd');
  v.textContent = slovo; k.textContent = tasteri; b.append(v, k);
  b.title = `Откуцај ${tasteri} или кликни. Велико слово: ${tasteri[0].toUpperCase()}${tasteri.slice(1)} или Shift и клик.`;
  b.onpointerdown = (e) => e.preventDefault(); // курсор остаје у програму
  b.onclick = (e) => u.umetni(e.shiftKey ? slovo[0].toUpperCase() + slovo.slice(1) : slovo);
  return b;
}), Object.assign(document.createElement('span'), { id: 'azbuka-napomena' }));

// ---- превод у C++ ----
const cilj = $('cilj');
cilj.value = Object.hasOwn(CILJEVI, pamti.citaj('cilj') ?? '') ? pamti.citaj('cilj') : 'arduino';
const prikaz = napraviPrikaz($('cpp-kod'));
let prevod = null; // последњи успешан превод: { kljuc, dok, r }
const mojiModuli = () => Object.fromEntries(Object.entries(moduli).map(([ime, m]) => [ime, m.tekst]));
const kljucPrevoda = (c) => JSON.stringify([aktivan.id, c, tekstDok(aktivan), Object.keys(moduli).length > 3 ? mojiModuli() : 0]);

/** Преводи отворени програм. Грешке приказује код програма. @returns резултат или null */
async function prevediOtvoreni(c = cilj.value) {
  osveziModule();
  const kljuc = kljucPrevoda(c), dok = aktivan, tekst = tekstDok(dok);
  if (prevod?.kljuc === kljuc) return prevod.r;
  $('prevedi').disabled = true;
  let r;
  try { r = await prevedi(tekst, c, mojiModuli()); } finally { $('prevedi').disabled = false; }
  if (r.uredu) { prevod = { kljuc, dok, r }; greskePrevoda = null; } else {
    greskePrevoda = { tekst, lista: r.greske.map((g) => {
      const uModulu = g.modul ? `Модул ${g.modul}: ${g.poruka}` : g.poruka;
      const gde = g.modul ? Math.max(0, tekst.toLowerCase().search(new RegExp(`(?<![\\p{L}\\p{N}_])${g.modul}(?![\\p{L}\\p{N}_])`, 'u'))) : 0;
      return { ...g, tezina: 'greska', poruka: uModulu, od: g.modul ? gde : uJs(tekst, g.od), do: g.modul ? gde + g.modul.length : uJs(tekst, g.do), uModulu: g.modul ? g.od : null };
    }) };
  }
  if (dok === aktivan) u.proveriOpet();
  return r.uredu ? r : null;
}
/** Python броји знакове, а JavaScript половине знакова (разликују се код емоџија). */
const uJs = (tekst, n) => (/[\ud800-\udfff]/.test(tekst) ? [...tekst].slice(0, n).join('').length : n);
function idiNaGresku(d) {
  const drugi = d.modul && dokumenti.find((x) => modulU(x) === d.modul);
  if (drugi) { prikazi(drugi); u.idiNa(Math.min(uJs(tekstDok(drugi), d.uModulu), u.view.state.doc.length)); } else { pogled('srbin'); u.idiNa(Math.min(d.od, u.view.state.doc.length)); }
}
function prikaziGreske() {
  pogled('srbin'); otvoriProbleme(true);
  const prva = poslednja?.dijagnostike.find((d) => d.tezina === 'greska');
  if (prva) u.idiNa(Math.min(prva.od, u.view.state.doc.length));
}

function pogled(koji) {
  for (const [id, dugme] of [['srbin', 'na-srbin'], ['cpp', 'na-cpp']]) { $(id).hidden = id !== koji; $(dugme).ariaSelected = String(id === koji); }
  if (koji === 'srbin') u.view.requestMeasure();
}
const uCpp = () => !$('cpp').hidden;
async function prikaziCpp() {
  pogled('cpp');
  const r = await prevediOtvoreni();
  if (!uCpp()) return;
  $('cpp-kod').hidden = $('cpp-traka').hidden = !r; $('cpp-prazno').hidden = Boolean(r);
  if (!r) {
    const n = poslednja.dijagnostike.filter((d) => d.tezina === 'greska').length;
    $('cpp-prazno').firstElementChild.textContent = `Програм није преведен јер има ${n} ${oblik(n, 'грешку', 'грешке', 'грешака')}.`;
    return;
  }
  if ($('cpp-datoteka').dataset.kljuc !== prevod.kljuc) {
    const staro = $('cpp-datoteka').value;
    const grupa = (naslov, l) => { const g = document.createElement('optgroup'); g.label = naslov; g.append(...l.map((d) => new Option(d.ime, d.ime))); return g; };
    $('cpp-datoteka').replaceChildren(grupa('Твој програм', r.datoteke), grupa('Библиотека Србин++', r.potrebne));
    $('cpp-datoteka').dataset.kljuc = prevod.kljuc;
    $('cpp-datoteka').value = r.potrebne.some((d) => d.ime === staro) || r.datoteke.some((d) => d.ime === staro) ? staro : r.glavna ?? r.datoteke[0].ime;
    prikaziDatoteku();
  }
  prikaz.view.focus();
}
const izabranaDatoteka = () => [...prevod.r.datoteke, ...prevod.r.potrebne].find((d) => d.ime === $('cpp-datoteka').value);
/** Отвара датотеку на реду који је настао од реда са курсором у програму. */
function prikaziDatoteku() {
  const d = izabranaDatoteka();
  let red = 1;
  if (d.mapa?.length && !d.modul) {
    const { state } = u.view, izvor = state.doc.lineAt(state.selection.main.head).number;
    const i = izvor > 1 ? d.mapa.findIndex((x) => x >= izvor) : -1;
    if (i >= 0) red = i + 1;
  }
  prikaz.prikazi(d.tekst, red);
}
async function preuzmiKod() {
  const r = await prevediOtvoreni();
  if (!r) { prikaziGreske(); return; }
  try {
    if (await preuzmi(`${r.fascikla}.zip`, napraviZip(projekat(r)), 'пробајте „Копирај код“')) javi(`Преузето: ${r.fascikla}.zip`);
  } catch (g) { javi(`Није преузето: ${g.message}`); }
}
function osveziCilj() { $('na-cpp').textContent = CILJEVI[cilj.value]; pamti.pisi('cilj', cilj.value); }
osveziCilj();
$('na-srbin').onclick = () => { pogled('srbin'); u.view.focus(); };
$('na-cpp').onclick = prikaziCpp;
$('pogledi').onkeydown = (e) => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) { const drugo = $(uCpp() ? 'na-srbin' : 'na-cpp'); drugo.click(); drugo.focus(); } };
$('prevedi').onclick = async () => { if (await prevediOtvoreni()) await prikaziCpp(); else prikaziGreske(); };
cilj.onchange = () => { osveziCilj(); if (uCpp()) prikaziCpp(); };
$('cpp-datoteka').onchange = prikaziDatoteku;
$('cpp-prazno').lastElementChild.onclick = prikaziGreske;
$('preuzmi').onclick = preuzmiKod;

const slanje = napraviSlanje({
  $, pamti, pitaj, skicaOd: skica,
  // На плочу се шаље Arduino превод и кад се гледа код за CubeIDE: програм је исти.
  async uPrevod() { const r = await prevediOtvoreni('arduino'); if (r) greskePrevoda = null; else prikaziGreske(); return r; },
  priGresci({ izvor, modul, poruka }) {
    if (!izvor || modul) return;
    const red = u.view.state.doc.line(Math.min(izvor, u.view.state.doc.lines)), tekst = tekstDok(aktivan);
    if (greskePrevoda?.tekst !== tekst) greskePrevoda = { tekst, lista: [] };
    greskePrevoda.lista.push({ od: red.from + red.text.search(/\S|$/), do: red.to, tezina: 'greska', poruka: `C++: ${poruka}`, modul: null });
    u.proveriOpet(); otvoriProbleme(true);
    if (greskePrevoda.lista.length === 1) idiNaGresku(greskePrevoda.lista[0]);
  },
});

// ---- подсетник ----
napraviPodsetnik({ spisak: $('spisak'), trazi: $('trazi'), moduli, umetni: (t) => { if (uzak.matches) podsetnik(false); pogled('srbin'); u.umetni(t); } });
const uzak = matchMedia('(max-width: 900px)');
function podsetnik(da) { document.querySelector('main').classList.toggle('bez-podsetnika', !da); $('podsetnik-dugme').ariaExpanded = String(da); if (!uzak.matches) pamti.pisi('podsetnik', da); }
$('podsetnik-dugme').onclick = () => podsetnik($('podsetnik-dugme').ariaExpanded !== 'true');
podsetnik(!uzak.matches && (pamti.citaj('podsetnik') ?? true));
uzak.onchange = () => podsetnik(!uzak.matches && (pamti.citaj('podsetnik') ?? true));

// ---- светла и тамна тема ----
// Док корисник не изабере, важи тема система (или странице у којој је апликација).
const koren = document.documentElement, sistemTamno = matchMedia('(prefers-color-scheme: dark)');
const tamno = () => (koren.dataset.tema ?? koren.dataset.theme ?? (sistemTamno.matches ? 'dark' : 'light')) === 'dark';
function osveziTemu() {
  $('tema').title = tamno() ? 'Пређи на светлу тему' : 'Пређи на тамну тему';
  $('tema').ariaLabel = $('tema').title;
}
$('tema').onclick = () => { koren.dataset.tema = tamno() ? 'light' : 'dark'; pamti.pisi('tema', koren.dataset.tema); osveziTemu(); };
sistemTamno.onchange = osveziTemu;
osveziTemu();

// ---- дугмад и пречице ----
$('nova').onclick = () => prikazi(dodaj({ tekst: PRAZAN }));
$('otvori').onclick = otvori;
$('sacuvaj').onclick = () => sacuvaj();
$('kopiraj').onclick = async () => {
  const cpp = uCpp() && !$('cpp-kod').hidden;
  try { await navigator.clipboard.writeText(cpp ? izabranaDatoteka().tekst : tekstDok(aktivan)); javi(cpp ? `Копирано: ${$('cpp-datoteka').value}` : 'Код је копиран'); } catch { javi('Копирање није успело: означите код и притисните Ctrl+C'); }
};
addEventListener('keydown', (e) => {
  // Пречице важе и са ћириличним распоредом, па се гледа положај тастера, не слово.
  if (e.key === 'F2') { e.preventDefault(); $('pismo').click(); }
  else if (e.key === 'Escape' && izvor) { const d = izvor; iskakac(null); d.focus(); }
  else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (e.code === 'KeyS') { e.preventDefault(); sacuvaj(aktivan, e.shiftKey); }
    else if (e.code === 'KeyO' && !e.shiftKey) { e.preventDefault(); otvori(); }
    else if (e.code === 'KeyN' && !e.shiftKey) { e.preventDefault(); $('nova').click(); }
    else if (e.code === 'KeyB' && !e.shiftKey) { e.preventDefault(); $('prevedi').click(); }
    else if (e.code === 'KeyU' && !e.shiftKey) { e.preventDefault(); slanje.posalji(); }
  }
});
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async (e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); otvorene(await procitaj(e.dataTransfer.files)); } }, true);

// ---- покретање ----
const zapamceno = pamti.citaj('dokumenti');
if (zapamceno?.dokumenti?.length) { for (const d of zapamceno.dokumenti) dodaj(d); prikazi(dokumenti[zapamceno.aktivan] ?? dokumenti[0]); }
else { const [ime, p] = Object.entries(PRIMERI)[1]; prikazi(dodaj({ ime: `${ime}.txt`, tekst: p.tekst })); }
pismo(pamti.citaj('cirilica') ?? true);
// Python се учитава кад страница предахне, да прво превођење не чека.
(window.requestIdleCallback ?? setTimeout)(() => pripremi().catch((g) => { console.error(g); }), { timeout: 2000 });
