// Прави paket/: све што преводилац у прегледачу треба да би направио програм за NUCLEO-H533RE.
//
//   node alati/pripremi.js <фасцикла са изворима>
//
// Фасцикла садржи распаковано (адресе су у LICENCE.txt):
//   stm32/     језгро STM32duino 3.1.0            cmsis/   CMSIS 6.2.0 (Core/Include унутра)
//   bsp/       stm32h5xx-nucleo-bsp                 newlib/  ATfE-newlib-overlay 21.1.1
// Clang је из npm пакета microbit-clang-wasm. Библиотеке преводи исти Clang који после ради у страници.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ZASTAVICE, UKLJUCI, VARIJANTE, tar, raspakuj } from '../src/pravila.js';
import { zakrpiClang } from '../src/zakrpe.js';

const ovde = path.dirname(fileURLToPath(import.meta.url)), emulator = path.join(ovde, '..');
const CLANG = path.join(emulator, 'node_modules/microbit-clang-wasm/gen');

const CLANG_JS = isMainThread ? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clang-')), 'clang.mjs') : workerData.clang;
if (isMainThread) fs.writeFileSync(CLANG_JS, zakrpiClang(fs.readFileSync(path.join(CLANG, 'bundle.js'), 'utf8')));

async function sesija(paket) {
  const { createSession, setAssetLoader } = await import(CLANG_JS);
  setAssetLoader((ime) => (ime === 'llvm-resources.tar' ? paket : new Uint8Array(fs.readFileSync(path.join(CLANG, ime)))));
  return createSession();
}

if (!isMainThread) {
  // Један радник: преводи послове редом и враћа .o датотеке.
  const s = await sesija(workerData.paket);
  parentPort.on('message', async (posao) => {
    if (!posao) return process.exit(0);
    let izlaz = '';
    const pisi = (b) => { if (b) izlaz += Buffer.from(b).toString(); };
    const kod = await s.clang([...posao.komanda, '-o', 'izlaz.o'], { stdout: pisi, stderr: pisi });
    parentPort.postMessage({ ime: posao.ime, kod, izlaz, o: kod ? null : await s.readFile('izlaz.o') });
  });
  parentPort.postMessage(null);
} else {
  await napravi(path.resolve(process.argv[2] ?? ''));
}

async function napravi(izvor) {
  const ulaz = (...d) => path.join(izvor, ...d);
  const S = ulaz('stm32'), HAL = path.join(S, 'system/Drivers/STM32H5xx_HAL_Driver'), DEV = path.join(S, 'system/Drivers/CMSIS/Device/ST/STM32H5xx');
  const VAR = path.join(S, 'variants/STM32H5xx/H523R(C-E)T_H533RET');
  const NL = ulaz('newlib/lib/clang-runtimes/newlib/arm-none-eabi');
  const datoteke = {};
  const dodaj = (gde, odakle, dobar = () => true) => {
    for (const e of fs.readdirSync(odakle, { withFileTypes: true, recursive: true })) {
      if (!e.isFile()) continue;
      const pun = path.join(e.parentPath, e.name), rel = path.relative(odakle, pun);
      if (dobar(rel)) datoteke[`${gde}/${rel}`] = fs.readFileSync(pun);
    }
  };
  const zaglavlje = (f) => /\.(h|hpp|inc)$/.test(f);

  // --- Clang, newlib, libc++ ---
  const clangTar = raspakuj(fs.readFileSync(path.join(CLANG, 'llvm-resources.tar')));
  for (const [ime, sadrzaj] of Object.entries(clangTar)) {
    if (/^(usr\/)?lib\/clang\/21\/include\/(arm_acle|arm_cmse|float|iso646|limits|stdalign|stdarg|stdatomic|stdbool|stdckdint|stdcountof|stddef|stdint|stdnoreturn|tgmath|unwind|varargs|__std\w+)\.h$/.test(ime)) datoteke[ime.replace(/^usr\//, '')] = sadrzaj;
  }
  dodaj('include', path.join(NL, 'include'), (f) => !/^c\+\+\/v1\/(__cxx03|__pstl|experimental)\//.test(f) && !/^(rpc|elf\.h|regdef\.h)/.test(f));
  const LIB = path.join(NL, 'armv8m.main_hard_fp_unaligned_size/lib');
  for (const l of ['libc.a', 'libm.a', 'libc++.a', 'libc++abi.a', 'libclang_rt.builtins.a']) datoteke[`lib/${l}`] = fs.readFileSync(path.join(LIB, l));

  // --- ST: CMSIS и HAL ---
  dodaj('cmsis', ulaz('cmsis'), (f) => /^(cmsis_(version|compiler|gcc|clang)|core_cm33|tz_context)\.h$/.test(f) || /^m-profile\/(cmsis_(gcc|clang)_m|armv8m_\w+|armv7m_cachel1)\.h$/.test(f));
  dodaj('uredjaj', path.join(DEV, 'Include'), (f) => /^(stm32h5xx|stm32h533xx|system_stm32h5xx)\.h$/.test(f));
  dodaj('hal', path.join(HAL, 'Inc'), (f) => /\.h$/.test(f) && !/template/.test(f));
  // --- STM32duino ---
  dodaj('ard/jezgro', path.join(S, 'cores/arduino'), zaglavlje);
  dodaj('ard/inc', path.join(S, 'libraries/SrcWrapper/inc'), zaglavlje);
  for (const f of ['PinNamesVar.h', 'variant_NUCLEO_H533RE.h']) datoteke[`ard/ploca/${f}`] = fs.readFileSync(path.join(VAR, f));
  for (const f of ['stm32h5xx_hal_conf.h', 'stm32h5xx_hal_conf_default.h']) datoteke[`ard/sistem/${f}`] = fs.readFileSync(path.join(S, 'system/STM32H5xx', f));
  for (const b of ['Wire', 'SPI', 'Servo', 'SoftwareSerial', 'EEPROM']) dodaj(`ard/bib/${b}`, path.join(S, 'libraries', b, 'src'), zaglavlje);
  // --- STM32CubeIDE пројекат ---
  dodaj('kocka', path.join(emulator, 'kocka'), zaglavlje);
  for (const f of ['stm32h5xx_nucleo.h', 'stm32h5xx_nucleo_errno.h']) datoteke[`kocka/${f}`] = fs.readFileSync(ulaz('bsp', f));
  datoteke['kocka/stm32h5xx_nucleo_conf.h'] = Buffer.from(fs.readFileSync(ulaz('bsp/stm32h5xx_nucleo_conf_template.h'), 'utf8')
    .replace('#define USE_NUCLEO_144', '#define USE_NUCLEO_64\n#define USE_NUCLEO_H533RE').replace(/(USE_BSP_COM_FEATURE\s+)0U/, '$11U').replace(/(USE_COM_LOG\s+)0U/, '$11U'));
  datoteke['kocka/stm32h5xx_hal_conf.h'] = Buffer.from(fs.readFileSync(path.join(HAL, 'Inc/stm32h5xx_hal_conf_template.h'), 'utf8')
    .replace(/(define\s+HSE_VALUE\s+)\(?\d+U?L?\)?/, '$124000000UL'));
  datoteke['kocka/program.ld'] = datoteke['ard/program.ld'] = Buffer.from(fs.readFileSync(path.join(VAR, 'ldscript.ld'), 'utf8')
    .replace('LD_MAX_DATA_SIZE', '272K').replace('LD_FLASH_OFFSET', '0').replace('LD_MAX_SIZE - LD_FLASH_OFFSET', '512K')
    .replace(/\/DISCARD\/[^}]*}/, '').replaceAll('(READONLY)', '')
    .replace(/(ENTRY\(Reset_Handler\))([\s\S]*?)(MEMORY\s*{[^}]*})/, '$1\n$3\n$2'));  // lld тражи да меморија буде описана пре употребе
  // --- библиотека Србин++ ---
  dodaj('srb', path.join(emulator, '../biblioteka'), (f) => /\.hpp$/.test(f));

  // Извори који се преводе овде, а у пакет не иду.
  const samoZaPrevod = {};
  const izvorni = (gde, odakle, dobar = () => true) => {
    for (const e of fs.readdirSync(odakle, { withFileTypes: true, recursive: true })) {
      const pun = path.join(e.parentPath, e.name), rel = path.relative(odakle, pun);
      if (e.isFile() && /\.(c|cpp|S|s|h|inc)$/.test(e.name) && dobar(rel)) samoZaPrevod[`${gde}/${rel}`] = fs.readFileSync(pun);
    }
  };
  izvorni('i/jezgro', path.join(S, 'cores/arduino'), (f) => !/stm32yyxx\.c$|\.h$/.test(f));
  izvorni('i/omotac', path.join(S, 'libraries/SrcWrapper/src'));
  izvorni('i/hal', path.join(HAL, 'Src'), (f) => !/template/.test(f));
  izvorni('i/uredjaj', path.join(DEV, 'Source/Templates'), (f) => /^(system_stm32h5xx\.c|gcc\/startup_stm32h533xx\.s)$/.test(f));
  izvorni('i/ploca', VAR, (f) => /^(PeripheralPins\.c|variant_NUCLEO_H533RE\.cpp)$/.test(f));
  samoZaPrevod['i/sistem/system_stm32h5xx.c'] = fs.readFileSync(path.join(S, 'system/STM32H5xx/system_stm32h5xx.c'));
  for (const b of ['Wire', 'SPI', 'Servo', 'SoftwareSerial', 'EEPROM']) izvorni(`i/bib/${b}`, path.join(S, 'libraries', b, 'src'), (f) => !/\.h$/.test(f));
  izvorni('i/srb', path.join(emulator, '../biblioteka'), (f) => /\.cpp$/.test(f));
  izvorni('i/kocka', path.join(emulator, 'kocka'), (f) => /\.c$/.test(f));
  samoZaPrevod['i/kocka/stm32h5xx_nucleo.c'] = fs.readFileSync(ulaz('bsp/stm32h5xx_nucleo.c'));

  const ZA_JEZGRO = ['-I/usr/i/hal', '-I/usr/i/uredjaj/gcc', '-I/usr/i/uredjaj', '-I/usr/i/sistem', '-I/usr/ard/bib/Wire/utility', '-I/usr/ard/bib/SPI/utility', '-I/usr/i/omotac', '-Wno-everything'];
  const komanda = (cilj, f, jos = []) => {
    const cpp = /\.cpp$/.test(f), asm = /\.[sS]$/.test(f);
    // Заглавља језгра су само у ard/, па се датотеке које их траже поред себе упућују тамо.
    const ukljuci = /^i\/(jezgro|bib)\//.test(f) ? ['-iquote', `/usr/ard/${path.dirname(f).slice(2)}`] : [];
    return [cpp ? 'clang++' : 'clang', ...ZASTAVICE.sve, ...(asm ? ['-x', 'assembler-with-cpp'] : cpp ? ZASTAVICE.cpp : ZASTAVICE.c), ...jos, ...UKLJUCI[cilj], ...ZA_JEZGRO, ...ukljuci, '-c', `/usr/${f}`];
  };
  const arhive = {}, pojedinacne = {}, poslovi = [];
  const posao = (arhiva, cilj, f, jos) => {
    const ime = `${arhiva}|${f.split('/').slice(-1)[0]}_${poslovi.length}.o`;
    poslovi.push({ ime, cilj, komanda: komanda(cilj, f, jos) });
  };
  const sviIzvori = Object.keys(samoZaPrevod).filter((f) => /\.(c|cpp|S|s)$/.test(f));
  const mestoKoda = (p) => sviIzvori.filter((f) => f.startsWith(p));
  // Као Arduino IDE: језгро (cores/arduino) је архива, а омотач HAL-а се повезује цео. Оно што зависи од
  // -DHAL_TIM_MODULE_ONLY и сличних преведено је за сваки могући скуп тих опција.
  const zavisi = (f) => /MODULE_ONLY|EXTI_MODULE/.test(samoZaPrevod[f]) || /\/(WSerial|main)\.cpp$/.test(f);
  for (const f of [...mestoKoda('i/jezgro/'), ...mestoKoda('i/omotac/'), ...mestoKoda('i/ploca/')]) {
    const gde = f.startsWith('i/jezgro/') ? 'jezgro' : 'omotac';
    if (/startup_stm32yyxx\.S$/.test(f)) posao('lib/ard_start.o', 'arduino', f);
    else if (!zavisi(f)) posao(`lib/lib${gde}.a`, 'arduino', f);
    else for (const v of VARIJANTE) posao(`lib/lib${gde}_${v.ime}.a`, 'arduino', f, v.zastavice);
  }
  for (const f of mestoKoda('i/bib/')) posao('lib/libdodaci.a', 'arduino', f);
  // HAL за CubeIDE: сви модули, ST-ова почетна подешавања.
  for (const f of mestoKoda('i/hal/').filter((x) => !/util_i3c/.test(x))) posao('lib/libkocka.a', 'kocka', f);
  for (const f of ['i/uredjaj/system_stm32h5xx.c', ...mestoKoda('i/kocka/')]) posao('lib/libkocka.a', 'kocka', f);
  posao('lib/kocka_start.o', 'kocka', 'i/uredjaj/gcc/startup_stm32h533xx.s');
  for (const f of mestoKoda('i/srb/')) { posao('lib/libsrb_ard.a', 'arduino', f); posao('lib/libsrb_kocka.a', 'kocka', f); }

  // SAMO=израз преводи само такве датотеке и ништа не уписује (за проверу).
  const samo = process.env.SAMO && new RegExp(process.env.SAMO);
  if (samo) poslovi.splice(0, poslovi.length, ...poslovi.filter((p) => samo.test(p.ime)));
  console.log(`превода: ${poslovi.length}`);
  const paket = tar({ ...datoteke, ...samoZaPrevod });
  // Већ преведено се чува у привременој фасцикли, па поновна припрема преводи само измењено.
  const OSTAVA = path.join(os.tmpdir(), 'srbin-emulator-o');
  fs.mkdirSync(OSTAVA, { recursive: true });
  const otisak = (...d) => d.reduce((h, x) => h.update(x), createHash('sha256')).digest('hex');
  const zaglavlja = (bez) => otisak(...Object.keys(datoteke).filter((f) => !/\.(a|ld)$|^srb\//.test(f) && !f.startsWith(bez)).sort().flatMap((f) => [f, datoteke[f]]));
  const zaglavljaZa = { arduino: zaglavlja('kocka/'), kocka: zaglavlja('ard/') };
  const zaglavljaSrb = otisak(...Object.keys(datoteke).filter((f) => /^srb\//.test(f)).sort().map((f) => datoteke[f]));
  const smesti = (ime, o) => {
    const [gde, clan] = ime.split('|');
    if (gde.endsWith('.a')) (arhive[gde] ??= {})[clan] = o; else pojedinacne[gde] = o;
  };
  const red = [];
  for (const p of poslovi) {
    const f = p.komanda.at(-1).slice(5);
    p.kljuc = path.join(OSTAVA, otisak(p.komanda.join('\0'), samoZaPrevod[f], zaglavljaZa[p.cilj], /srb/.test(f) ? zaglavljaSrb : ''));
    if (fs.existsSync(p.kljuc)) smesti(p.ime, fs.readFileSync(p.kljuc)); else red.push(p);
  }
  const kljuc = Object.fromEntries(poslovi.map((p) => [p.ime, p.kljuc]));
  console.log(`од тога нових: ${red.length}`);
  let gresaka = 0;
  await Promise.all(Array.from({ length: Math.min(os.cpus().length, 4) }, () => new Promise((gotovo, pao) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { paket, clang: CLANG_JS } });
    w.on('error', pao).on('exit', gotovo).on('message', (m) => {
      if (m) {
        if (m.kod) { gresaka++; console.log(`ПАО ${m.ime}\n${m.izlaz.slice(0, 1500)}`); } else {
          smesti(m.ime, m.o);
          fs.writeFileSync(kljuc[m.ime], m.o);
        }
      }
      { const p = red.shift(); w.postMessage(p ? { ime: p.ime, komanda: p.komanda } : null); }
    });
  })));
  if (gresaka) { console.log(`неуспелих: ${gresaka}`); process.exit(1); }
  if (samo) process.exit(0);
  // Архиве прави llvm-ar из истог пакета.
  const s = await sesija(tar(datoteke));
  for (const [gde, clanovi] of Object.entries(arhive)) {
    const imena = Object.keys(clanovi).sort();
    for (const i of imena) await s.writeFile(i, clanovi[i]);
    const kod = await s.run(['llvm-ar', 'rcsD', 'a.a', ...imena], { stderr: (b) => b && process.stderr.write(b) });
    if (kod) throw new Error(`ar: ${gde}`);
    datoteke[gde] = Buffer.from(await s.readFile('a.a'));
    await s.remove('a.a');
    for (const i of imena) await s.remove(i);
  }
  Object.assign(datoteke, pojedinacne);
  const van = path.join(emulator, 'paket');
  fs.mkdirSync(van, { recursive: true });
  const ceo = tar(datoteke), stisnut = zlib.gzipSync(ceo, { level: 9 });
  fs.writeFileSync(path.join(van, 'biblioteke.tar.gz'), stisnut);
  console.log(`biblioteke.tar.gz: ${(stisnut.length / 1e6).toFixed(1)} MB (распаковано ${(ceo.length / 1e6).toFixed(1)} MB), ${Object.keys(datoteke).length} датотека`);
  process.exit(0);
}
