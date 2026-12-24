// Чита ELF датотеку: шта иде у флеш, где су функције и којим редовима кода припадају.

/** Враћа `{ delovi: [{ adresa, bajtovi }], simboli: [{ ime, adresa, duzina }] }`. */
export function procitajElf(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), t = new TextDecoder();
  if (v.getUint32(0) !== 0x7F454C46) throw new Error('Ово није ELF датотека.');
  if (v.getUint16(18, true) !== 40) throw new Error('Овај ELF није преведен за ARM.');
  const delovi = [], ph = v.getUint32(28, true), sh = v.getUint32(32, true);
  for (let i = 0; i < v.getUint16(44, true); i++) {
    const p = ph + i * v.getUint16(42, true), n = v.getUint32(p + 16, true);
    if (v.getUint32(p, true) !== 1 || !n) continue;
    const od = v.getUint32(p + 4, true), adresa = v.getUint32(p + 12, true);
    if (adresa >= 0x08000000 && adresa + n <= 0x08080000) delovi.push({ adresa, bajtovi: b.subarray(od, od + n) });  // остало су нуле за RAM
  }
  const sekcije = [];
  for (let i = 0; i < v.getUint16(48, true); i++) {
    const s = sh + i * v.getUint16(46, true);
    sekcije.push({ vrsta: v.getUint32(s + 4, true), od: v.getUint32(s + 16, true), duz: v.getUint32(s + 20, true), veza: v.getUint32(s + 24, true) });
  }
  const simboli = [];
  for (const s of sekcije.filter(x => x.vrsta === 2)) {
    const imena = sekcije[s.veza].od;
    for (let p = s.od; p < s.od + s.duz; p += 16) {
      if ((b[p + 12] & 15) !== 2) continue;
      let k = imena + v.getUint32(p, true); const o = k;
      while (b[k]) k++;
      simboli.push({ ime: t.decode(b.subarray(o, k)), adresa: v.getUint32(p + 4, true) & ~1, duzina: v.getUint32(p + 8, true) });
    }
  }
  simboli.sort((x, y) => x.adresa - y.adresa);
  return { delovi, simboli };
}

/** Функција у којој је дата адреса, или null. */
export function funkcijaNa(simboli, adresa) {
  let l = 0, d = simboli.length;
  while (l < d) { const s = (l + d) >> 1; if (simboli[s].adresa <= adresa) l = s + 1; else d = s; }
  for (let i = l - 1; i >= 0 && i > l - 8; i--) if (adresa < simboli[i].adresa + Math.max(simboli[i].duzina, 2)) return simboli[i];
  return null;
}
