// Окретно дугме као на предњој плочи уређаја: вуче се мишем или прстом, ради точкић и тастатура.

/**
 * @param {object} o { ime, najmanje, najvise, korak, vrednost, pocetna, log, ispis(v), promena(v), stepeni }
 *   stepeni: низ вредности уместо распона
 */
export function okretnoDugme(o) {
  const el = document.createElement('div'); el.className = 'okretno';
  const naziv = document.createElement('span'), brojcanik = document.createElement('div'), vrednostEl = document.createElement('output');
  naziv.className = 'naziv'; naziv.textContent = o.ime;
  brojcanik.className = 'brojcanik'; brojcanik.tabIndex = 0; brojcanik.role = 'slider'; brojcanik.ariaLabel = o.opis ?? o.ime;
  brojcanik.title = `${o.opis ?? o.ime}. Вуци горе-доле или окрећи точкић. Двоклик враћа почетну вредност.`;
  brojcanik.innerHTML = '<i></i>';
  el.append(naziv, brojcanik, vrednostEl);
  const s = o.stepeni, uDeo = (v) => (s ? s.indexOf(v) / (s.length - 1) : o.log ? Math.log(v / o.najmanje) / Math.log(o.najvise / o.najmanje) : (v - o.najmanje) / (o.najvise - o.najmanje));
  const izDela = (d) => {
    d = Math.max(0, Math.min(1, d));
    if (s) return s[Math.round(d * (s.length - 1))];
    const v = o.log ? o.najmanje * (o.najvise / o.najmanje) ** d : o.najmanje + d * (o.najvise - o.najmanje);
    return o.log ? +v.toPrecision(3) : Math.round(v / o.korak) * o.korak;
  };
  let v = o.vrednost, deo = uDeo(v);
  const prikazi = () => {
    brojcanik.style.setProperty('--ugao', `${-135 + 270 * uDeo(v)}deg`);
    vrednostEl.textContent = o.ispis(v); brojcanik.ariaValueText = `${o.ispis(v)}`;
    brojcanik.ariaValueMin = '0'; brojcanik.ariaValueMax = '100'; brojcanik.ariaValueNow = String(Math.round(uDeo(v) * 100));
  };
  const na = (d, javi = true) => { deo = Math.max(0, Math.min(1, d)); const nova = izDela(deo); if (nova !== v) { v = nova; prikazi(); if (javi) o.promena(v); } };
  const korak = s ? 1 / (s.length - 1) : o.log ? 1 / 50 : Math.max(o.korak / (o.najvise - o.najmanje), 0.02);
  let vuca = null;
  brojcanik.addEventListener('pointerdown', (e) => { e.preventDefault(); brojcanik.setPointerCapture(e.pointerId); vuca = { y: e.clientY, x: e.clientX, d: deo }; brojcanik.classList.add('vuce'); });
  brojcanik.addEventListener('pointermove', (e) => { if (vuca) na(vuca.d + ((vuca.y - e.clientY) + (e.clientX - vuca.x)) / (s ? Math.min(180, s.length * 14) : 180)); });
  for (const t of ['pointerup', 'pointercancel']) brojcanik.addEventListener(t, () => { vuca = null; deo = uDeo(v); brojcanik.classList.remove('vuce'); });
  brojcanik.addEventListener('wheel', (e) => { e.preventDefault(); na(uDeo(v) - Math.sign(e.deltaY) * korak); }, { passive: false });
  brojcanik.addEventListener('dblclick', () => na(uDeo(o.pocetna)));
  brojcanik.addEventListener('keydown', (e) => {
    const k = { ArrowUp: korak, ArrowRight: korak, ArrowDown: -korak, ArrowLeft: -korak, PageUp: korak * 5, PageDown: -korak * 5 }[e.key];
    if (k) na(uDeo(v) + k); else if (e.key === 'Home') na(0); else if (e.key === 'End') na(1); else return;
    e.preventDefault(); e.stopPropagation();
  });
  prikazi();
  return { el, postavi(nova) { v = nova; deo = uDeo(v); prikazi(); } };
}
