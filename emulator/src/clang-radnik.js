// Преводилац за C и C++ (Clang) у посебној нити. Његове датотеке су велике, па стижу сабијене, уз приказ напретка.
import { createSession, setAssetLoader } from 'srbin:clang';
import { napravi } from './gradnja.js';

/* global DATOTEKE */ // { име које тражи Clang: { put, bajtova, sabijeno } }, уписује izgradi.js
const ukupno = Object.values(DATOTEKE).reduce((z, d) => z + d.bajtova, 0);
let stiglo = 0, javljeno = 0;

async function dovuci(ime) {
  const d = DATOTEKE[ime];
  if (!d) return undefined;
  const r = await fetch(new URL(d.put, self.location.href));
  if (!r.ok) throw new Error(`датотека ${d.put} није стигла (${r.status}). Ако је страница отворена преко јавне везе, сајт је не даје гостима. Тада емулатор може да се покрене са рачунара: github.com/MarkoDugandzic197/srbin-plus-plus, фасцикла emulator.`);
  const broj = new TransformStream({ transform(deo, k) {
    stiglo += deo.byteLength;
    if (performance.now() - javljeno > 60) { javljeno = performance.now(); postMessage({ tip: 'napredak', stiglo: Math.min(stiglo, ukupno), ukupno }); }
    k.enqueue(deo);
  } });
  let tok = r.body.pipeThrough(broj);
  if (d.sabijeno) {
    // Неки сервери сами распакују .gz, па се гледају прва два бајта.
    const citac = tok.getReader(), prvi = await citac.read(), sabijeno = prvi.value?.[0] === 0x1f && prvi.value?.[1] === 0x8b;
    tok = new ReadableStream({ start(k) { if (prvi.value) k.enqueue(prvi.value); }, async pull(k) { const x = await citac.read(); if (x.done) k.close(); else k.enqueue(x.value); } });
    if (sabijeno) tok = tok.pipeThrough(new DecompressionStream('gzip'));
  }
  return new Response(tok, { headers: { 'content-type': ime.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } });
}
setAssetLoader(dovuci);

let sesija = null, red = Promise.resolve();
/** Прво превођење учита преводилац; „pripremi“ то уради унапред. */
async function spremi() {
  if (sesija) return sesija;
  const s = createSession();
  await s.run(['clang', '--version'], { stdout() {}, stderr() {} });
  await s.writeFile('proba.c', 'int x;');
  sesija = s;
  postMessage({ tip: 'spreman' });
  return s;
}
onmessage = ({ data }) => {
  red = red.then(async () => {
    try {
      const s = await spremi();
      if (data.tip !== 'napravi') return;
      const r = await napravi(s, data.cilj, data.datoteke, (sta) => postMessage({ tip: 'korak', id: data.id, sta }));
      postMessage({ tip: 'napravljeno', id: data.id, ...r });
    } catch (g) { sesija = null; stiglo = 0; postMessage({ tip: 'greska', id: data.id, poruka: g.message }); }
  });
};
