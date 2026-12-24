// Преводилац је написан у Python-у (фасцикла prevodilac). Овде га покреће MicroPython,
// преведен у WebAssembly, па ради и у прегледачу, без инсталације и без интернета.

const PYSTEK = 64 * 1024;          // места за Python позиве, у речима
const STEK = 8 * 1024 * 1024;

/** MicroPython дозвољава само стотинак угнежђених позива, јер му је стек од 128 KB уграђен при
    превођењу. Дубоко угнежђен програм тражи више, па му дајемо нови стек, а ове три функције
    омогућавају да се до њега дође. Ради само са издањем 1.29.0-6 из package.json. */
export function zakrpi(mjs) {
  const zamene = [
    ['Module.stringToUTF8=stringToUTF8,', 'Module.stringToUTF8=stringToUTF8,Module.stackRestore=stackRestore,Module.getValue=getValue,'],
    ['let Module={locateFile:', 'let Module={instantiateWasm:options.instantiateWasm,locateFile:'],
    // Покретање из командне линије овде не треба, а тражи делове Node-а.
    ['process.argv.length>1){const path=await(import("path")),url=await(import("url")),', '!1){const path=null,url=null,'],
    ['const fs=await(import("fs"));', 'const fs=null;'],
  ];
  for (const [staro, novo] of zamene) {
    if (mjs.split(staro).length !== 2) throw new Error(`MicroPython је промењен: нема „${staro}“.`);
    mjs = mjs.replace(staro, () => novo);
  }
  return mjs;
}

function povecajStek(M) {
  const w = (i) => M.getValue(i * 4, 'i32') >>> 0;
  // Стање интерпретатора: врх стека, граница од 32 KB, па почетак, крај и врх Python стека.
  let i = 1;
  while (i < 200000 && !(w(i) === 32768 && w(i + 2) - w(i + 1) === PYSTEK * 4 && w(i + 3) === w(i + 1))) i++;
  if (i === 200000) throw new Error('Стек MicroPython-а није нађен.');
  const vrh = (M._malloc(STEK) + STEK) & ~15;
  M.setValue((i - 1) * 4, vrh, 'i32');
  M.setValue(i * 4, STEK - 65536, 'i32');
  M.stackRestore(vrh);
}

const POKRETAC = `
import sys, json
sys.path.append('/lib')
from prevodilac import prevedi
def prevedi_json(ulaz):
    u = json.loads(ulaz)
    return json.dumps(prevedi(u['tekst'], u['cilj'], u['moduli']))
`;

/** @param izvori име .py датотеке → њен текст */
export async function pokreniPrevodilac(loadMicroPython, wasm, izvori) {
  const mp = await loadMicroPython({
    heapsize: 48 * 1024 * 1024, pystack: PYSTEK, url: 'micropython.wasm',
    instantiateWasm: (uvoz, gotovo) => { WebAssembly.instantiate(wasm, uvoz).then((r) => gotovo(r.instance)); },
  });
  povecajStek(mp._module);
  mp.FS.mkdirTree('/lib/prevodilac');
  for (const [ime, tekst] of Object.entries(izvori)) mp.FS.writeFile(`/lib/prevodilac/${ime}`, tekst);
  mp.runPython(POKRETAC);
  const f = mp.globals.get('prevedi_json');
  return (tekst, cilj, moduli) => {
    try {
      return JSON.parse(f(JSON.stringify({ tekst, cilj, moduli })));
    } catch (g) {
      if (g instanceof RangeError || /recursion|RuntimeError/.test(`${g.type} ${g.message}`)) {
        return { uredu: false, naziv: null, glavna: null, datoteke: [],
          greske: [{ od: 0, do: 1, red: 1, kolona: 1, modul: null, poruka: 'Програм има превише угнежђених наредби или заграда.' }] };
      }
      throw g;
    }
  };
}
