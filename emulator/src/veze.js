// Шта је на контролеру везано за коју ножицу плоче. Чита се из самог програма, а може и да се промени руком.
import { PRIKLJUCCI, ADC_KANALI } from './ploca.js';

/** Делови контролера који могу да се вежу. */
export const OSE = { 'L.x': 'леви џојстик ↔', 'L.y': 'леви џојстик ↕', 'D.x': 'десни џојстик ↔', 'D.y': 'десни џојстик ↕' };
export const DUGMAD = {
  A: 'А (Space)', B: 'Б', X: 'Х', Y: 'У',
  'L.gore': 'леви џојстик горе (W)', 'L.dole': 'леви џојстик доле (S)', 'L.levo': 'леви џојстик лево (A)', 'L.desno': 'леви џојстик десно (D)',
  'D.gore': 'десни џојстик горе (↑)', 'D.dole': 'десни џојстик доле (↓)', 'D.levo': 'десни џојстик лево (←)', 'D.desno': 'десни џојстик десно (→)',
  start: 'Старт', izbor: 'Избор', L1: 'Л1', R1: 'Д1',
};
const OSA_NOZICE = { PA0: 'L.x', PA1: 'L.y', PB1: 'D.x', PB0: 'D.y' };
const OBRNUTO = Object.fromEntries(Object.entries(PRIKLJUCCI).map(([d, n]) => [n, d]));

/** „D2“, „2“, „PB_3“, „srb::pc8“ → ножица чипа, или null. */
export function nozicaOd(t) {
  const s = t.trim().replace(/^srb::/, '').toUpperCase().replace(/^GPIO_PIN_/, '');
  if (/^\d+$/.test(s)) return PRIKLJUCCI[`D${+s}`] ?? null;
  if (s in PRIKLJUCCI) return PRIKLJUCCI[s];
  const m = s.match(/^P([A-H])_?(\d{1,2})$/);
  return m && +m[2] < 16 ? `P${m[1]}${+m[2]}` : s === 'USER_BTN' || s === 'PLAVO_DUGME' ? 'PC13' : null;
}
/** Име ножице за приказ: „D2 (PC8)“. */
export const imeNozice = (n) => (OBRNUTO[n] ? `${OBRNUTO[n]} (${n})` : n);

// ТДугме из модула плоча. дА и дБ су у играма за двоје други играч горе и доле, па иду и на десни џојстик.
const SRBIN_DUGMAD = { dgore: ['L.gore'], ddole: ['L.dole'], dlevo: ['L.levo'], ddesno: ['L.desno'], da: ['A'], db: ['B'], dstart: ['start'] };

const PO_IMENU = [
  [/(lev|left)/, 'levo'], [/(desn|right|rght)/, 'desno'], [/(gor|up(?!d)|gore)/, 'gore'], [/(dol|down|dwn)/, 'dole'],
  [/(start|pocn)/, 'start'], [/(select|izbor|mode)/, 'izbor'],
];
function dugmePoImenu(ime) {
  const i = ime.toLowerCase(), drugi = /(2|drug|desni_?igrac|p2|_b)$|^(p2|drugi)|igrac2|player2/.test(i);
  for (const [r, sta] of PO_IMENU) if (r.test(i)) return [['start', 'izbor'].includes(sta) ? sta : `${drugi ? 'D' : 'L'}.${sta}`];
  return null;
}
function osaPoImenu(ime) {
  const i = ime.toLowerCase(), m = i.match(/(?:^|_|[a-z])([xy])\d?$/)?.[1] ?? (/(vert|verti)/.test(i) ? 'y' : /(horiz)/.test(i) ? 'x' : null);
  if (!m) return null;
  return `${/(2|right|desn|_d_|^d_)/.test(i) ? 'D' : 'L'}.${m}`;
}

/**
 * Везе које се виде из текста програма.
 * @param {string} izvor C++ код (и онај који је настао из Србин++-а)
 * @returns {{ nozica, vrsta: 'dugme'|'osa', izvori: string[], pritisnuto?: 0|1 }[]}
 */
export function vezeIzKoda(izvor) {
  const t = izvor.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' '), veze = new Map();
  const dodaj = (nozica, v) => { if (nozica && nozica !== 'PC13' && !veze.has(nozica)) veze.set(nozica, { nozica, ...v }); };
  const srb = [...t.matchAll(/povezxi_dugme\(\s*(?:srb::)?(\w+)\s*,\s*([\w:]+)\s*(?:,\s*(\w+)\s*)?\)/g)].filter(([, d]) => SRBIN_DUGMAD[d]);
  const ima = new Set(srb.map(([, d]) => d)), dvoje = ima.has('dgore') && ima.has('ddole') && ima.has('da') && ima.has('db') && !ima.has('dlevo');
  for (const [, d, n, akt] of srb) dodaj(nozicaOd(n), { vrsta: 'dugme', pritisnuto: akt === 'true' ? 1 : 0, izvori: [...SRBIN_DUGMAD[d], ...(dvoje && d === 'da' ? ['D.gore'] : dvoje && d === 'db' ? ['D.dole'] : [])] });
  // Имена која је програмер дао ножицама: #define LEVO 4, const int DUGME_LEVO = D4, #define LEVO_Pin GPIO_PIN_4.
  const portovi = Object.fromEntries([...t.matchAll(/#define\s+(\w+)_GPIO_Port\s+GPIO([A-H])/g)].map(([, i, p]) => [i, p]));
  const imena = [...t.matchAll(/#define\s+(\w+)_Pin\s+GPIO_PIN_(\d+)/g)].filter(([, i]) => portovi[i]).map(([, i, b]) => [i, `P${portovi[i]}${b}`]);
  for (const m of t.matchAll(/#define[ \t]+(\w+)[ \t]+\(?([AD]?\d{1,2}|P[A-H]_?\d{1,2})\)?[ \t]*$/gm)) imena.push([m[1], nozicaOd(m[2])]);
  for (const m of t.matchAll(/\b(\w+)\s*=\s*([AD]?\d{1,2}|P[A-H]_?\d{1,2})\s*[,;]/g)) imena.push([m[1], nozicaOd(m[2])]);
  for (const [ime, n] of imena) {
    if (!n) continue;
    const kaoOsa = new RegExp(`analogRead\\(\\s*${ime}\\s*\\)`).test(t), kaoUlaz = new RegExp(`(pinMode|digitalRead)\\(\\s*${ime}\\s*[,)]`).test(t) || imena.some(([i, x]) => i === ime && x === n && portovi[ime]);
    if (kaoOsa) { const o = osaPoImenu(ime); if (o) dodaj(n, { vrsta: 'osa', izvori: [o] }); } else if (kaoUlaz) { const d = dugmePoImenu(ime); if (d) dodaj(n, { vrsta: 'dugme', pritisnuto: 0, izvori: d }); }
  }
  return [...veze.values()];
}

/**
 * Додаје ножице које програм користи, а из текста се није видело за шта служе.
 * @param veze досадашње везе  @param {string[]} mereno ножице које програм мери  @param {[string, 'gore'|'dole'|null][]} ulazi дигитални улази
 * @returns нове везе, или исти низ ако се ништа није променило
 */
export function dopuniVeze(veze, mereno, ulazi) {
  const nove = [...veze], zauzeto = (i) => nove.some((v) => v.izvori.includes(i));
  let promena = false;
  for (const nozica of mereno) {
    if (nove.some((v) => v.nozica === nozica)) continue;
    const zeli = OSA_NOZICE[nozica], osa = [zeli, ...Object.keys(OSE)].find((o) => o && !zauzeto(o));
    nove.push({ nozica, vrsta: 'osa', izvori: osa ? [osa] : [], samo: true }); promena = true;
  }
  for (const [nozica, otpornik] of ulazi) {
    const stara = nove.find((v) => v.nozica === nozica);
    if (stara) { const p = otpornik === 'dole' ? 1 : stara.pritisnuto ?? 0; if (stara.vrsta === 'dugme' && !stara.rucno && stara.pritisnuto !== p) { stara.pritisnuto = p; promena = true; } continue; }
    const dugme = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'start', 'izbor'].find((d) => !zauzeto(d));
    nove.push({ nozica, vrsta: 'dugme', pritisnuto: otpornik === 'dole' ? 1 : 0, izvori: dugme ? [dugme] : [], samo: true }); promena = true;
  }
  return promena ? nove : veze;
}
export const mozeDaMeri = (n) => n in ADC_KANALI;

/** Стање контролера → шта треба да буде на свакој ножици. */
export function naNozicama(veze, stanje, obrniY = false) {
  const nozice = [], analogno = [];
  const osa = (o) => { const [s, k] = o.split('.'), v = stanje[s][k]; return k === 'y' && obrniY ? -v : v; };
  for (const v of veze) {
    if (v.vrsta === 'osa') analogno.push([v.nozica, 0.5 + 0.5 * Math.max(-1, Math.min(1, v.izvori.reduce((z, o) => z + osa(o), 0)))]);
    else nozice.push([v.nozica, v.izvori.some((i) => pritisnuto(stanje, i)) ? v.pritisnuto ?? 0 : 2]);
  }
  return { nozice, analogno };
}
export function pritisnuto(s, i) {
  const [stap, smer] = i.split('.');
  if (!smer) return s.dugmad.has(i);
  if (stap === 'L' && s.dugmad.has(`K.${smer}`)) return true; // крст ради исто што и леви џојстик
  return { gore: s[stap].y < -0.5, dole: s[stap].y > 0.5, levo: s[stap].x < -0.5, desno: s[stap].x > 0.5 }[smer];
}
