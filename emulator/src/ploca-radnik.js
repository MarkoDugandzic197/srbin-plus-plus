// Плоча ради у посебној нити. Главна нит је сат: на сваку слику тражи да протекне одређено време плоче,
// а одавде добије шта се за то време десило.
import { napraviPlocu, PRIKLJUCCI } from './ploca.js';

const NAJVISE_MS = 40; // дуже од овога рачунање не сме да задржи слику
const NOZICE = [...new Set([...Object.values(PRIKLJUCCI), ...[...'ABC'].flatMap((l) => Array.from({ length: 16 }, (_, i) => `P${l}${i}`))])].filter((n) => !['PA13', 'PA14', 'PC13', 'PC14', 'PC15'].includes(n));

let ploca = null, serija = 0, ima = false, stoji = null, elf = null, pregled = 0, upozorenja = 0;
const ulazi = new Map(), analogno = new Map();

const spremna = fetch(new URL('jezgro.wasm', self.location.href)).then((r) => { if (!r.ok) throw new Error(`jezgro.wasm: ${r.status}`); return r.arrayBuffer(); })
  .then((b) => WebAssembly.compile(b)).then(napraviPlocu).then((p) => { ploca = p; postMessage({ tip: 'spremna' }); }).catch((g) => { postMessage({ tip: 'greska', poruka: g.message }); throw g; });

function vrati() { for (const [i, n] of ulazi) ploca.nozica(i, n); for (const [i, v] of analogno) ploca.analogno(i, v); }

function radi(us) {
  const pocetak = performance.now(), od = ploca.vreme();
  let ostalo = us;
  while (ima && !stoji && ostalo > 0) {
    const deo = Math.min(ostalo, 1000);
    const s = ploca.radi(deo);
    ostalo = us - (ploca.vreme() - od);
    if (s === 'kvar' || s === 'bkpt') stoji = s === 'kvar' ? { vrsta: 'kvar', ...ploca.kvar() } : { vrsta: 'bkpt', gde: ploca.gde() };
    else if (s === 'reset') { vrati(); postMessage({ tip: 'reset' }); break; }
    if (performance.now() - pocetak > NAJVISE_MS) break;
  }
  const doo = ploca.vreme(), uradjeno = Math.max(0, doo - od), { t, v } = ploca.izlaz();
  const p = { tip: 'uradjeno', serija, t, v, vreme: doo, uradjeno, trazeno: us, trajalo: performance.now() - pocetak, led: ploca.led(uradjeno), serijski: ploca.serijski(), zvuk: ploca.zvuk() };
  if (stoji && !stoji.javljeno) { stoji.javljeno = true; p.stoji = stoji; }
  if (pocetak - pregled > 200) {
    pregled = pocetak;
    p.mhz = ploca.mhz(); p.mereno = ploca.mereno();
    p.ulazi = NOZICE.map((n) => [n, ploca.rezim(n)]).filter(([, r]) => r.rezim === 'ulaz').map(([n, r]) => [n, r.otpornik]);
    const u = ploca.upozorenja();
    if (u.length !== upozorenja) { p.upozorenja = u.slice(upozorenja); upozorenja = u.length; }
  }
  postMessage(p, [t.buffer, v.buffer]);
}

const RADNJE = {
  ucitaj(d) { elf = d.elf; serija = d.serija; ploca.ucitaj(elf); ima = true; stoji = null; upozorenja = 0; pregled = 0; vrati(); postMessage({ tip: 'ucitano' }); },
  reset() { if (!ima) return; ploca.reset(true); stoji = null; upozorenja = 0; pregled = 0; vrati(); },
  ugasi() { ima = false; stoji = null; },
  radi(d) { radi(d.us); },
  ulazi(d) {
    for (const [i, n] of d.nozice ?? []) { ulazi.set(i, n); ploca.nozica(i, n); }
    for (const [i, v] of d.analogno ?? []) { analogno.set(i, v); ploca.analogno(i, v); }
  },
  posalji(d) { ploca.posalji(d.tekst); },
};
onmessage = async ({ data }) => {
  try { await spremna; } catch { return; }
  try { RADNJE[data.tip](data); } catch (g) { postMessage({ tip: 'greska', poruka: g.message, na: data.tip }); if (data.tip === 'radi') postMessage({ tip: 'uradjeno', serija, t: new Float64Array(), v: new Uint32Array(), vreme: 0, uradjeno: 0, trazeno: data.us, trajalo: 0, led: 0, serijski: '' }); }
};
