// Предња плоча осцилоскопа: дугмад и прекидачи, и памћење подешавања.
import { SIGNAL, SREDINA } from './zrak.js';
import { SLIKA, FOSFORI, OBLICI } from './osciloskop.js';
import { okretnoDugme } from './dugme.js';

export const POCETNO = { signal: SIGNAL, slika: SLIKA, prikaz: { popuni: true, sirina: 640, brzina: 1 } };
const VREMENA = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5];
const kopija = (x) => JSON.parse(JSON.stringify(x));
const spoji = (osnova, novo) => { for (const [k, v] of Object.entries(novo ?? {})) if (k in osnova) { if (osnova[k] && typeof osnova[k] === 'object') spoji(osnova[k], v); else if (typeof v === typeof osnova[k]) osnova[k] = v; } return osnova; };
const broj = (v, d) => v.toLocaleString('sr', { minimumFractionDigits: d, maximumFractionDigits: d });
const posto = (v) => `${Math.round(v * 100)} %`;
const volti = (v) => (v < 0.0995 ? `${broj(v * 1000, 0)} mV` : `${broj(v, 2)} V`);
const vreme = (us) => (us < 1000 ? `${us} µs` : us < 1e6 ? `${us / 1000} ms` : `${us / 1e6} s`);

/** @param d { signal, zrak, ekran } елементи страна  @param priPromeni(podesavanja, sta) */
export function napraviAparat(d, sacuvano, priPromeni) {
  const p = spoji(kopija(POCETNO), sacuvano), osvezi = [];
  if (!(p.slika.fosfor in FOSFORI)) p.slika.fosfor = SLIKA.fosfor;
  if (!(p.slika.oblik in OBLICI)) p.slika.oblik = SLIKA.oblik;
  const gde = (put) => { const k = put.split('.'), z = k.pop(); return [k.reduce((o, i) => o[i], p), z, k.reduce((o, i) => o[i], POCETNO)[z]]; };
  const citaj = (put) => { const [o, k] = gde(put); return o[k]; };
  const pisi = (put, v) => { const [o, k] = gde(put); o[k] = v; sve(); priPromeni(p, put); };
  const sve = () => { for (const f of osvezi) f(); };

  const grupa = (naslov, delovi, uslov) => {
    const g = document.createElement('fieldset'), l = document.createElement('legend'); l.textContent = naslov; g.append(l, ...delovi);
    if (uslov) osvezi.push(() => { g.hidden = !uslov(); });
    return g;
  };
  const dugme = (ime, put, o) => { const k = okretnoDugme({ ime, vrednost: citaj(put), pocetna: gde(put)[2], promena: (v) => pisi(put, v), ...o }); osvezi.push(() => k.postavi(citaj(put))); return k.el; };
  let red = 0;
  const izbor = (ime, put, lista, pisiKao = String) => {
    const o = document.createElement('label'), s = document.createElement('select'); o.className = 'polje'; s.id = `a-${put.replaceAll('.', '-')}-${red++}`;
    s.append(...lista.map(([v, t]) => new Option(t, v))); s.onchange = () => pisi(put, pisiKao(s.value));
    osvezi.push(() => { s.value = String(citaj(put)); }); o.append(ime, s); return o;
  };
  const prekidac = (ime, put) => { const o = document.createElement('label'), i = document.createElement('input'); o.className = 'prekidac'; i.type = 'checkbox'; i.id = `a-${put.replaceAll('.', '-')}`; i.onchange = () => pisi(put, i.checked); osvezi.push(() => { i.checked = citaj(put); }); o.append(i, ime); return o; };
  const birac = (opis, put, lista) => {
    const o = document.createElement('div'); o.className = 'birac'; o.role = 'group'; o.ariaLabel = opis;
    for (const [v, t] of lista) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => pisi(put, v); osvezi.push(() => { b.ariaPressed = String(citaj(put) === v); }); o.append(b); }
    return o;
  };
  const uRedu = (...e) => { const r = document.createElement('div'); r.className = 'red'; r.append(...e); return r; };
  const yt = () => p.signal.rezim === 'yt';

  const kanal = (k, naslov) => grupa(naslov, [
    uRedu(
      dugme('V/под.', `signal.${k}.volti`, { opis: `${naslov}: волти по подеоку`, najmanje: 0.05, najvise: 2, log: true, ispis: volti }),
      dugme('Положај', `signal.${k}.polozaj`, { opis: `${naslov}: положај`, najmanje: -5, najvise: 5, korak: 0.05, ispis: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${broj(Math.abs(v), 2)}` }),
      (() => { const s = document.createElement('div'); s.className = 'uspravno'; s.append(izbor('Улаз', `signal.${k}.veza`, [['dc', 'DC'], ['ac', 'AC'], ['gnd', 'GND']]), prekidac('Обрни', `signal.${k}.obrni`)); return s; })(),
    )]);
  d.signal.append(
    birac('Режим', 'signal.rezim', [['xy', 'X-Y'], ['yt', 'Време']]),
    kanal('x', 'Канал 1 · X (PA4)'), kanal('y', 'Канал 2 · Y (PA5)'),
    grupa('Време и окидање', [
      uRedu(dugme('Време/под.', 'signal.vreme', { stepeni: VREMENA, ispis: vreme, opis: 'Време по подеоку' }),
        dugme('Ниво', 'signal.okidac.nivo', { najmanje: 0, najvise: 3.3, korak: 0.05, opis: 'Ниво окидања', ispis: (v) => `${broj(v, 2)} V` }),
        (() => { const s = document.createElement('div'); s.className = 'uspravno'; s.append(izbor('Прикажи', 'signal.kanali', [['oba', 'Оба'], ['x', '1 (X)'], ['y', '2 (Y)']]), izbor('Извор', 'signal.okidac.izvor', [['x', '1 (X)'], ['y', '2 (Y)']])); return s; })()),
      uRedu(izbor('Ивица', 'signal.okidac.ivica', [['rast', 'Растућа'], ['pad', 'Опадајућа']]), izbor('Окидање', 'signal.okidac.nacin', [['auto', 'Само'], ['cekaj', 'Чекај']])),
    ], yt),
  );

  const uzorci = document.createElement('div'); uzorci.className = 'fosfori'; uzorci.role = 'group'; uzorci.ariaLabel = 'Фосфор';
  for (const [k, f] of Object.entries(FOSFORI)) {
    const b = document.createElement('button'), boja = (c) => `rgb(${c.map((x) => Math.round(255 * Math.min(1, x + 0.05) ** 0.45)).join()})`; b.type = 'button'; b.title = `${f.ime}: ${f.opis}`; b.ariaLabel = f.ime;
    b.style.setProperty('--boja', boja(f.brzi)); b.style.setProperty('--trag', boja(f.spori)); b.onclick = () => pisi('slika.fosfor', k);
    osvezi.push(() => { b.ariaPressed = String(p.slika.fosfor === k); }); uzorci.append(b);
  }
  const imeFosfora = document.createElement('p'); imeFosfora.className = 'opis'; osvezi.push(() => { const f = FOSFORI[p.slika.fosfor]; imeFosfora.textContent = `${f.ime}: ${f.opis}`; });
  d.zrak.append(
    grupa('Млаз', [uRedu(dugme('Јачина', 'slika.jacina', { najmanje: 0, najvise: 1, korak: 0.01, ispis: posto, opis: 'Јачина млаза' }), dugme('Фокус', 'slika.fokus', { najmanje: 0, najvise: 1, korak: 0.01, ispis: posto, opis: 'Оштрина тачке' }), dugme('Сјај', 'slika.sjaj', { najmanje: 0, najvise: 1, korak: 0.01, ispis: posto, opis: 'Расуто светло око линије' }))]),
    grupa('Фосфор', [uzorci, imeFosfora, uRedu(dugme('Траг', 'slika.postojanost', { najmanje: 0.25, najvise: 40, log: true, ispis: (v) => (v * FOSFORI[p.slika.fosfor].traje < 1000 ? `${Math.round(v * FOSFORI[p.slika.fosfor].traje)} ms` : `${broj(v * FOSFORI[p.slika.fosfor].traje / 1000, 1)} s`), opis: 'Колико дуго слика светли' }),
      dugme('Нагиб', 'slika.nagib', { najmanje: -10, najvise: 10, korak: 0.5, ispis: (v) => `${broj(v, 1)}°`, opis: 'Закретање слике' }), dugme('Шум', 'signal.sum', { najmanje: 0, najvise: 1, korak: 0.05, ispis: posto, opis: 'Шум на улазима' }))]),
    izbor('Пропусни опсег', 'signal.opseg', [[20, '20 MHz (пун)'], [2, '2 MHz'], [0.5, '500 kHz'], [0.1, '100 kHz']], Number),
  );

  const velicina = document.createElement('label'); velicina.className = 'polje velicina';
  const klizac = document.createElement('input'); klizac.type = 'range'; klizac.id = 'a-velicina'; klizac.min = 240; klizac.max = 1600; klizac.step = 10;
  const kolika = document.createElement('output'); velicina.append('Величина', klizac, kolika);
  klizac.oninput = () => { p.prikaz.popuni = false; pisi('prikaz.sirina', +klizac.value); };
  osvezi.push(() => { klizac.value = p.prikaz.sirina; kolika.textContent = `${p.prikaz.sirina} px`; });
  const vrati = document.createElement('button'); vrati.type = 'button'; vrati.textContent = 'Фабричка подешавања'; vrati.id = 'a-vrati';
  vrati.onclick = () => { for (const k of Object.keys(POCETNO)) Object.assign(p[k], kopija(POCETNO[k])); sve(); priPromeni(p, 'sve'); };
  const licence = document.createElement('button'); licence.type = 'button'; licence.textContent = 'Лиценце'; licence.id = 'a-licence'; licence.onclick = () => priPromeni(p, 'licence');
  const slikaj = document.createElement('button'); slikaj.type = 'button'; slikaj.textContent = 'Сачувај слику'; slikaj.id = 'a-slikaj'; slikaj.onclick = () => priPromeni(p, 'slikaj');
  d.ekran.append(
    grupa('Екран', [velicina, prekidac('Попуни простор', 'prikaz.popuni'), izbor('Облик', 'slika.oblik', [['10x8', '10 × 8 подеока'], ['8x8', '8 × 8 (квадрат)'], ['10x10', '10 × 10 (квадрат)'], ['12x8', '12 × 8 (широк)']])]),
    grupa('Мрежа', [izbor('Врста', 'slika.mreza', [['puna', 'Пуна'], ['linije', 'Само линије'], ['krst', 'Само осе'], ['nema', 'Без мреже']]),
      uRedu(dugme('Светло', 'slika.osvetljenje', { najmanje: 0, najvise: 1, korak: 0.01, ispis: posto, opis: 'Осветљење мреже' }), dugme('Стакло', 'slika.staklo', { najmanje: 0, najvise: 1, korak: 0.01, ispis: posto, opis: 'Одсјај собе на стаклу' }))]),
    izbor('Брзина плоче', 'prikaz.brzina', [[1, 'стварна'], [0.25, '4 пута спорије'], [0.05, '20 пута спорије'], [0.005, '200 пута спорије'], [0.0005, '2000 пута спорије']], Number),
    uRedu(slikaj, licence), uRedu(vrati),
  );
  sve();
  return {
    p,
    postaviSirinu(s) { p.prikaz.sirina = Math.round(s); sve(); },
    /** Намешта V/под и положај тако да се види цела слика, са истом размером по обе осе. */
    namesti(opseg, [nx, ny]) {
      if (!opseg) return false;
      const r = (k) => Math.max(0.05, opseg[k][1] - opseg[k][0]), s = p.signal;
      const v = s.rezim === 'xy' ? Math.max(r('x') / (nx - 1), r('y') / (ny - 1)) : null;
      for (const [k, n] of [['x', ny], ['y', ny]]) {
        s[k].volti = +Math.max(0.05, Math.min(2, v ?? r(k) / (n - 2))).toPrecision(3); s[k].veza = 'dc';
        s[k].polozaj = +(-((opseg[k][0] + opseg[k][1]) / 2 - SREDINA) / s[k].volti * (s[k].obrni ? -1 : 1)).toFixed(2);
      }
      if (s.rezim === 'yt') { const i = opseg[s.okidac.izvor]; s.okidac.nivo = +((i[0] + i[1]) / 2).toFixed(2); }
      sve(); priPromeni(p, 'namesti'); return true;
    },
  };
}
