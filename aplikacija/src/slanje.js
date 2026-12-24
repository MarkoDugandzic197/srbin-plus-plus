// Избор плоче и порта, инсталирање алата, слање на плочу и серијски монитор.
import PLOCE from './ploce.json';
import { nadjiNapravu } from './naprava.js';
import { napraviArduino, greskeCpp, NACINI, Greska } from './arduino.js';
import { JEZGRO } from './izdanja.js';

const PODRAZUMEVANO = { porodica: 'Nucleo_64', ploca: 'NUCLEO_H533RE', nacin: 'MassStorage', port: null };
const SA_PORTOM = ['serialMethod', 'hidMethod', 'dfu2Method', 'dfuoMethod'];
const SVE = PLOCE.porodice.flatMap((p) => p.ploce.map(([id, naziv]) => ({ porodica: p, id, naziv, kljuc: `${naziv} ${id} ${p.naziv}`.toLowerCase().replace(/[\s_-]/g, '') })));
const UPUTSTVO = 'Обичан прегледач из безбедности не сме до USB портова. Зато се на плочу шаље из апликације: отвори ову страницу у Claude апликацији за рачунар, инсталирај је дугметом „Install as app“ из менија странице и покрени је.';

const POMOC = [
  [/ensure the device is correctly connected|not found[\s\S]*mounted|Unable to find device/i, 'Плоча није нађена као USB диск. Прикључи је USB каблом у конектор на ST-LINK делу плоче, сачекај да се појави диск NOD_H533RE, па пошаљи поново.'],
  [/STM32CubeProgrammer not found|STM32_Programmer_CLI.*not found/i, 'За овај начин слања треба инсталирати STM32CubeProgrammer са сајта st.com. Без њега ради „USB диск плоче“.'],
  [/Permission denied.*tty|cannot open port.*denied/i, 'Систем не дозвољава приступ порту. На Linux-у додај свог корисника у групу dialout, па се поново пријави.'],
  [/no space left/i, 'На диску нема места: алати и језгро траже око 3 GB.'],
];

/**
 * @param uPrevod () => Promise<резултат|null> преводи отворени програм за Arduino; null ако има грешака
 * @param skicaOd резултат → име датотеке: текст
 * @param priGresci (greska) => void: грешка C++ преводиоца са редом у Србин++ програму
 */
export function napraviSlanje({ $, pamti, pitaj, uPrevod, skicaOd, priGresci }) {
  let izbor = { ...PODRAZUMEVANO, ...pamti.citaj('ploca') };
  let naprava, instalacija = null, arduino = null, portovi = null, radi = false, monitor = null, alatiRade = false;
  if (!SVE.some((p) => p.id === izbor.ploca && p.porodica.id === izbor.porodica)) izbor = { ...PODRAZUMEVANO };
  const sada = () => SVE.find((p) => p.id === izbor.ploca && p.porodica.id === izbor.porodica);
  const el = (vrsta, tekst, vise = {}) => Object.assign(document.createElement(vrsta), { textContent: tekst, ...vise });

  // ---- излаз ----
  function stanje(tekst, t = '') { $('izlaz').hidden = false; $('izlaz-stanje').textContent = tekst; $('izlaz-stanje').dataset.t = t; }
  function ispis(tekst) {
    const p = $('izlaz-tekst'), naDnu = p.scrollHeight - p.scrollTop - p.clientHeight < 30;
    let sve = p.textContent + tekst.replace(/\r\n/g, '\n');
    // \r враћа на почетак реда: тако алати цртају напредак преузимања.
    sve = sve.replace(/[^\n]*\r(?=[^\n])/g, '');
    p.textContent = sve.length > 200_000 ? sve.slice(-150_000) : sve;
    if (naDnu) p.scrollTop = p.scrollHeight;
  }
  const obrisi = () => { $('izlaz-tekst').textContent = ''; };
  function zauzeto(da) {
    radi = da;
    $('prekini').hidden = !da;
    for (const id of ['posalji', 'port-osvezi']) $(id).disabled = da;
  }

  // ---- рачунар ----
  const nadjeno = nadjiNapravu().then((r) => {
    ({ naprava, instalacija } = r);
    if (naprava) arduino = napraviArduino(naprava, ispis);
    if (r.desktop) ikonica(r.desktop);
    dugmad();
    return naprava;
  });
  /** Ако се рачунар не јави ускоро, као да га нема. */
  const racunar = () => Promise.race([nadjeno, new Promise((d) => { setTimeout(d, 3000, null); })]);
  /** Мора из клика, јер отвара питање. */
  async function dozvola() {
    if (await naprava.stanje() === 'granted') return true;
    const s = await naprava.dozvoli();
    if (s === 'granted') return true;
    throw new Greska(s === 'unavailable' ? 'Приступ рачунару тренутно није могућ. Провери да ли си пријављен у Claude апликацији, па пробај поново.' : 'Без дозволе за приступ рачунару програм не може да се пошаље на плочу.');
  }

  async function alatiSpremni() {
    stanje('Проверавам алате…');
    if ((alatiRade ||= (await arduino.alati()).dobro)) return true;
    const o = await pitaj('Први пут треба инсталирати arduino-cli и STM32duino, исте алате које користи Arduino IDE. Преузима се око 400 MB, а на диску заузимају око 3 GB.', ['Одустани', 'Инсталирај']);
    if (o !== 'Инсталирај') { stanje('Алати нису инсталирани.'); return false; }
    stanje('Инсталирам алате…');
    await arduino.instaliraj();
    alatiRade = true;
    return true;
  }

  /** Заједнички оквир за све што покреће алате. */
  async function posao(radnja) {
    if (radi) return undefined;
    zauzeto(true);
    try {
      return await radnja();
    } catch (g) {
      const savet = POMOC.find(([r]) => r.test(`${g.izlaz ?? ''}\n${g.message}`))?.[1];
      if (!(g instanceof Greska)) console.error(g);
      stanje(savet ?? (g instanceof Greska ? `${g.message}${/[.!?]$/.test(g.message) ? '' : '.'}` : `Није успело: ${g.message}`), 'greska');
      return undefined;
    } finally { zauzeto(false); }
  }

  // ---- плоча и порт ----
  function dugmad() {
    const p = sada();
    const red = (id, naslov, tekst) => { $(id).replaceChildren(el('small', naslov), el('span', tekst)); };
    red('ploca', 'Плоча', p.naziv);
    const zaPort = portovi?.find((x) => x.adresa === izbor.port);
    red('port', 'Порт', izbor.port ? `${izbor.port.replace(/^\/dev\//, '')}${zaPort?.nucleo ? ' (ST-LINK)' : ''}` : 'изабери');
    const h533 = p.id === 'NUCLEO_H533RE';
    $('ploca-napomena').hidden = h533;
    $('ploca-napomena').textContent = `Модули плоча и осцилоскоп постоје само за NUCLEO-H533RE. За ${p.naziv} раде програми без њих.`;
    pamti.pisi('ploca', izbor);
  }
  function izaberi(sta) {
    Object.assign(izbor, sta);
    const { nacini } = sada().porodica;
    if (!nacini.includes(izbor.nacin)) izbor.nacin = nacini[0];
    $('nacin').replaceChildren(...nacini.map((n) => el('option', NACINI[n] ?? n, { value: n, selected: n === izbor.nacin })));
    dugmad();
  }
  const stavka = (naziv, opis, izabrana, klik) => {
    const b = el('button', naziv, { onclick: klik });
    if (opis) b.append(el('small', opis));
    b.ariaPressed = String(izabrana);
    return b;
  };
  function popuniPloce() {
    const trazi = $('ploca-trazi').value.toLowerCase().replace(/[\s_-]/g, '');
    const nadjene = SVE.filter((p) => p.kljuc.includes(trazi));
    // Плоче са којима се најчешће ради иду прве, а изабрана је увек на врху.
    const p = sada();
    const prikaz = [...(trazi ? [] : [p]), ...nadjene.filter((x) => trazi || x !== p)].slice(0, 300);
    $('ploca-spisak').replaceChildren(...prikaz.map((x) => stavka(x.naziv, x.porodica.naziv, x === p, () => { izaberi({ porodica: x.porodica.id, ploca: x.id }); popuniPloce(); })));
    if (!prikaz.length) $('ploca-spisak').append(el('p', 'Нема такве плоче.'));
    else if (nadjene.length > 300) $('ploca-spisak').append(el('p', `Још ${nadjene.length - 300}: упиши део имена.`));
  }
  function popuniPortove(poruka) {
    const s = $('port-spisak');
    if (poruka) { s.replaceChildren(...[poruka].flat()); return; }
    s.replaceChildren(...(portovi ?? []).map((p) => stavka(p.adresa, p.opis, p.adresa === izbor.port, () => { izaberi({ port: p.adresa }); popuniPortove(); })));
    if (!portovi?.length) s.append(el('p', 'Ниједан порт није нађен. Прикључи плочу USB каблом, па притисни „Освежи“.'));
  }
  async function procitajPortove() {
    portovi = await arduino.portovi();
    // Прикључена Nucleo плоча се бира сама ако изабрани порт више не постоји.
    if (!portovi.some((p) => p.adresa === izbor.port)) izbor.port = portovi.find((p) => p.nucleo)?.adresa ?? null;
    dugmad();
  }
  const osvezi = () => posao(async () => {
    popuniPortove(el('p', 'Тражим портове…'));
    try {
      await dozvola();
      if (!(alatiRade ||= (await arduino.alati()).dobro)) {
        popuniPortove([el('p', 'За списак портова треба инсталирати алате за плочу (око 400 MB).'), el('button', 'Инсталирај алате', { className: 'glavno', onclick: () => posao(async () => {
          if (await alatiSpremni()) { stanje('Алати су инсталирани.', 'dobro'); await procitajPortove(); popuniPortove(); }
        }) })]);
        $('izlaz').hidden = !$('izlaz-tekst').textContent;
        return;
      }
      await procitajPortove();
      popuniPortove();
    } catch (g) { popuniPortove(el('p', g.message)); throw g; }
  });
  async function instalirajStranicu() {
    const s = await instalacija?.state().catch(() => 'unavailable');
    if (s !== 'available' && s !== 'installed') return [];
    const otvori = s === 'installed';
    if (otvori && !instalacija.open) return [];
    return [el('button', otvori ? 'Отвори Србин++ апликацију' : 'Инсталирај Србин++ као апликацију', { className: 'glavno', onclick: async () => {
      const r = await instalacija[otvori ? 'open' : 'request']().catch(() => 'failed');
      if (r === 'failed' || r === 'unavailable') popuniPortove(el('p', 'Није успело. Пробај из менија странице у Claude апликацији.'));
      else if (r === 'installed') prikaziBezRacunara();
    } })];
  }
  const prikaziBezRacunara = async () => popuniPortove([el('p', UPUTSTVO), ...await instalirajStranicu()]);

  async function otvoriIzbor(naPort) {
    $('ploca-trazi').value = '';
    popuniPloce(); izaberi({});
    if (!$('izbor').open) $('izbor').showModal();
    if (naPort) $('port-osvezi').focus(); else $('ploca-trazi').focus();
    if (!(await racunar())) { $('port-osvezi').hidden = true; await prikaziBezRacunara(); return; }
    $('port-osvezi').hidden = false;
    if (radi) popuniPortove(); else await osvezi();
  }

  // ---- слање ----
  async function posalji() {
    if (radi) return;
    if (!(await racunar())) { await otvoriIzbor(true); return; }
    const saMonitorom = Boolean(monitor);
    await posao(async () => {
      obrisi();
      stanje('Преводим…');
      await dozvola();
      const r = await uPrevod();
      if (!r) { stanje('Програм има грешке, па није послат.', 'greska'); return; }
      if (!r.glavna) { stanje('Модул не може сам на плочу: отвори картицу са програмом који га користи.', 'greska'); return; }
      if (!(await alatiSpremni())) return;
      await prekiniMonitor();
      await procitajPortove();
      if (!izbor.port && SA_PORTOM.includes(izbor.nacin)) throw new Greska('За овај начин слања прво изабери порт.');
      stanje('Преводим C++ за плочу…');
      let gotovo;
      try {
        gotovo = await arduino.prevedi({ ime: r.fascikla, datoteke: skicaOd(r), fqbn: `${JEZGRO}:${izbor.porodica}:pnum=${izbor.ploca},upload_method=${izbor.nacin}` });
      } catch (g) {
        for (const x of greskeCpp(g.izlaz ?? '')) {
          const d = r.datoteke.find((y) => y.ime === x.ime);
          priGresci({ ...x, izvor: d?.mapa[x.red - 1] || null, modul: d?.modul ?? null });
        }
        throw g;
      }
      stanje(`Шаљем на ${sada().naziv}…`);
      await arduino.posalji(gotovo, izbor.port);
      stanje(`Послато. Програм ради на плочи ${sada().naziv}.`, 'dobro');
    });
    if (saMonitorom) await pokreniMonitor();
  }

  // ---- серијски монитор ----
  async function prekiniMonitor() {
    const m = monitor;
    monitor = null;
    $('monitor').ariaPressed = 'false'; $('monitor-red').hidden = true;
    if (m) { m.prekini(); await m.gotovo.catch(() => {}); }
  }
  async function pokreniMonitor() {
    if (!(await racunar())) { await otvoriIzbor(true); return; }
    await posao(async () => {
      await dozvola();
      if (!(await alatiSpremni())) return;
      await procitajPortove();
      if (!izbor.port) throw new Greska('Прво прикључи плочу и изабери порт.');
      obrisi();
      const brzina = $('monitor-brzina').value, { port } = izbor;
      const m = await arduino.monitor(port, brzina, ispis);
      monitor = m;
      $('monitor').ariaPressed = 'true'; $('monitor-red').hidden = false;
      stanje(`Серијски монитор: ${port}, ${brzina} бода`);
      m.gotovo.catch(() => {}).then(() => { if (monitor === m) { prekiniMonitor(); stanje('Веза са портом је прекинута.', 'greska'); } });
    });
  }
  $('monitor-brzina').replaceChildren(...[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => el('option', `${b}`, { value: b, selected: b === (pamti.citaj('brzina') ?? 115200) })));
  $('monitor-brzina').onchange = async () => { pamti.pisi('brzina', Number($('monitor-brzina').value)); if (monitor) { await prekiniMonitor(); await pokreniMonitor(); } };
  $('monitor').onclick = async () => { if (monitor) { await prekiniMonitor(); stanje('Серијски монитор је заустављен.'); } else await pokreniMonitor(); };
  $('monitor-red').onsubmit = (e) => { e.preventDefault(); monitor?.posalji(`${$('monitor-tekst').value}\n`); $('monitor-tekst').value = ''; };

  // ---- дугмад ----
  $('ploca').onclick = () => otvoriIzbor(false);
  $('port').onclick = () => otvoriIzbor(true);
  $('posalji').onclick = posalji;
  $('port-osvezi').onclick = osvezi;
  $('ploca-trazi').oninput = popuniPloce;
  $('nacin').onchange = () => izaberi({ nacin: $('nacin').value });
  $('izbor-gotovo').onclick = () => $('izbor').close();
  $('prekini').onclick = () => arduino.prekini();
  $('izlaz-zatvori').onclick = async () => { await prekiniMonitor(); $('izlaz').hidden = true; };
  izaberi({});
  return { posalji };
}

/** Икона инсталиране апликације: Лисажуова фигура са логотипа. */
function ikonica(desktop) {
  const k = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), c = k.getContext('2d');
  c.fillStyle = '#1f5878'; c.beginPath(); c.roundRect(0, 0, 256, 256, 56); c.fill();
  c.fillStyle = '#0e1f1b'; c.strokeStyle = '#f4f1e6'; c.lineWidth = 9; c.beginPath(); c.roundRect(28, 48, 200, 160, 30); c.fill(); c.stroke();
  c.strokeStyle = '#7dffc4'; c.lineWidth = 9; c.lineJoin = 'round'; c.beginPath();
  for (let i = 0; i <= 240; i++) { const t = (i / 120) * Math.PI; c.lineTo(128 + 74 * Math.sin(3 * t + 0.5), 128 + 54 * Math.sin(2 * t)); }
  c.closePath(); c.stroke();
  desktop.app.dock.setIcon(k.toDataURL('image/png')).catch(() => {});
}
