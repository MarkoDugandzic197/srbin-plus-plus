// Правила превођења за NUCLEO-H533RE, иста за припрему библиотека и за страницу.

export const ZASTAVICE = {
  sve: ['--target=thumbv8m.main-none-eabihf', '-mcpu=cortex-m33', '-mfpu=fpv5-sp-d16', '-mfloat-abi=hard', '-mthumb', '--sysroot=/usr',
    '-O2', '-ffunction-sections', '-fdata-sections', '-fno-common', '-fgnuc-version=14.2.1', '-fshort-enums', '-fno-unwind-tables', '-fno-asynchronous-unwind-tables', '-DSTM32H533xx', '-DUSE_HAL_DRIVER', '-DUSE_FULL_LL_DRIVER'],
  c: ['-std=gnu17'],
  cpp: ['-std=gnu++17', '-fno-exceptions', '-fno-rtti', '-fno-threadsafe-statics', '-fno-use-cxa-atexit'],
};

const JEZGRO = '/usr/ard/jezgro';
const ST = ['-I/usr/hal', '-I/usr/uredjaj', '-I/usr/cmsis'];
export const UKLJUCI = {
  arduino: ['-DARDUINO=10607', '-DARDUINO_NUCLEO_H533RE', '-DARDUINO_ARCH_STM32', '-DBOARD_NAME="NUCLEO_H533RE"', '-DVARIANT_H="variant_NUCLEO_H533RE.h"',
    '-DSTM32H5xx', '-DHAL_UART_MODULE_ENABLED', '-DVECT_TAB_OFFSET=0x0', '-DEXTENDED_PIN_MODE', '-DNDEBUG',
    ...['', '/avr', '/stm32', '/api/deprecated', '/api/deprecated-avr-comp'].map((d) => `-I${JEZGRO}${d}`),
    '-I/usr/ard/inc', '-I/usr/ard/inc/LL', '-I/usr/ard/ploca', '-I/usr/ard/sistem', '-I/usr/srb', ...['Wire', 'SPI', 'Servo', 'SoftwareSerial', 'EEPROM'].map((b) => `-I/usr/ard/bib/${b}`), ...ST],
  kocka: ['-I/usr/kocka', '-I/usr/srb', ...ST],
};

/** Скупови опција из build_opt.h за које је језгро STM32duino унапред преведено. */
const OPCIJE = [['T', '-DHAL_TIM_MODULE_ONLY'], ['U', '-DHAL_UART_MODULE_ONLY'], ['E', '-DHAL_EXTI_MODULE_DISABLED']];
export const VARIJANTE = Array.from({ length: 8 }, (_, n) => {
  const o = OPCIJE.filter((_, i) => n >> i & 1);
  return { ime: o.map((x) => x[0]).join('') || '0', zastavice: o.map((x) => x[1]) };
});

/** Име → садржај у једну tar архиву (ustar). */
export function tar(datoteke) {
  const enc = new TextEncoder(), delovi = [];
  let ukupno = 0;
  const dodaj = (b) => { delovi.push(b); ukupno += b.length; };
  const fascikle = new Set();
  for (const ime of Object.keys(datoteke)) for (let i = ime.indexOf('/'); i > 0; i = ime.indexOf('/', i + 1)) fascikle.add(ime.slice(0, i));
  for (const ime of [...[...fascikle].sort(), ...Object.keys(datoteke).sort()]) {
    const jeste = !fascikle.has(ime);
    const sadrzaj = !jeste ? new Uint8Array(0) : typeof datoteke[ime] === 'string' ? enc.encode(datoteke[ime]) : datoteke[ime];
    const z = new Uint8Array(512), pisi = (gde, t) => z.set(enc.encode(t), gde);
    let prvi = '', drugi = ime;
    if (ime.length > 99) { const i = ime.lastIndexOf('/', 154); prvi = ime.slice(0, i); drugi = ime.slice(i + 1); }
    pisi(0, drugi); pisi(100, '0000644\0'); pisi(108, '0000000\0'); pisi(116, '0000000\0');
    pisi(124, sadrzaj.length.toString(8).padStart(11, '0') + '\0'); pisi(136, '14700000000\0'); pisi(148, '        '); pisi(156, jeste ? '0' : '5');
    pisi(257, 'ustar\0' + '00'); pisi(345, prvi);
    pisi(148, z.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ');
    dodaj(z); dodaj(sadrzaj);
    if (sadrzaj.length % 512) dodaj(new Uint8Array(512 - (sadrzaj.length % 512)));
  }
  dodaj(new Uint8Array(1024));
  const r = new Uint8Array(ukupno);
  let i = 0;
  for (const d of delovi) { r.set(d, i); i += d.length; }
  return r;
}

export function raspakuj(b) {
  const dec = new TextDecoder(), izlaz = {}, tekst = (a, n) => dec.decode(b.subarray(a, a + n)).replace(/\0.*$/s, '');
  for (let i = 0; i + 512 <= b.length && b[i];) {
    const n = parseInt(tekst(i + 124, 12), 8) || 0, prefiks = tekst(i + 345, 155), vrsta = String.fromCharCode(b[i + 156]);
    if (vrsta === '0' || vrsta === '\0') izlaz[(prefiks ? `${prefiks}/` : '') + tekst(i, 100)] = b.subarray(i + 512, i + 512 + n);
    i += 512 + Math.ceil(n / 512) * 512;
  }
  return izlaz;
}
