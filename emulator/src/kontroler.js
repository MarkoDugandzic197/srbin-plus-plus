// Контролер за игрице: два џојстика, крст и дугмад. Ради тастатуром, мишем, додиром и правим контролером.
const TASTERI = {
  KeyW: ['L', 'y', -1], KeyS: ['L', 'y', 1], KeyA: ['L', 'x', -1], KeyD: ['L', 'x', 1],
  ArrowUp: ['D', 'y', -1], ArrowDown: ['D', 'y', 1], ArrowLeft: ['D', 'x', -1], ArrowRight: ['D', 'x', 1],
  Space: ['A'], KeyE: ['B'], KeyQ: ['X'], KeyR: ['Y'], KeyZ: ['L1'], KeyC: ['R1'],
};
const HOD = 21; // колико капа џојстика може да се помери на цртежу

const stap = (id, x, y, slova) => `<g id="k-${id}" class="stap" data-stap="${id}" transform="translate(${x} ${y})">
  <circle class="lezaj" r="45"/><circle class="otvor" r="35"/>
  ${slova.map(([t, dx, dy, sm]) => `<text class="oznaka" data-smer="${sm}" x="${dx * 56}" y="${dy * 56}">${t}</text>`).join('')}
  <g class="kapa"><circle class="vrat" r="17"/><circle class="glava" r="27"/><circle class="udubljenje" r="17"/></g><circle class="hvat" r="50"/></g>`;
const dugme = (id, x, y, r, t, taster = '') => `<g class="taster" data-dugme="${id}" transform="translate(${x} ${y})"><circle class="telo" r="${r}"/><text y="1">${t}</text>${taster}</g>`;

const CRTEZ = `<svg viewBox="20 8 580 312" role="group" aria-label="Контролер">
  <path class="rame" data-dugme="L1" d="M118 62 Q122 18 160 14 L214 14 Q232 15 236 34 L236 60 Z"/><text class="na-ramenu" x="180" y="31">Л1</text>
  <path class="rame" data-dugme="R1" d="M502 62 Q498 18 460 14 L406 14 Q388 15 384 34 L384 60 Z"/><text class="na-ramenu" x="440" y="31">Д1</text>
  <path class="telo-k" d="M150 48 Q196 42 236 50 Q310 58 384 50 Q424 42 470 48 Q540 54 562 122 Q588 200 592 262 Q592 312 556 314 Q528 314 506 280 Q486 250 458 246 Q310 258 162 246 Q134 250 114 280 Q92 314 64 314 Q28 312 28 262 Q32 200 58 122 Q80 54 150 48 Z"/>
  <path class="odsjaj-k" d="M150 54 Q196 48 236 56 Q310 64 384 56 Q424 48 470 54 Q530 60 553 118"/>
  ${stap('L', 152, 122, [['W', 0, -1, 'gore'], ['S', 0, 1, 'dole'], ['A', -1, 0, 'levo'], ['D', 1, 0, 'desno']])}
  ${stap('D', 388, 180, [['↑', 0, -1, 'gore'], ['↓', 0, 1, 'dole'], ['←', -1, 0, 'levo'], ['→', 1, 0, 'desno']])}
  <g class="krst" transform="translate(232 186)"><path class="osnova" d="M-11 -34 h22 v23 h23 v22 h-23 v23 h-22 v-23 h-23 v-22 h23 Z"/>
    ${[['gore', 0, -22, 0], ['desno', 22, 0, 90], ['dole', 0, 22, 180], ['levo', -22, 0, 270]].map(([s, x, y, u]) => `<g class="taster krak" data-dugme="K.${s}" transform="translate(${x} ${y})"><rect class="telo" x="-11" y="-11" width="22" height="22" rx="3"/><path class="strelica" d="M0 -6 L6 5 L-6 5 Z" transform="rotate(${u})"/></g>`).join('')}</g>
  <g class="taster malo" data-dugme="izbor" transform="translate(278 112)"><rect class="telo" x="-15" y="-8" width="30" height="16" rx="8"/><text class="ispod" y="25">Избор</text></g>
  <g class="taster malo" data-dugme="start" transform="translate(342 112)"><rect class="telo" x="-15" y="-8" width="30" height="16" rx="8"/><text class="ispod" y="25">Старт</text></g>
  ${dugme('Y', 480, 84, 18, 'У', '<text class="taster-ime" x="31" y="-8">R</text>')}
  ${dugme('X', 442, 121, 18, 'Х', '<text class="taster-ime" x="-29" y="-4">Q</text>')}
  ${dugme('B', 518, 121, 18, 'Б', '<text class="taster-ime" x="29" y="2">E</text>')}
  ${dugme('A', 480, 158, 21, 'А', '<g class="space"><rect x="27" y="9" width="56" height="22" rx="5"/><text x="55" y="21">Space</text></g>')}
</svg>`;

/** @param mesto елемент у који се црта  @param priPromeni зове се кад се било шта помери */
export function napraviKontroler(mesto, priPromeni) {
  mesto.innerHTML = CRTEZ;
  const svg = mesto.firstElementChild;
  const stanje = { L: { x: 0, y: 0 }, D: { x: 0, y: 0 }, dugmad: new Set() };
  const drzani = new Set(), prsti = new Map(), vuce = { L: null, D: null }, pravi = { L: [0, 0], D: [0, 0], dugmad: new Set() };
  let kapaL = svg.querySelector('#k-L .kapa'), kapaD = svg.querySelector('#k-D .kapa'), bio = '';

  const tacka = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
  const sredine = { L: [152, 122], D: [388, 180] };

  svg.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('[data-stap]'), d = e.target.closest('[data-dugme]');
    if (!s && !d) return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId);
    if (s) { prsti.set(e.pointerId, { stap: s.dataset.stap }); povuci(e); } else prsti.set(e.pointerId, { dugme: d.dataset.dugme });
  });
  const povuci = (e) => {
    const p = prsti.get(e.pointerId);
    if (!p?.stap) return;
    const [x, y] = tacka(e), [sx, sy] = sredine[p.stap], dx = (x - sx) / 34, dy = (y - sy) / 34, r = Math.max(1, Math.hypot(dx, dy));
    vuce[p.stap] = [dx / r, dy / r];
  };
  svg.addEventListener('pointermove', povuci);
  const pusti = (e) => { const p = prsti.get(e.pointerId); if (p?.stap) vuce[p.stap] = null; prsti.delete(e.pointerId); };
  svg.addEventListener('pointerup', pusti); svg.addEventListener('pointercancel', pusti);
  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  function praviKontroler() {
    pravi.L = [0, 0]; pravi.D = [0, 0]; pravi.dugmad.clear();
    let g = null;
    try { g = [...(navigator.getGamepads?.() ?? [])].find((x) => x?.connected); } catch { /* страница не сме да чита контролер */ }
    if (!g) return;
    const o = (i) => { const v = g.axes[i] ?? 0; return Math.abs(v) < 0.12 ? 0 : v; };
    pravi.L = [o(0), o(1)]; pravi.D = [o(2), o(3)];
    ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L1', 'R1', 'izbor', 'start', , , 'K.gore', 'K.dole', 'K.levo', 'K.desno'].forEach((d, i) => { if (d && g.buttons[i]?.pressed) pravi.dugmad.add(d); });
  }

  return {
    stanje,
    /** @returns да ли тастер припада контролеру */
    taster(kod, dole) {
      if (!(kod in TASTERI)) return false;
      if (dole) drzani.add(kod); else drzani.delete(kod);
      return true;
    },
    pusti() { drzani.clear(); },
    /** Једном по слици: помера џојстике ка траженом положају и јавља промену. */
    osvezi(dt) {
      praviKontroler();
      for (const s of ['L', 'D']) {
        let cilj = vuce[s];
        if (!cilj) {
          cilj = [...pravi[s]];
          for (const k of drzani) if (TASTERI[k][0] === s) cilj[TASTERI[k][1] === 'x' ? 0 : 1] += TASTERI[k][2];
        }
        const brzo = 1 - Math.exp(-dt / 22);
        for (const [i, o] of ['x', 'y'].entries()) {
          const c = Math.max(-1, Math.min(1, cilj[i])), v = stanje[s][o] + (c - stanje[s][o]) * brzo;
          stanje[s][o] = Math.abs(c - v) < 0.01 ? c : v;
        }
      }
      stanje.dugmad.clear();
      for (const k of drzani) if (TASTERI[k].length === 1) stanje.dugmad.add(TASTERI[k][0]);
      for (const p of prsti.values()) if (p.dugme) stanje.dugmad.add(p.dugme);
      for (const d of pravi.dugmad) stanje.dugmad.add(d);
      const sad = JSON.stringify([stanje.L, stanje.D, [...stanje.dugmad]]);
      if (sad === bio) return;
      bio = sad;
      for (const [k, s] of [[kapaL, stanje.L], [kapaD, stanje.D]]) { const r = Math.max(1, Math.hypot(s.x, s.y)); k.setAttribute('transform', `translate(${(s.x / r * HOD).toFixed(1)} ${(s.y / r * HOD).toFixed(1)})`); }
      for (const el of svg.querySelectorAll('[data-dugme]')) el.classList.toggle('dole', stanje.dugmad.has(el.dataset.dugme));
      for (const el of svg.querySelectorAll('[data-smer]')) { const s = stanje[el.closest('[data-stap]').dataset.stap]; el.classList.toggle('dole', { gore: s.y < -0.5, dole: s.y > 0.5, levo: s.x < -0.5, desno: s.x > 0.5 }[el.dataset.smer]); }
      priPromeni(stanje);
    },
    /** Истиче делове које програм користи; остали су бледи. @param {Set<string>|null} izvori */
    koristi(izvori) {
      const ima = (d) => !izvori || izvori.has(d);
      for (const el of svg.querySelectorAll('[data-dugme]')) { const d = el.dataset.dugme; el.classList.toggle('visak', !ima(d) && !(d.startsWith('K.') && ima(`L.${d.slice(2)}`))); }
      for (const s of ['L', 'D']) svg.querySelector(`#k-${s}`).classList.toggle('visak', Boolean(izvori) && ![...izvori].some((i) => i.startsWith(`${s}.`)));
    },
  };
}

/** Цртеж плоче: плаво дугме (B1), ресет (B2) и зелена диода LD2. */
export function napraviPlocicu(mesto, { plavo, reset }) {
  const rupe = (x, y, n, korak, kolona = 1) => Array.from({ length: n * kolona }, (_, i) => `<circle cx="${x + (i % kolona) * 5}" cy="${y + Math.floor(i / kolona) * korak}" r="1.25"/>`).join('');
  mesto.innerHTML = `<svg viewBox="0 0 170 218" role="group" aria-label="Плоча NUCLEO-H533RE">
  <path class="pcb" d="M10 4 H160 Q166 4 166 10 V208 Q166 214 160 214 H10 Q4 214 4 208 V10 Q4 4 10 4 Z"/>
  <path class="rez" d="M4 46 H166"/>
  <rect class="metal" x="69" y="0" width="32" height="20" rx="2"/><rect class="cip" x="77" y="25" width="16" height="16" rx="1.5"/>
  <g class="igle"><rect x="9" y="84" width="11" height="120" rx="1"/><rect x="150" y="84" width="11" height="120" rx="1"/>${rupe(12, 88, 23, 5, 2)}${rupe(153, 88, 23, 5, 2)}</g>
  <g class="zenski"><rect x="27" y="98" width="8" height="46" rx="1"/><rect x="27" y="150" width="8" height="35" rx="1"/><rect x="135" y="88" width="8" height="56" rx="1"/><rect x="135" y="150" width="8" height="46" rx="1"/></g>
  <g transform="translate(85 140)"><rect class="cip" x="-21" y="-21" width="42" height="42" rx="2" transform="rotate(0)"/><circle class="tacka" cx="-15" cy="-15" r="1.8"/></g>
  <text class="natpis" x="85" y="180">NUCLEO</text><text class="natpis" x="85" y="196">H533RE</text>
  <g id="ld2" transform="translate(56 104)"><circle class="sjaj" r="13"/><rect class="dioda" x="-4" y="-2.6" width="8" height="5.2" rx="1"/><text class="natpis" x="24" y="0">LD2</text></g>
  <g class="taster dugme-b1" id="b1" role="button" tabindex="0" aria-label="Плаво дугме B1"><rect class="kuciste-d" x="35" y="70" width="20" height="18" rx="2"/><circle class="telo" cx="45" cy="79" r="6.6"/><text class="natpis" x="45" y="58">B1</text><rect class="hvat" x="22" y="48" width="46" height="46"/></g>
  <g class="taster dugme-b2" id="b2" role="button" tabindex="0" aria-label="Ресет B2"><rect class="kuciste-d" x="115" y="70" width="20" height="18" rx="2"/><circle class="telo" cx="125" cy="79" r="6.6"/><text class="natpis" x="125" y="58">ресет</text><rect class="hvat" x="102" y="48" width="46" height="46"/></g>
</svg>`;
  const b1 = mesto.querySelector('#b1'), b2 = mesto.querySelector('#b2'), sjaj = mesto.querySelector('.sjaj'), dioda = mesto.querySelector('.dioda');
  let dole = false;
  const pritisni = (da) => { if (da === dole) return; dole = da; b1.classList.toggle('dole', da); plavo(da); };
  b1.addEventListener('pointerdown', (e) => { e.preventDefault(); b1.setPointerCapture(e.pointerId); pritisni(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b1.addEventListener(t, () => pritisni(false));
  b1.addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat) { e.preventDefault(); e.stopPropagation(); pritisni(true); } });
  b1.addEventListener('keyup', (e) => { if (e.code === 'Enter') pritisni(false); });
  b2.addEventListener('click', reset);
  b2.addEventListener('keydown', (e) => { if (e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); reset(); } });
  return {
    plavo: pritisni,
    led(v) { const j = Math.sqrt(v); sjaj.style.opacity = j * 0.75; dioda.style.setProperty('--j', j.toFixed(3)); },
  };
}
