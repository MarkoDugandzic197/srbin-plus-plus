// Србин++ Емулатор: повезује код, преводилац, плочу, осцилоскоп и контролер.
import PRIMERI from 'srbin:primeri-emulatora';
import { preuzmi } from '../../aplikacija/src/datoteke.js';
import { napraviZip } from '../../aplikacija/src/zip.js';
import { napraviKod, JEZICI, GLAVNA } from './kod.js';
import { napraviOsciloskop, OBLICI, RUB } from './osciloskop.js';
import { napraviAparat } from './aparat.js';
import { napraviKontroler, napraviPlocicu } from './kontroler.js';
import { vezeIzKoda, dopuniVeze, naNozicama, imeNozice, mozeDaMeri, OSE, DUGMAD } from './veze.js';
import { PRIKLJUCCI } from './ploca.js';
import { naSrpskom } from './porukeCpp.js';

/* global GOTOVO */ // { отисак програма: датотека }, већ преведени примери; уписује izgradi.js
const $ = (id) => document.getElementById(id);
const pamti = {
  citaj(k) { try { return JSON.parse(localStorage.getItem(`srbin-emulator.${k}`)); } catch { return null; } },
  pisi(k, v) { try { localStorage.setItem(`srbin-emulator.${k}`, JSON.stringify(v)); } catch { /* без памћења све и даље ради */ } },
};
const el = (vrsta, tekst, klasa) => { const e = document.createElement(vrsta); if (tekst !== undefined) e.textContent = tekst; if (klasa) e.className = klasa; return e; };

// ---- обавештења и питања ----
let gasi;
function javi(tekst, dugme, radnja) {
  const o = $('obavestenje'), b = o.lastElementChild;
  o.firstElementChild.textContent = tekst; b.hidden = !dugme; b.textContent = dugme ?? ''; b.onclick = () => { o.classList.remove('vidi'); radnja?.(); };
  o.classList.add('vidi'); clearTimeout(gasi); gasi = setTimeout(() => o.classList.remove('vidi'), dugme ? 15000 : 4000);
}
function pitaj(tekst, odgovori, unos) {
  const d = $('pitanje'), f = d.firstElementChild, i = f.querySelector('input');
  f.querySelector('p').textContent = tekst; i.hidden = unos === undefined; i.value = unos ?? ''; i.ariaLabel = tekst;
  return new Promise((gotovo) => {
    f.lastElementChild.replaceChildren(...odgovori.map((o, n) => { const b = el('button', o); b.type = n === odgovori.length - 1 ? 'submit' : 'button'; b.value = o; if (n === odgovori.length - 1) b.className = 'glavno'; else b.onclick = () => d.close(o); return b; }));
    d.returnValue = ''; d.onclose = () => gotovo(d.returnValue && d.returnValue !== odgovori[0] ? (unos === undefined ? d.returnValue : i.value) : null);
    d.showModal(); if (unos !== undefined) i.select();
  });
}

// ---- осцилоскоп ----
const osc = napraviOsciloskop($('mlaz'), $('mreza'));
let zvucnik = null;
const aparat = napraviAparat({ signal: $('p-signal'), zrak: $('p-zrak'), ekran: $('p-ekran') }, pamti.citaj('aparat'), (p, sta) => {
  if (sta === 'slikaj') { slikaj(); return; }
  if (sta === 'licence') { const d = $('licence'), t = d.querySelector('pre'); d.showModal(); if (!t.dataset.ima) fetch('LICENCE.txt').then((o) => (o.ok ? o.text() : Promise.reject(new Error(o.status)))).then((x) => { t.textContent = x; t.dataset.ima = ''; }).catch(() => { t.textContent = 'Текст није учитан. Стоји и на github.com/MarkoDugandzic197/srbin-plus-plus, у датотеци emulator/LICENCE.txt.'; }); return; }
  osc.podesi(p.slika, p.signal); pamti.pisi('aparat', p);
  if (/prikaz|oblik|sve/.test(sta)) rasporedi();
});
osc.podesi(aparat.p.slika, aparat.p.signal);
for (const s of ['signal', 'zrak', 'ekran']) $(`s-${s}`).onclick = () => { for (const x of ['signal', 'zrak', 'ekran']) { $(`p-${x}`).hidden = x !== s; $(`s-${x}`).ariaSelected = String(x === s); } };
$('namesti').onclick = () => { if (!aparat.namesti(osc.zrak.opseg(), OBLICI[aparat.p.slika.oblik])) javi('Нема шта да се намести: плоча још ништа не црта.'); };

/** Колики је екран: колико стане, или колико је корисник изабрао. */
function rasporedi() {
  const [nx, ny] = OBLICI[aparat.p.slika.oblik], odnos = (nx + 2 * RUB) / (ny + 2 * RUB), sto = $('sto'), cev = $('cev'), stil = getComputedStyle(cev);
  if (!sto.clientWidth) return;
  const okvirS = parseFloat(stil.paddingLeft) + parseFloat(stil.paddingRight), pored = getComputedStyle($('aparat')).display !== 'contents';  // команде су поред екрана, а иначе испод контролера
  const rub = 24, siroko = sto.clientWidth - parseFloat(getComputedStyle(sto).paddingLeft) * 2 - 2 - (pored ? $('prednja').offsetWidth : 0) - okvirS - rub;
  let s = aparat.p.prikaz.sirina;
  if (aparat.p.prikaz.popuni) {
    const ostalo = $('rucno').offsetHeight + $('ispod-ekrana').offsetHeight + parseFloat(stil.paddingTop) + rub + 16;
    const visoko = sto.clientHeight - ostalo;
    s = Math.max(Math.min(siroko, 240), Math.min(siroko, Math.max(visoko, pored ? Math.max(300, $('prednja').offsetHeight - $('ispod-ekrana').offsetHeight - parseFloat(stil.paddingTop) - rub) : 260) * odnos));
  }
  s = Math.floor(s);
  $('ekran').style.width = `${s}px`; $('ekran').style.height = `${Math.round(s / odnos)}px`;
  $('aparat').classList.toggle('siri', s > siroko + 1);
  osc.velicina(s, Math.round(s / odnos));
}
const posmatrac = new ResizeObserver(() => rasporedi());
posmatrac.observe($('sto')); posmatrac.observe($('rucno'));

async function slikaj() {
  const c = document.createElement('canvas'); c.width = $('mlaz').width; c.height = $('mlaz').height;
  const x = c.getContext('2d'); x.drawImage($('mlaz'), 0, 0); x.drawImage($('mreza'), 0, 0);
  const b = await new Promise((g) => c.toBlob(g, 'image/png'));
  try { if (await preuzmi('osciloskop.png', new Uint8Array(await b.arrayBuffer()))) javi('Слика екрана је сачувана.'); } catch (g) { javi(`Није сачувано: ${g.message}`); }
}

// ---- контролер и ножице ----
let veze = [], obrniY = pamti.citaj('obrniY') ?? false, rucneVeze = null, poslato = '';
const kontroler = napraviKontroler($('kontroler'), () => posaljiUlaze());
const plocica = napraviPlocicu($('plocica'), {
  plavo: (da) => ploca.postMessage({ tip: 'ulazi', nozice: [['PC13', da ? 1 : 2]] }),
  reset: () => { if (radi) { ploca.postMessage({ tip: 'reset' }); osc.zrak.ugasi(); stanje('radi'); } },
});
function posaljiUlaze(sve = false) {
  const { nozice, analogno } = naNozicama(veze, kontroler.stanje, obrniY), s = JSON.stringify([nozice, analogno]);
  if (s === poslato && !sve) return;
  poslato = s; ploca.postMessage({ tip: 'ulazi', nozice, analogno });
}
function postaviVeze(nove) {
  if (nove === veze) return;
  veze = nove; posaljiUlaze(true); nacrtajVeze();
  kontroler.koristi(veze.length ? new Set(veze.flatMap((v) => v.izvori)) : null);
}
/** Читав списак се чува уз програм само ако га је корисник мењао. */
function izmeniVezu(v, izmena) { Object.assign(v, izmena, { rucno: true, samo: false }); rucneVeze = veze; postaviVeze([...veze]); }
function nacrtajVeze() {
  const p = $('veze'), redovi = veze.map((v) => {
    const r = el('div', undefined, 'veza'), n = el('select'), i = el('select');
    n.ariaLabel = 'Ножица'; i.ariaLabel = `Шта је везано за ${imeNozice(v.nozica)}`;
    const moguce = Object.values(PRIKLJUCCI).filter((x) => v.vrsta !== 'osa' || mozeDaMeri(x));
    n.append(...(moguce.includes(v.nozica) ? moguce : [v.nozica, ...moguce]).map((x) => new Option(imeNozice(x), x))); n.value = v.nozica; n.onchange = () => izmeniVezu(v, { nozica: n.value });
    i.append(new Option('ништа', ''), ...Object.entries(v.vrsta === 'osa' ? OSE : DUGMAD).map(([k, t]) => new Option(t, k)));
    if (v.izvori.length > 1) i.append(new Option(v.izvori.map((x) => (v.vrsta === 'osa' ? OSE : DUGMAD)[x]).join(' или '), v.izvori.join()));
    i.value = v.izvori.join(); i.onchange = () => izmeniVezu(v, { izvori: i.value ? i.value.split(',') : [] });
    const x = el('button', '×'); x.ariaLabel = `Одвежи ${imeNozice(v.nozica)}`; x.onclick = () => { rucneVeze = veze.filter((o) => o !== v); postaviVeze(rucneVeze); };
    r.append(n, el('span', v.vrsta === 'osa' ? 'напон' : v.pritisnuto ? 'на 3,3 V' : 'на масу', 'kako'), i, x); return r;
  });
  const dodaj = el('div', undefined, 'red'), d1 = el('button', 'Додај дугме'), d2 = el('button', 'Додај осу џојстика'), d3 = el('button', 'Препознај поново');
  const slobodna = (l) => l.find((n) => !veze.some((v) => v.nozica === n));
  d1.onclick = () => { rucneVeze = [...veze, { nozica: slobodna(Object.values(PRIKLJUCCI).slice(2)), vrsta: 'dugme', pritisnuto: 0, izvori: ['A'], rucno: true }]; postaviVeze(rucneVeze); };
  d2.onclick = () => { rucneVeze = [...veze, { nozica: slobodna(Object.values(PRIKLJUCCI).filter(mozeDaMeri).reverse()), vrsta: 'osa', izvori: ['L.x'], rucno: true }]; postaviVeze(rucneVeze); };
  d3.onclick = () => { rucneVeze = null; veze = []; postaviVeze(vezeIzKoda(poslednjiIzvor)); };
  dodaj.append(d1, d2, d3);
  const o = el('label', undefined, 'prekidac'), k = el('input'); k.type = 'checkbox'; k.id = 'obrni-y'; k.checked = obrniY; k.onchange = () => { obrniY = k.checked; pamti.pisi('obrniY', obrniY); posaljiUlaze(true); }; o.append(k, 'Џојстик нагоре даје већи напон');
  p.replaceChildren(el('p', veze.length ? 'Ножице су препознате из програма. Овде можеш да их промениш.' : 'Програм још није тражио ниједну ножицу. Кад га покренеш, појавиће се овде.', 'opis'), ...redovi, dodaj, o);
}
$('veze-dugme').onclick = () => { const da = $('veze').hidden; $('veze').hidden = !da; $('veze-dugme').ariaExpanded = String(da); if (da) $('veze').scrollIntoView({ block: 'nearest' }); };

// Тастатура припада контролеру кад је изабран десни део странице, а не кад се куца код.
const cuvaTastaturu = (e) => e?.matches?.('input, textarea, select, [contenteditable], [role=slider], [role=separator]') || e?.closest?.('#kod, dialog, #veze');
const zaIgru = () => radi && !cuvaTastaturu(document.activeElement);
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!zaIgru()) return;
  if (e.code === 'Enter' && [document.body, $('ekran')].includes(document.activeElement)) { e.preventDefault(); if (!e.repeat) plocica.plavo(true); } else if (kontroler.taster(e.code, true)) e.preventDefault();
});
addEventListener('keyup', (e) => { if (e.code === 'Enter') plocica.plavo(false); if (kontroler.taster(e.code, false) && zaIgru()) e.preventDefault(); });
addEventListener('blur', () => kontroler.pusti());
// Клик на дугме не сме да однесе тастатуру: Space би га онда притискао усред игре.
$('sto').addEventListener('click', (e) => { if (e.detail && radi && !cuvaTastaturu(document.activeElement)) $('ekran').focus({ preventScroll: true }); });
for (const t of ['focusin', 'focusout']) addEventListener(t, () => setTimeout(prikaziFokus));
function prikaziFokus() {
  const da = zaIgru(); if (!da) kontroler.pusti();
  $('rucno').classList.toggle('slusa', da);
  $('fokus').textContent = da ? 'Тастатура управља контролером' : radi ? 'Кликни на екран да тастатура управља контролером' : 'Леви џојстик: WASD, десни: стрелице, дугме: Space, плаво дугме: Enter';
}

// ---- звук ----
let bezZvuka = pamti.citaj('bezZvuka') ?? false, ton = null;
function pripremiZvuk() {
  if (zvucnik) { zvucnik.kontekst.resume?.(); return; }
  try {
    const k = new (window.AudioContext ?? window.webkitAudioContext)(), g = k.createGain(), o = k.createOscillator(), f = k.createBiquadFilter();
    o.type = 'square'; f.type = 'lowpass'; f.frequency.value = 5200; g.gain.value = 0; o.connect(f).connect(g).connect(k.destination); o.start(); zvucnik = { kontekst: k, g, o };
  } catch { /* без звука */ }
}
function sviraj(z) {
  const hz = z && !bezZvuka && radi && !pauza ? Math.round(z.hz) : 0;
  if (hz === ton || !zvucnik) return;
  ton = hz; const t = zvucnik.kontekst.currentTime;
  if (hz) zvucnik.o.frequency.setTargetAtTime(hz, t, 0.002);
  zvucnik.g.gain.setTargetAtTime(hz ? 0.05 : 0, t, 0.004);
}
function osveziZvuk() { $('zvuk').ariaPressed = String(!bezZvuka); $('zvuk').title = $('zvuk').ariaLabel = bezZvuka ? 'Укључи звук' : 'Искључи звук'; }
$('zvuk').onclick = () => { bezZvuka = !bezZvuka; pamti.pisi('bezZvuka', bezZvuka); pripremiZvuk(); ton = null; osveziZvuk(); };
osveziZvuk();

// ---- излаз ----
function izlaz(koji) { for (const [d, p] of [['i-poruke', 'poruke'], ['i-serijski', 'serijski']]) { const da = p === koji; $(p).hidden = !da; $(d).ariaSelected = String(da); } if (koji === 'serijski') { $('i-serijski').classList.remove('novo'); $('serijski-tekst').scrollTop = 1e9; } }
$('i-poruke').onclick = () => izlaz('poruke'); $('i-serijski').onclick = () => izlaz('serijski');
/** @param gde { list, ime, red, kolona } место у коду, ако се зна */
function poruka(vrsta, tekst, gde, title) {
  const r = el(gde ? 'button' : 'div', undefined, 'poruka'); r.dataset.v = vrsta; if (title && title !== tekst) r.title = title;
  if (gde) { r.append(el('b', `${gde.list === 'srbin' ? 'Ред' : `${gde.ime}:`} ${gde.red}`)); r.onclick = () => { pogled('kod'); kod.idiNa(gde.list, gde.ime, gde.red, gde.kolona); }; }
  r.append(el('span', tekst)); $('poruke').append(r); $('poruke').scrollTop = 1e9; return r;
}
$('obrisi-izlaz').onclick = () => { if ($('poruke').hidden) $('serijski-tekst').textContent = ''; else $('poruke').replaceChildren(); };
let serijskiRed = '';
function serijski(t) {
  const p = $('serijski-tekst'), dole = p.scrollTop + p.clientHeight > p.scrollHeight - 30;
  serijskiRed = (serijskiRed + t.replace(/\r/g, '')).slice(-120000); p.textContent = serijskiRed; if (dole) p.scrollTop = 1e9;
  if ($('serijski').hidden) $('i-serijski').classList.add('novo');
}
$('serijski-red').onsubmit = (e) => { e.preventDefault(); ploca.postMessage({ tip: 'posalji', tekst: `${$('serijski-unos').value}\n` }); $('serijski-unos').value = ''; };

// ---- плоча ----
let radi = false, serija = 0, pauza = false, ceka = false, stigloNesto = false, dug = 0, odstupanje = 1, poslednjiIzvor = '', podaci = { mhz: 0, dac: 0 }, brojDac = [0, 0];
const ploca = new Worker('ploca-radnik.js');
ploca.onerror = (e) => { stanje('greska', 'Емулатор није учитан'); poruka('greska', `Нит плоче није кренула: ${e.message ?? 'непознат разлог'}`); };
ploca.onmessage = ({ data: d }) => {
  if (d.tip === 'uradjeno') {
    ceka = false; stigloNesto = true;
    if (!radi || d.serija !== serija) return; // одговор претходног програма
    osc.zrak.dodaj(d.t, d.v, d.vreme, osc.signal());
    if (d.trazeno > 0) odstupanje += (d.uradjeno / d.trazeno - odstupanje) * 0.05;
    brojDac[0] += d.t.length; brojDac[1] += d.uradjeno;
    if (d.mhz !== undefined) { podaci.mhz = d.mhz; if (brojDac[1] > 2e5) { podaci.dac = brojDac[0] / brojDac[1] * 1e6; brojDac = [0, 0]; } if (!pauza && radi && !d.stoji) osveziStanje(); }
    plocica.led(d.led); sviraj(d.zvuk);
    if (d.serijski) serijski(d.serijski);
    if (d.mereno) postaviVeze(dopuniVeze(veze, d.mereno, d.ulazi));
    for (const u of d.upozorenja ?? []) poruka('upozorenje', u);
    if (d.stoji) {
      const k = d.stoji; radi = false; sviraj(null); dugmad();
      if (k.vrsta === 'kvar') { stanje('greska', 'Програм је пао'); poruka('greska', `Процесор је стао: ${k.sta}${k.funkcija ? `, у функцији ${k.funkcija}` : ''}. На правој плочи би се програм ту заледио.`); izlaz('poruke'); } else { stanje('greska', 'Прекидна тачка'); poruka('upozorenje', `Програм је стао на прекидној тачки (BKPT) у ${k.gde}.`); }
      prikaziFokus();
    }
  } else if (d.tip === 'greska') { if (!d.na) stanje('greska', 'Емулатор није учитан'); poruka('greska', `Емулатор: ${d.poruka}`); }
};
function stanje(v, t) { $('lampica').dataset.v = v; if (t) $('stanje').textContent = t; }
function osveziStanje() {
  const b = aparat.p.prikaz.brzina, sporo = odstupanje < 0.93;
  stanje(sporo ? 'sporo' : 'radi', sporo ? `Рачунар не стиже: ${Math.round(odstupanje * b * 100)} % брзине` : [`${podaci.mhz} MHz`, podaci.dac > 100 ? `DAC ${podaci.dac >= 1e6 ? `${(podaci.dac / 1e6).toFixed(1).replace('.', ',')} M` : `${Math.round(podaci.dac / 1000)} k`} тачака/s` : 'DAC мирује', b < 1 ? `успорено ${Math.round(1 / b)} пута` : ''].filter(Boolean).join(' · '));
}
function dugmad() { $('pauza').disabled = $('stani').disabled = !radi; $('pauza').lastElementChild.textContent = pauza ? 'Настави' : 'Пауза'; $('pauza').ariaPressed = String(pauza); }
function stani(tekst = 'Плоча је искључена') { radi = pauza = false; ploca.postMessage({ tip: 'ugasi' }); osc.zrak.ugasi(); plocica.led(0); sviraj(null); stanje('', tekst); dugmad(); prikaziFokus(); }
$('stani').onclick = () => stani();
$('pauza').onclick = () => { pauza = !pauza; if (pauza) { sviraj(null); stanje('pauza', 'Пауза: плоча и слика стоје'); } dugmad(); };

function pustiElf(elf, izvor) {
  poslednjiIzvor = izvor; osc.zrak.ugasi(); serijskiRed = ''; $('serijski-tekst').textContent = '';
  if (!rucneVeze) { veze = []; postaviVeze(vezeIzKoda(izvor)); nacrtajVeze(); kontroler.koristi(veze.length ? new Set(veze.flatMap((v) => v.izvori)) : null); }
  ploca.postMessage({ tip: 'ucitaj', elf, serija: ++serija });
  radi = true; pauza = false; odstupanje = 1; dug = 0; brojDac = [0, 0]; podaci = { mhz: 0, dac: 0 };
  posaljiUlaze(true); stanje('radi', 'Ради'); dugmad(); prikaziFokus();
}

let preSlike = performance.now(), nenacrtano = 0;
function slika(sada) {
  requestAnimationFrame(slika);
  const dt = Math.min(100, sada - preSlike), b = aparat.p.prikaz.brzina; preSlike = sada;
  if (dt <= 0) return;
  kontroler.osvezi(dt);
  if (pauza) return;
  nenacrtano += dt;
  if (radi) {
    dug = Math.min(dug + dt, 60);
    // Док нит плоче рачуна, екран чека, да се слика не би гасила између два одговора.
    if (stigloNesto || nenacrtano > 90) { osc.nacrtaj(nenacrtano, b * (odstupanje < 0.93 ? Math.max(0.02, odstupanje) : 1)); nenacrtano = 0; stigloNesto = false; }
    if (!ceka) { ceka = true; ploca.postMessage({ tip: 'radi', us: dug * 1000 * b }); dug = 0; }
  } else { osc.zrak.stoji(nenacrtano * 1000, osc.signal()); osc.nacrtaj(nenacrtano); nenacrtano = 0; }
}

// ---- превођење ----
let clang = null, brojPosla = 0, gotoviElf = { kljuc: '', elf: null }, uToku = false;
const cekaju = new Map();
function clangNit() {
  if (clang) return clang;
  clang = new Worker('clang-radnik.js');
  clang.onmessage = ({ data: d }) => {
    if (d.tip === 'napredak') { if (uToku) napredak(`Преузимам C++ преводилац: ${(d.stiglo / 1e6).toFixed(0)} од ${(d.ukupno / 1e6).toFixed(0)} MB`, d.stiglo / d.ukupno); } else if (d.tip === 'korak') napredak(d.sta);
    else if (d.tip === 'spreman') napredak('Преводим'); else if (cekaju.has(d.id)) { cekaju.get(d.id)(d); cekaju.delete(d.id); }
  };
  clang.onerror = (e) => { for (const f of cekaju.values()) f({ tip: 'greska', poruka: e.message ?? 'нит преводиоца није кренула' }); cekaju.clear(); clang = null; };
  return clang;
}
function napredak(t, deo) { const b = $('pokreni'); b.lastElementChild.textContent = deo === undefined ? 'Преводим' : `${Math.round(deo * 100)} %`; b.style.setProperty('--deo', deo ?? 0); if (!radi) stanje('pauza', t); }
const napravi = (cilj, datoteke) => new Promise((g) => { const id = ++brojPosla; cekaju.set(id, g); clangNit().postMessage({ tip: 'napravi', id, cilj, datoteke }); });
async function otisak(t) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(h)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join(''); }

/** Програм из картице у .elf: из памћења, из већ преведених примера, или преко Clang-а. */
async function uElf(cilj, datoteke, samoGotov) {
  const kljuc = JSON.stringify([cilj, datoteke]);
  if (gotoviElf.kljuc === kljuc) return { uredu: true, elf: gotoviElf.elf, poruke: [], napomene: [], ponovo: true };
  let r = null;
  try { const f = GOTOVO[await otisak(kljuc)]; if (f) { const o = await fetch(f); if (o.ok) r = { uredu: true, elf: new Uint8Array(await o.arrayBuffer()), poruke: [], napomene: [], ponovo: true }; } } catch { /* превешће се */ }
  if (!r && samoGotov) return null; // на страници без преведених примера: преводилац се не довлачи док га корисник не затражи
  r ??= await napravi(cilj, datoteke);
  if (r.uredu) gotoviElf = { kljuc, elf: r.elf };
  return r;
}

async function pokreni({ samo = false } = {}) {
  if (uToku) return;
  const izvor = kod.izvor();
  if (!izvor) { pogled('kod'); javi('Прво упиши програм, или изабери неки из „Примери“.'); return; }
  uToku = true; pripremiZvuk(); $('poruke').replaceChildren(); $('pokreni').classList.add('radi'); $('pokreni').ariaBusy = 'true'; napredak('Преводим'); kod.greske([]);
  const bilaRadi = radi;
  try {
    const cilj = izvor === 'srbin' ? $('cilj').value : izvor;
    if (izvor === 'srbin') {
      const r = await kod.prevediU(cilj, { prikaz: false });
      if (!r) return;
      if (r.greske) { neuspeh(); for (const g of r.greske) poruka('greska', g.poruka, { list: 'srbin', ime: GLAVNA.srbin, red: g.red }); return; }
    }
    const datoteke = kod.datoteke(cilj), prevod = kod.prevod(cilj);
    if (prevod?.cubemx) datoteke['srb_rucke.cpp'] = prevod.cubemx;
    const r = await uElf(cilj, datoteke, samo);
    if (!r) { stanje('', 'Притисни „Покрени“'); return; }
    if (r.tip === 'greska') { clang?.terminate(); clang = null; neuspeh(); // следећи пут из почетка
      poruka('greska', `Преводилац није успео: ${r.poruka}`); return; }
    const mape = prevod?.mape ?? {}, lista = [];
    for (const g of r.poruke) {
      const t = naSrpskom(g.poruka), red = mape[g.ime]?.[g.red - 1];
      if (g.vrsta !== 'error' && prevod) continue; // упозорења о преведеном коду нису корисникова брига
      poruka(g.vrsta === 'error' ? 'greska' : 'upozorenje', t, red ? { list: 'srbin', ime: GLAVNA.srbin, red } : g.ime in kod.datoteke(cilj) ? { list: cilj, ime: g.ime, red: g.red, kolona: g.kolona } : undefined, g.poruka);
      lista.push({ ...g, list: cilj, poruka: t });
    }
    kod.greske(lista);
    for (const n of r.napomene ?? []) poruka('upozorenje', n);
    if (!r.uredu) { neuspeh(); if (!r.poruke.some((p) => p.vrsta === 'error')) poruka('greska', r.izlaz.trim().slice(0, 2000) || 'Програм није преведен.'); return; }
    if (!r.ponovo) poruka('dobro', `Преведено за ${JEZICI[cilj]} за ${(r.vreme / 1000).toFixed(1).replace('.', ',')} s.`); else if (!samo) poruka('dobro', `Преведено за ${JEZICI[cilj]}.`);
    pustiElf(r.elf.slice(), Object.values(datoteke).join('\n'));
    if (!samo) { kod.izadji(); pogled('sto'); $('ekran').focus({ preventScroll: true }); prikaziFokus(); }
  } catch (g) { neuspeh(); poruka('greska', g.message); console.error(g); } finally { uToku = false; $('pokreni').classList.remove('radi'); $('pokreni').ariaBusy = 'false'; $('pokreni').lastElementChild.textContent = 'Покрени'; }
  function neuspeh() { izlaz('poruke'); pogled('kod'); if (bilaRadi && radi) osveziStanje(); else stanje('greska', 'Програм није преведен'); }
}
$('pokreni').onclick = () => pokreni();
$('prevedi').onclick = async () => {
  if (kod.izvor() !== 'srbin') { javi('Прво упиши програм на Србин++-у.'); return; }
  $('poruke').replaceChildren(); const r = await kod.prevediU($('cilj').value);
  if (r?.greske) { izlaz('poruke'); for (const g of r.greske) poruka('greska', g.poruka, { list: 'srbin', ime: GLAVNA.srbin, red: g.red }); }
};
$('cilj').value = pamti.citaj('cilj') === 'kocka' ? 'kocka' : 'arduino';
$('cilj').onchange = () => pamti.pisi('cilj', $('cilj').value);

// ---- код ----
const pocetniKod = Object.fromEntries(Object.entries(PRIMERI).map(([k, l]) => [k, l.pocetni]));
const kod = napraviKod({ $, pamti, javi, pitaj, pocetniKod, priIzmeni: () => { rucneVeze = null; } });

let izvorIskakaca = null;
function iskakac(dugme, sadrzaj) {
  const p = $('iskakac');
  if (izvorIskakaca) izvorIskakaca.ariaExpanded = 'false';
  if (!dugme || izvorIskakaca === dugme) { p.hidden = true; izvorIskakaca = null; return; }
  izvorIskakaca = dugme; dugme.ariaExpanded = 'true'; p.replaceChildren(...sadrzaj); p.hidden = false;
  const r = dugme.getBoundingClientRect(); p.style.top = `${r.bottom + 6}px`; p.style.left = `${Math.max(12, Math.min(r.left, innerWidth - p.offsetWidth - 12))}px`; p.querySelector('button')?.focus();
}
addEventListener('pointerdown', (e) => { if (izvorIskakaca && !$('iskakac').contains(e.target) && !izvorIskakaca.contains(e.target)) iskakac(null); });
$('primeri').onclick = () => iskakac($('primeri'), Object.entries(PRIMERI).flatMap(([k, l]) => [el('h3', { srbin: 'Србин++', kocka: 'STM32CubeIDE / CubeMX', arduino: 'Arduino IDE' }[k]), ...l.lista.map((p) => {
  const b = el('button', p.naslov); b.append(el('small', p.opis));
  b.onclick = () => { iskakac(null); pogled('kod'); kod.postavi(k, [{ ime: p.ime, tekst: p.tekst }]); pokreni(); }; return b;
})]));
const citajDatoteke = async (lista) => {
  const elf = [...lista].find((f) => /\.elf$/i.test(f.name));
  if (elf) { const b = new Uint8Array(await elf.arrayBuffer()); if (b[0] !== 0x7f) { javi('Ово није .elf датотека.'); return; } pripremiZvuk(); rucneVeze = null; pustiElf(b, ''); pogled('sto'); $('ekran').focus(); poruka('dobro', `Ради ${elf.name}`); return; }
  const d = await Promise.all([...lista].map(async (f) => ({ ime: f.name, tekst: await f.text() }))), tekstovi = d.filter((x) => /\.(txt|срб|srb)$/i.test(x.ime));
  if (tekstovi.length) { kod.postavi('srbin', tekstovi); return; }
  const cpp = d.filter((x) => /\.(ino|c|cc|cpp|h|hpp)$/i.test(x.ime));
  if (!cpp.length) { javi('Отворити могу .txt, .ino, .c, .cpp, .h и .elf.'); return; }
  const arduino = cpp.some((x) => /\.ino$/i.test(x.ime) || /#include\s*[<"]Arduino\.h/.test(x.tekst));
  kod.postavi(arduino ? 'arduino' : 'kocka', cpp.sort((a, b) => /\bmain\b|\.ino$/.test(b.ime) - /\bmain\b|\.ino$/.test(a.ime)));
};
$('biraj').onchange = (e) => citajDatoteke(e.target.files);
$('otvori').onclick = () => { const b = $('biraj'); b.value = ''; b.click(); };
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); citajDatoteke(e.dataTransfer.files); } }, true);
$('preuzmi').onclick = async () => {
  const l = kod.list(), p = kod.prevod(l), d = { ...kod.datoteke(l) };
  if (!Object.keys(d).length) { javi('У овој картици нема кода.'); return; }
  for (const x of p?.potrebne ?? []) d[x.ime] = x.tekst;
  const f = p?.naziv ?? (l === 'arduino' ? Object.keys(d).find((i) => i.endsWith('.ino'))?.slice(0, -4) : null) ?? { srbin: 'srbin-program', kocka: 'cube-program', arduino: 'skica' }[l];
  const jedna = l === 'srbin' && Object.keys(d).length === 1;
  try { if (await (jedna ? preuzmi(Object.keys(d)[0], Object.values(d)[0]) : preuzmi(`${f}.zip`, napraviZip(Object.fromEntries(Object.entries(d).map(([i, t]) => [`${f}/${i}`, t])))))) javi('Преузето.'); } catch (g) { javi(`Није преузето: ${g.message}`); }
};

// ---- изглед ----
function pogled(v) { document.body.dataset.pogled = v; $('na-kod').ariaSelected = String(v === 'kod'); $('na-sto').ariaSelected = String(v === 'sto'); rasporedi(); }
$('na-kod').onclick = () => pogled('kod'); $('na-sto').onclick = () => { pogled('sto'); $('ekran').focus({ preventScroll: true }); };
const koren = document.documentElement, tamnoS = matchMedia('(prefers-color-scheme: dark)');
const tamno = () => (koren.dataset.tema ?? koren.dataset.theme ?? (tamnoS.matches ? 'dark' : 'light')) === 'dark';
const osveziTemu = () => { $('tema').title = $('tema').ariaLabel = tamno() ? 'Пређи на светлу тему' : 'Пређи на тамну тему'; };
$('tema').onclick = () => { koren.dataset.tema = tamno() ? 'light' : 'dark'; pamti.pisi('tema', koren.dataset.tema); osveziTemu(); };
tamnoS.onchange = osveziTemu; osveziTemu();

const razdelnik = $('razdelnik'), sirinaKoda = (p) => { const v = Math.max(20, Math.min(72, p)); koren.style.setProperty('--kod-deo', `${v}%`); razdelnik.ariaValueNow = String(Math.round(v)); pamti.pisi('sirinaKoda', v); };
razdelnik.onpointerdown = (e) => { e.preventDefault(); razdelnik.setPointerCapture(e.pointerId); razdelnik.onpointermove = (x) => sirinaKoda(x.clientX / innerWidth * 100); };
razdelnik.onpointerup = razdelnik.onpointercancel = () => { razdelnik.onpointermove = null; };
razdelnik.onkeydown = (e) => { const k = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (k) { e.preventDefault(); sirinaKoda((pamti.citaj('sirinaKoda') ?? 40) + k); } };
if (pamti.citaj('sirinaKoda')) sirinaKoda(pamti.citaj('sirinaKoda'));

async function ceoEkran(da) {
  document.body.classList.toggle('ceo', da); $('ceo').textContent = da ? 'Врати код' : 'Цео екран'; rasporedi();
  try { if (da) await document.documentElement.requestFullscreen(); else if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* остаје преко целе странице */ }
}
$('ceo').onclick = () => ceoEkran(!document.body.classList.contains('ceo'));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('ceo')) ceoEkran(false); });

addEventListener('keydown', (e) => {
  if (e.key === 'F2') { e.preventDefault(); kod.cirilica(); } else if (e.key === 'Escape') { if (izvorIskakaca) { const d = izvorIskakaca; iskakac(null); d.focus(); } else if (document.body.classList.contains('ceo')) ceoEkran(false); } else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); pokreni(); } else if (e.code === 'KeyB' && !e.shiftKey) { e.preventDefault(); $('prevedi').click(); } else if (e.code === 'KeyO' && !e.shiftKey) { e.preventDefault(); $('otvori').click(); }
  }
}, true);

// ---- покретање ----
function kreni(s) {
  if (!kod.otpakuj(s?.kod ?? pamti.citaj('kod'))) { const p = PRIMERI.srbin.lista.find((x) => x.prvi) ?? PRIMERI.srbin.lista[0]; kod.postavi('srbin', [{ ime: p.ime, tekst: p.tekst }], { tiho: true }); }
  pogled(s?.pogled ?? 'kod'); nacrtajVeze(); prikaziFokus(); dugmad(); kontroler.koristi(null);
  requestAnimationFrame((t) => { preSlike = t; slika(t + 1); });
  // Непромењен пример је већ преведен, па плоча може одмах да ради.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) gotovPrimer().then((da) => { if (da && !radi && !uToku) pokreni({ samo: true }); }).catch(() => {});
}
async function gotovPrimer() {
  const l = kod.izvor();
  if (!l) return false;
  const [t] = Object.values(kod.datoteke(l));
  return Object.keys(kod.datoteke(l)).length === 1 && PRIMERI[l].lista.some((p) => p.tekst === t);
}
window.claude?.hot?.snapshot?.(() => ({ kod: kod.spakovano(), pogled: document.body.dataset.pogled }));
if (window.claude?.hot?.ready) window.claude.hot.ready(kreni); else kreni(window.claude?.hot?.data);
