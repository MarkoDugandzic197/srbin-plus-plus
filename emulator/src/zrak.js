// Пут електронског млаза: од нивоа на DAC излазима до дужи на екрану, у подеоцима мреже.
// Не зна ништа о цртању, па може да се проверава и без прегледача.

export const VOLTI = 3.3, SREDINA = VOLTI / 2;
const TAU_DAC = 0.35;               // колико брзо се смирује излаз DAC-а, у µs
const TAU_AC = 1e5;                 // раздвајање једносмерног дела, у µs
const KORACI = [0.25, 0.6, 1.1, 1.9, 3.2, 4.8, 7]; // на овим местима се крива смиривања дели на дужи
const PO = 5;                       // бројева по дужи: x0, y0, x1, y1, трајање у µs

/** Подешавања која утичу на пут млаза. V/под и s/под су као на правом осцилоскопу. */
export const SIGNAL = {
  rezim: 'xy',                                    // xy или yt
  x: { volti: 0.3, polozaj: 0, veza: 'dc', obrni: false },
  y: { volti: 0.3, polozaj: 0, veza: 'dc', obrni: false },
  kanali: 'oba',                                  // за yt: x, y или oba
  vreme: 1000,                                    // µs по подеоку
  okidac: { izvor: 'x', nivo: SREDINA, ivica: 'rast', nacin: 'auto' },
  opseg: 20,                                      // MHz
  sum: 0.15,                                      // 0 до 1
};

export function napraviZrak() {
  let niz = new Float32Array(PO * 4096), n = 0;
  let cx = 0, cy = 0, ax = 0, ay = 0, t0 = 0;     // шта DAC тражи, докле је напон стигао, и када
  let bx = 0, by = 0;                             // једносмерни део сваког канала
  let px = NaN, py = NaN;                         // где је млаз сада
  let potez = null, kraj = 0, pre = NaN;          // временска база: почетак потеза, крај прошлог, прошли напон извора
  let gx = [0, 0], gy = [0, 0];
  const opseg = { od: 0, x: [4095, 0], y: [4095, 0], pre: null };

  const duz = (x0, y0, x1, y1, dt) => {
    if (n + PO > niz.length) { if (niz.length > PO * 6e5) return; const v = new Float32Array(niz.length * 2); v.set(niz); niz = v; }
    niz[n] = x0; niz[n + 1] = y0; niz[n + 2] = x1; niz[n + 3] = y1; niz[n + 4] = dt; n += PO;
  };
  /** Напон у подеоке од средине екрана. */
  const naEkran = (v, b, k) => {
    const d = k.veza === 'gnd' ? -SREDINA : k.veza === 'ac' ? v - b : v - SREDINA;
    return (k.obrni ? -d : d) / k.volti + k.polozaj;
  };
  const slucajno = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;

  /** Један комад времена у којем се напон мења од (x0, y0) до (x1, y1). */
  function komad(p, ta, dt, x0, y0, x1, y1) {
    const s = p.sum * 0.02;
    if (p.rezim === 'xy') {
      const x = naEkran(x1, bx, p.x) + slucajno() * s, y = naEkran(y1, by, p.y) + slucajno() * s;
      if (Number.isNaN(px)) { px = x; py = y; }
      duz(px, py, x, y, dt);
      px = x; py = y;
      return;
    }
    const { okidac: o } = p, izvorX = o.izvor === 'x', sirina = p.vreme * p.podeokaX;
    const od = izvorX ? x0 : y0, doo = izvorX ? x1 : y1;
    const prelaz = o.ivica === 'rast' ? (Number.isNaN(pre) ? od : pre) < o.nivo && doo >= o.nivo : (Number.isNaN(pre) ? od : pre) > o.nivo && doo <= o.nivo;
    pre = doo;
    let a = 0;
    const cekanje = Math.max(25000, sirina * 0.2); // „auto“ пушта потез и кад окидача нема
    for (let krug = 0; krug < 2000 && a < dt; krug++) {
      if (potez === null) {
        if (prelaz && a === 0) potez = ta;
        else if (o.nacin === 'auto') { const kad = Math.max(ta + a, kraj + cekanje); if (kad >= ta + dt) return; a = kad - ta; potez = kad; } else return;
        gx = [NaN, NaN]; gy = [NaN, NaN];
      }
      const b = Math.min(dt, potez + sirina - ta);
      if (b > a) {
        const vx = (ta + a - potez) / p.vreme - p.podeokaX / 2, vx1 = (ta + b - potez) / p.vreme - p.podeokaX / 2;
        const oba = p.kanali === 'oba';
        for (const [koji, v1, bb, k, g] of [['x', x1, bx, p.x, gx], ['y', y1, by, p.y, gy]]) {
          if (!oba && p.kanali !== koji) continue;
          const y = naEkran(v1, bb, k) + slucajno() * s;
          duz(Number.isNaN(g[0]) ? vx : g[0], Number.isNaN(g[1]) ? y : g[1], vx1, y, oba ? (b - a) / 2 : b - a);
          g[0] = vx1; g[1] = y;
        }
        a = b;
      }
      if (ta + b >= potez + sirina - 1e-9) { potez = null; kraj = ta + b; a = b; }
    }
  }

  /** Протекло је dt µs без промене на DAC-у. */
  function traje(p, dt) {
    if (!(dt > 0)) return;
    const tauO = 0.35 / 2.2 / p.opseg, tau = Math.hypot(TAU_DAC, tauO);
    const put = Math.abs(cx - ax) / p.x.volti + Math.abs(cy - ay) / p.y.volti;
    const kAc = 1 - Math.exp(-dt / TAU_AC);
    bx += (cx - bx) * kAc; by += (cy - by) * kAc;
    let pr = 0, x0 = ax, y0 = ay;
    if (put > 0.03) {
      for (const k of KORACI) {
        const s = k * tau;
        if (s >= dt) break;
        const e = Math.exp(-k), x1 = cx + (ax - cx) * e, y1 = cy + (ay - cy) * e;
        komad(p, t0 + pr, s - pr, x0, y0, x1, y1);
        pr = s; x0 = x1; y0 = y1;
      }
    }
    const e = Math.exp(-dt / tau), x1 = cx + (ax - cx) * e, y1 = cy + (ay - cy) * e;
    komad(p, t0 + pr, dt - pr, x0, y0, x1, y1);
    ax = x1; ay = y1; t0 += dt;
  }

  return {
    /** Нове промене DAC-а. t у µs, v: X у нижих 12 бита, Y у следећих 12; doVremena је садашњи тренутак плоче. */
    dodaj(t, v, doVremena, p) {
      if (doVremena < t0 || t0 === 0) { t0 = Math.min(doVremena, t[0] ?? doVremena); potez = null; kraj = t0; pre = NaN; }
      for (let i = 0; i < t.length; i++) {
        traje(p, t[i] - t0);
        const x = v[i] & 4095, y = v[i] >>> 12 & 4095;
        cx = x * VOLTI / 4095; cy = y * VOLTI / 4095;
        if (x < opseg.x[0]) opseg.x[0] = x; if (x > opseg.x[1]) opseg.x[1] = x;
        if (y < opseg.y[0]) opseg.y[0] = y; if (y > opseg.y[1]) opseg.y[1] = y;
      }
      traje(p, doVremena - t0);
      if (t0 - opseg.od > 150000 || t0 < opseg.od) { opseg.pre = { x: [...opseg.x], y: [...opseg.y] }; opseg.x = [4095, 0]; opseg.y = [4095, 0]; opseg.od = t0; }
    },
    /** Млаз стоји где је, нпр. кад плоча нема програм. */
    stoji(dt, p) { traje(p, dt); },
    /** Плоча је угашена или ресетована: DAC даје 0 V. */
    ugasi() { cx = cy = 0; px = py = NaN; potez = null; pre = NaN; t0 = 0; opseg.pre = null; opseg.x = [4095, 0]; opseg.y = [4095, 0]; opseg.od = 0; },
    /** Дужи од прошлог позива, по пет бројева. */
    uzmi() { const r = niz.subarray(0, n); n = 0; return r; },
    /** Најмањи и највећи напон на каналима у последњих 0,15 до 0,3 s, или null. */
    opseg() {
      const o = opseg.pre ?? opseg, spoji = (k) => [Math.min(o[k][0], opseg[k][0]) * VOLTI / 4095, Math.max(o[k][1], opseg[k][1]) * VOLTI / 4095];
      return o.x[1] >= o.x[0] ? { x: spoji('x'), y: spoji('y') } : null;
    },
    napon: () => [cx, cy],
  };
}
export const BROJEVA_PO_DUZI = PO;
