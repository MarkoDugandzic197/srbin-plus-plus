// Лева страна: три картице са кодом. Програм постоји само на једном месту: чим се куца у једној картици,
// остале се бришу (уз могућност да се врате). Превод из Србин++-а није куцање, па стоји уз њега.
import MODULI from 'srbin:moduli';
import { pripremiModule, proveri } from '../../jezik/provera.js';
import { otkucaj } from '../../jezik/slova.js';
import { napraviUredjivac } from '../../aplikacija/src/uredjivac.js';
import { prevedi } from '../../aplikacija/src/prevodilac.js';
import { napraviCppUredjivac } from './uredjivacCpp.js';

export const JEZICI = { srbin: 'Србин++', kocka: 'STM32CubeIDE', arduino: 'Arduino IDE' };
export const GLAVNA = { srbin: 'програм.txt', kocka: 'main.c', arduino: 'skica.ino' };
const IME_MODULA = /^(?:\s|\{[^}]*\}|\(\*[\s\S]*?\*\)|\/\/[^\n]*\n)*модул\s+([\p{L}_][\p{L}\p{N}_]*)/iu;
const cist = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const uJs = (tekst, n) => (/[\ud800-\udfff]/.test(tekst) ? [...tekst].slice(0, n).join('').length : n);

export function napraviKod({ $, pamti, javi, pitaj, priIzmeni, pocetniKod }) {
  const moduli = pripremiModule(MODULI);
  const listovi = { srbin: prazan(), kocka: prazan(), arduino: prazan() };
  function prazan() { return { datoteke: [], aktivna: 0, prevod: null }; }
  let list = 'srbin', greskePrevoda = null, cpp = [], mirno = false, kucano = false;

  const tekst = (d) => d.stanje.doc.toString();
  const ima = (l) => listovi[l].datoteke.some((d) => tekst(d).trim());
  const aktivna = (l = list) => listovi[l].datoteke[listovi[l].aktivna];
  const slicica = () => Object.fromEntries(Object.entries(listovi).map(([k, l]) => [k, { ...l, datoteke: l.datoteke.map((d) => ({ ...d })) }]));

  // ---- уређивачи ----
  const pas = napraviUredjivac({
    roditelj: $('u-pas'), moduli, pismoUkljuceno: pamti.citaj('cirilica') ?? true,
    proveri(t) {
      const r = proveri(t, moduli);
      if (!t.trim()) r.dijagnostike = [];
      if (greskePrevoda?.tekst === t) {
        const redOd = (m) => t.slice(0, m).split('\n').length, vecIma = new Set(r.dijagnostike.filter((d) => d.tezina === 'greska').map((d) => redOd(d.od)));
        r.dijagnostike.push(...greskePrevoda.lista.filter((g) => !vecIma.has(redOd(g.od)))); r.dijagnostike.sort((a, b) => a.od - b.od);
      }
      return r;
    },
    priIzmeni: () => izmenjeno(), priPomeranju: (s) => mesto(s), priProveri() {},
  });
  const cu = napraviCppUredjivac({ roditelj: $('u-cpp'), priIzmeni: () => izmenjeno(), priPomeranju: (s) => mesto(s) });
  const uredjivac = () => (list === 'srbin' ? pas : cu);
  function mesto(s) { const m = s.selection.main, r = s.doc.lineAt(m.head); $('mesto').textContent = `Ред ${r.number}, место ${m.head - r.from + 1}`; }

  /** Корисник је променио текст у отвореној картици. */
  function izmenjeno() {
    if (mirno) return;
    kucano = true;
    const pre = slicica(), l = listovi[list], v = uredjivac().view;
    if (!l.datoteke.length) l.datoteke.push({ ime: GLAVNA[list], stanje: v.state });
    aktivna().stanje = v.state;
    const bioPrevod = l.prevod; l.prevod = null;
    const brisi = Object.keys(listovi).filter((k) => k !== list && ima(k)), svoje = brisi.filter((k) => !listovi[k].prevod);
    for (const k of brisi) listovi[k] = prazan();
    if (list !== 'srbin') cpp = [];
    if (brisi.length) nacrtajJezike();
    if (bioPrevod || svoje.length || brisi.length) datoteke();
    if (svoje.length) {
      const imena = svoje.map((k) => JEZICI[k]).join(' и ');
      javi(bioPrevod ? `Мењаш преведени код, па је он сада програм. ${imena} је обрисан.` : `Програм је сада овде. Обрисано: ${imena}.`, 'Врати', () => vrati(pre));
    }
    prazno(); zapamti(); priIzmeni();
  }
  function vrati(s) { const gde = Object.keys(listovi).find((k) => k !== list && s[k].datoteke.length && !s[k].prevod) ?? list; Object.assign(listovi, s); prikazi(gde); priIzmeni(); }

  // ---- приказ ----
  function prikazi(novi, fokus = true) {
    list = novi;
    $('u-pas').hidden = list !== 'srbin'; $('u-cpp').hidden = list === 'srbin';
    $('u-srbinu').hidden = $('azbuka').hidden = list !== 'srbin';
    osveziModule();
    const d = aktivna(), u = uredjivac(), stanje = d?.stanje ?? u.novoStanje('');
    mirno = true; u.postaviStanje(stanje); mirno = false;
    if (list !== 'srbin') { u.view.contentDOM.setAttribute('aria-label', `${JEZICI[list]} код`); cu.greske(cpp.filter((g) => g.list === list && g.ime === d?.ime)); }
    nacrtajJezike(); datoteke(); prazno(); zapamti();
    if (fokus) u.view.focus();
  }
  function nacrtajJezike() {
    for (const k of Object.keys(JEZICI)) { const b = $(`j-${k}`); b.ariaSelected = String(k === list); b.tabIndex = k === list ? 0 : -1; b.dataset.ima = listovi[k].prevod ? 'prevod' : ima(k) ? 'da' : ''; b.title = listovi[k].prevod ? 'Преведено из Србин++-а' : ''; }
  }
  function datoteke() {
    const l = listovi[list], delovi = l.datoteke.map((d, i) => {
      const o = document.createElement('span'), b = document.createElement('button'); o.className = 'dat';
      b.textContent = d.ime; b.ariaPressed = String(i === l.aktivna); b.onclick = () => { l.aktivna = i; prikazi(list); };
      o.append(b);
      if (l.datoteke.length > 1 && !l.prevod) { const x = document.createElement('button'); x.textContent = '×'; x.className = 'zatvori'; x.ariaLabel = `Избаци ${d.ime}`; x.onclick = () => izbaci(i); o.append(x); }
      return o;
    });
    if (l.prevod) { const p = document.createElement('span'); p.className = 'oznaka-prevoda'; p.textContent = 'преведено из Србин++-а'; delovi.push(p); } else if (l.datoteke.length) {
      const n = document.createElement('button'); n.className = 'nova'; n.textContent = '+'; n.title = n.ariaLabel = 'Додај датотеку'; n.onclick = nova; delovi.push(n);
    }
    $('datoteke').replaceChildren(...delovi);
  }
  async function nova() {
    const l = listovi[list], predlog = { srbin: 'модул.txt', kocka: 'dodatak.c', arduino: 'dodatak.h' }[list];
    const ime = (await pitaj('Име нове датотеке', ['Одустани', 'Додај'], predlog))?.trim();
    if (!ime) return;
    if (l.datoteke.some((d) => d.ime === ime)) { javi(`„${ime}“ већ постоји.`); return; }
    if (list !== 'srbin' && !/^[\w.-]+\.(ino|c|cc|cpp|h|hpp)$/.test(ime)) { javi('Име мора да буде латиницом и да се заврши на .c, .cpp, .h, .hpp или .ino.'); return; }
    l.datoteke.push({ ime, stanje: uredjivac().novoStanje(list === 'srbin' ? `модул ${ime.replace(/\.txt$/, '')};\n\nинтерфејс\n\nимплементација\n\nкрај.\n` : '') });
    l.aktivna = l.datoteke.length - 1; prikazi(list); priIzmeni();
  }
  function izbaci(i) { const pre = slicica(), l = listovi[list], [d] = l.datoteke.splice(i, 1); l.aktivna = Math.max(0, Math.min(l.aktivna - (i < l.aktivna ? 1 : 0), l.datoteke.length - 1)); prikazi(list); priIzmeni(); javi(`Избачено: ${d.ime}`, 'Врати', () => { const g = list; Object.assign(listovi, pre); prikazi(g); }); }

  /** Порука у празној картици. */
  function prazno() {
    const p = $('prazno'), je = !uredjivac().view.state.doc.length && listovi[list].datoteke.length < 2;
    p.hidden = !je;
    if (!je) return;
    const dugmad = [], d = (t, f, glavno) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (glavno) b.className = 'glavno'; b.onclick = f; dugmad.push(b); };
    if (list !== 'srbin' && ima('srbin')) {
      p.firstElementChild.textContent = `Програм је сада у картици Србин++. Кад овде почнеш да куцаш, он се брише.`;
      d('Преведи га овде', () => prevediU(list), true);
    } else p.firstElementChild.textContent = Object.keys(JEZICI).some((k) => k !== list && ima(k)) ? 'Кад овде почнеш да куцаш, програм из друге картице се брише.' : 'Куцај овде, или почни од готовог.';
    d('Почетни код', () => postavi(list, [{ ime: GLAVNA[list], tekst: pocetniKod[list] }]));
    p.lastElementChild.replaceChildren(...dugmad);
  }

  /** Ставља цео програм у картицу (пример, отворена датотека). Остале картице се бришу. */
  function postavi(l, lista, { prikaz = true, tiho = false } = {}) {
    const pre = slicica(), svoje = Object.keys(listovi).filter((k) => ima(k) && !listovi[k].prevod);
    for (const k of Object.keys(listovi)) listovi[k] = prazan();
    const u = l === 'srbin' ? pas : cu;
    listovi[l].datoteke = lista.map((d) => ({ ime: d.ime, stanje: u.novoStanje(cist(d.tekst)) })); cpp = [];
    if (prikaz) prikazi(l, !tiho);
    priIzmeni();
    if (svoje.length && kucano && !tiho) javi(`Учитано: ${lista[0].ime}. Претходни програм је обрисан.`, 'Врати', () => { kucano = true; vrati2(pre); });
    kucano = false;
  }
  function vrati2(pre) { Object.assign(listovi, pre); prikazi(Object.keys(listovi).find((k) => listovi[k].datoteke.length && !listovi[k].prevod) ?? 'srbin'); priIzmeni(); }

  // ---- Србин++ ----
  function osveziModule() {
    const l = listovi.srbin, moji = new Map(l.datoteke.filter((d, i) => i !== l.aktivna || list !== 'srbin').map((d) => [tekst(d).match(IME_MODULA)?.[1].toLowerCase(), d]).filter(([i]) => i && !Object.hasOwn(MODULI, i)));
    for (const i of Object.keys(moduli)) if (!Object.hasOwn(MODULI, i) && !moji.has(i)) delete moduli[i];
    for (const [i, d] of moji) if (moduli[i]?.tekst !== tekst(d)) Object.assign(moduli, pripremiModule({ [i]: tekst(d) }));
  }
  const glavniSrbin = () => { const l = listovi.srbin.datoteke, i = l.findIndex((d) => !IME_MODULA.test(tekst(d))); return i < 0 ? 0 : i; };
  /** Преводи Србин++ у C++ за изабрани циљ. @returns листа датотека или null (грешке су тада приказане) */
  async function prevediU(cilj, { prikaz = true } = {}) {
    const l = listovi.srbin, i = glavniSrbin(), d = l.datoteke[i];
    if (!d || !tekst(d).trim()) return null;
    const t = tekst(d), izvori = l.datoteke.map(tekst).join('\u0000');
    $('cilj').value = cilj; pamti.pisi('cilj', cilj);
    if (listovi[cilj].prevod?.izvori !== izvori) {
      const moj = Object.fromEntries(l.datoteke.filter((x) => x !== d).map((x) => [tekst(x).match(IME_MODULA)?.[1].toLowerCase(), tekst(x)]).filter(([x]) => x));
      const r = await prevedi(t, cilj, { ...MODULI, ...moj });
      if (l !== listovi.srbin) return null; // у међувремену је програм обрисан
      if (!r.uredu) {
        greskePrevoda = { tekst: t, lista: r.greske.map((g) => ({ ...g, tezina: 'greska', poruka: g.modul ? `Модул ${g.modul}: ${g.poruka}` : g.poruka, od: g.modul ? 0 : uJs(t, g.od), do: g.modul ? 0 : uJs(t, g.do) })) };
        l.aktivna = i; if (prikaz || list === 'srbin') prikazi('srbin', false); pas.proveriOpet();
        return { greske: greskePrevoda.lista.map((g) => ({ red: g.red, poruka: g.poruka, modul: g.modul })) };
      }
      greskePrevoda = null;
      listovi[cilj] = {
        aktivna: 0, prevod: { izvori, cubemx: r.cubemx, naziv: r.fascikla, mape: Object.fromEntries(r.datoteke.map((x) => [x.ime, x.mapa])), potrebne: r.potrebne },
        datoteke: r.datoteke.filter((x) => x.ime !== 'UPUTSTVO.txt').sort((a, b) => (b.ime === r.glavna) - (a.ime === r.glavna)).map((x) => ({ ime: x.ime, stanje: cu.novoStanje(x.tekst) })),
      };
    }
    if (prikaz) prikazi(cilj, false); else { nacrtajJezike(); if (list === cilj) prikazi(cilj, false); }
    return { list: cilj };
  }

  // ---- памћење ----
  let odlozeno;
  const spakovano = () => ({ list, listovi: Object.fromEntries(Object.entries(listovi).filter(([, l]) => l.datoteke.length && !l.prevod).map(([k, l]) => [k, { aktivna: l.aktivna, datoteke: l.datoteke.map((d) => ({ ime: d.ime, tekst: tekst(d) })) }])) });
  function zapamti() { clearTimeout(odlozeno); odlozeno = setTimeout(() => pamti.pisi('kod', spakovano()), 400); }
  addEventListener('pagehide', () => pamti.pisi('kod', spakovano()));
  function otpakuj(s) {
    let bilo = false;
    for (const [k, l] of Object.entries(s?.listovi ?? {})) if (k in listovi && l.datoteke?.length) {
      const u = k === 'srbin' ? pas : cu;
      listovi[k] = { prevod: null, aktivna: Math.min(l.aktivna ?? 0, l.datoteke.length - 1), datoteke: l.datoteke.map((d) => ({ ime: String(d.ime), stanje: u.novoStanje(String(d.tekst)) })) }; bilo = true;
    }
    kucano = true;
    if (bilo) prikazi(s.list in listovi && listovi[s.list].datoteke.length ? s.list : Object.keys(listovi).find((k) => listovi[k].datoteke.length), false);
    return bilo;
  }

  // ---- куцање ћирилице ----
  const SLOVA = [['ш', 'sx'], ['ч', 'cx'], ['ћ', 'cy'], ['ж', 'zx'], ['ђ', 'dx'], ['џ', 'dy'], ['љ', 'lj'], ['њ', 'nj']];
  const pismo = document.createElement('button'); pismo.id = 'pismo'; pismo.role = 'switch'; pismo.title = 'Кад је укључено, латинична тастатура куца ћирилицу (F2)'; pismo.innerHTML = '<i></i><span>Ћирилица</span>';
  $('azbuka').append(pismo, ...SLOVA.map(([slovo, tasteri]) => {
    const b = document.createElement('button'), v = document.createElement('b'), k = document.createElement('kbd'); b.className = 'slovo'; v.textContent = slovo; k.textContent = tasteri; b.append(v, k);
    b.title = `Откуцај ${tasteri} или кликни. Shift и клик даје велико слово.`; b.onpointerdown = (e) => e.preventDefault();
    b.onclick = (e) => pas.umetni(e.shiftKey ? slovo.toUpperCase() : slovo); return b;
  }));
  const cirilica = (da) => { pismo.ariaChecked = String(da); pas.postaviPismo(da); pamti.pisi('cirilica', da); $('azbuka').classList.toggle('iskljuceno', !da); };
  pismo.onclick = () => cirilica(pismo.ariaChecked !== 'true');
  cirilica(pamti.citaj('cirilica') ?? true);
  $('u-pas').addEventListener('beforeinput', (e) => {
    const p = e.target;
    if (!p.matches('.cm-textfield') || e.inputType !== 'insertText' || pismo.ariaChecked !== 'true' || e.data?.length !== 1) return;
    const o = otkucaj(p.value.slice(0, p.selectionStart).slice(-1), e.data);
    if (o) { e.preventDefault(); p.setRangeText(o.umetni, p.selectionStart - o.brisi, p.selectionEnd, 'end'); p.dispatchEvent(new Event('change', { bubbles: true })); }
  });

  // ---- картице ----
  for (const k of Object.keys(JEZICI)) $(`j-${k}`).onclick = () => prikazi(k);
  $('jezici').addEventListener('keydown', (e) => {
    const k = Object.keys(JEZICI), i = k.indexOf(list), n = { ArrowRight: i + 1, ArrowLeft: i - 1 }[e.key];
    if (n !== undefined) { e.preventDefault(); const c = k[(n + 3) % 3]; prikazi(c, false); $(`j-${c}`).focus(); }
  });

  return {
    postavi, prikazi, prevediU, otpakuj, spakovano, cirilica: () => cirilica(pismo.ariaChecked !== 'true'),
    list: () => list,
    /** У којој је картици програм: онај који је корисник написао. */
    izvor: () => Object.keys(listovi).find((k) => ima(k) && !listovi[k].prevod) ?? null,
    prevod: (l) => listovi[l].prevod,
    datoteke: (l) => Object.fromEntries(listovi[l].datoteke.map((d) => [d.ime, tekst(d)])),
    greske(lista) { cpp = lista; if (list !== 'srbin') cu.greske(cpp.filter((g) => g.list === list && g.ime === aktivna()?.ime)); },
    idiNa(l, ime, red, kolona) {
      const i = listovi[l].datoteke.findIndex((d) => d.ime === ime);
      if (i >= 0) listovi[l].aktivna = i; else if (l === 'srbin') listovi.srbin.aktivna = glavniSrbin();
      prikazi(l);
      if (l === 'srbin') pas.idiNa(pas.view.state.doc.line(Math.max(1, Math.min(red, pas.view.state.doc.lines))).from + Math.max(0, (kolona ?? 1) - 1)); else cu.idiNa(red, kolona);
    },
    izadji: () => uredjivac().view.contentDOM.blur(),
  };
}
