// Мали ZIP, без сабијања: преузимање у оквиру странице дозвољава .zip, а не .ino и .cpp.
const TABLICA = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = TABLICA[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param datoteke путања → текст @returns {Uint8Array} */
export function napraviZip(datoteke, kad = new Date()) {
  const vreme = (kad.getHours() << 11) | (kad.getMinutes() << 5) | (kad.getSeconds() >> 1);
  const datum = ((kad.getFullYear() - 1980) << 9) | ((kad.getMonth() + 1) << 5) | kad.getDate();
  const delovi = [], spisak = [];
  let mesto = 0;
  // Заједнички део локалног и главног заглавља; бит 11 значи да су имена у UTF-8.
  const zaglavlje = (v, ime, b, crc, dodatak) => {
    const z = new DataView(new ArrayBuffer(dodatak ? 46 : 30));
    let o = 0;
    const p2 = (x) => { z.setUint16(o, x, true); o += 2; }, p4 = (x) => { z.setUint32(o, x, true); o += 4; };
    p4(v); if (dodatak) p2(20);
    p2(20); p2(0x800); p2(0); p2(vreme); p2(datum); p4(crc); p4(b.length); p4(b.length); p2(ime.length); p2(0);
    if (dodatak) { p2(0); p2(0); p2(0); p4(0); p4(mesto); }
    return new Uint8Array(z.buffer);
  };
  for (const [putanja, tekst] of Object.entries(datoteke)) {
    const ime = new TextEncoder().encode(putanja), b = new TextEncoder().encode(tekst), crc = crc32(b);
    spisak.push(zaglavlje(0x02014b50, ime, b, crc, true), ime);
    const z = zaglavlje(0x04034b50, ime, b, crc, false);
    delovi.push(z, ime, b);
    mesto += z.length + ime.length + b.length;
  }
  const n = Object.keys(datoteke).length, velicina = spisak.reduce((s, x) => s + x.length, 0);
  const kraj = new DataView(new ArrayBuffer(22));
  kraj.setUint32(0, 0x06054b50, true); kraj.setUint16(8, n, true); kraj.setUint16(10, n, true);
  kraj.setUint32(12, velicina, true); kraj.setUint32(16, mesto, true);
  const sve = [...delovi, ...spisak, new Uint8Array(kraj.buffer)];
  const izlaz = new Uint8Array(sve.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of sve) { izlaz.set(x, o); o += x.length; }
  return izlaz;
}
