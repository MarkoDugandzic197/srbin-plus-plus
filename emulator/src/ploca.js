// NUCLEO-H533RE у меморији: омотач око jezgro.wasm (процесор и периферије).
import { procitajElf, funkcijaNa } from './elf.js';

/** Ардуино прикључци плоче → ножице чипа. */
export const PRIKLJUCCI = { D0: 'PB15', D1: 'PB14', D2: 'PC8', D3: 'PB3', D4: 'PB5', D5: 'PB4', D6: 'PB10', D7: 'PA8', D8: 'PC7', D9: 'PC6', D10: 'PC9', D11: 'PA7', D12: 'PA6', D13: 'PA5', D14: 'PB7', D15: 'PB6', A0: 'PA0', A1: 'PA1', A2: 'PB1', A3: 'PB0', A4: 'PC1', A5: 'PC0' };
/** Ножица → канал ADC1. */
export const ADC_KANALI = { PA0: 0, PA1: 1, PA2: 14, PA3: 15, PA4: 18, PA5: 19, PA6: 3, PA7: 7, PB0: 9, PB1: 5, PC0: 10, PC1: 11, PC2: 12, PC3: 13, PC4: 4, PC5: 8 };
export const KANAL_NOZICA = Object.fromEntries(Object.entries(ADC_KANALI).map(([n, k]) => [k, n]));
const TAJMERI = [1, 2, 3, 4, 5, 6, 7, 8, 12, 15], IZLAZA = 1 << 17, SERIJSKIH = 1 << 16;

const PERIFERIJE = { 0x40000000: 'TIM2', 0x40000400: 'TIM3', 0x40000800: 'TIM4', 0x40000C00: 'TIM5', 0x40001000: 'TIM6', 0x40001400: 'TIM7', 0x40001800: 'TIM12', 0x40002C00: 'WWDG', 0x40003800: 'SPI2', 0x40003C00: 'SPI3',
  0x40004400: 'USART2', 0x40004800: 'USART3', 0x40004C00: 'UART4', 0x40005000: 'UART5', 0x40005400: 'I2C1', 0x40005800: 'I2C2', 0x40005C00: 'I3C1', 0x40006000: 'CRS', 0x40006400: 'USART6', 0x40007000: 'CEC', 0x40008C00: 'DTS', 0x40009400: 'LPTIM2',
  0x4000A400: 'FDCAN1', 0x4000A800: 'FDCAN2', 0x4000AC00: 'FDCAN', 0x4000DC00: 'UCPD1', 0x40012C00: 'TIM1', 0x40013000: 'SPI1', 0x40013400: 'TIM8', 0x40013800: 'USART1', 0x40014000: 'TIM15', 0x40014C00: 'SPI4', 0x40016000: 'USB', 0x40016400: 'USB',
  0x40020000: 'GPDMA1', 0x40021000: 'GPDMA2', 0x40023000: 'CRC', 0x42020000: 'GPIOA', 0x42020400: 'GPIOB', 0x42020800: 'GPIOC', 0x42020C00: 'GPIOD', 0x42021000: 'GPIOE', 0x42021400: 'GPIOF', 0x42021800: 'GPIOG', 0x42021C00: 'GPIOH',
  0x42028000: 'ADC1', 0x42028400: 'DAC1', 0x4202C000: 'DCMI', 0x420C0000: 'AES', 0x420C0400: 'HASH', 0x420C0800: 'RNG', 0x420C0C00: 'SAES', 0x420C2000: 'PKA', 0x44002400: 'LPUART1', 0x44002800: 'I2C3', 0x44003000: 'I3C2', 0x44004400: 'LPTIM1', 0x44007800: 'RTC',
  0x46005000: 'OTFDEC1', 0x46008000: 'SDMMC1', 0x47000400: 'FMC', 0x47001400: 'OCTOSPI1' };
const hex = (x) => `0x${(x >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

export const STANJA = ['radi', 'kvar', 'bkpt', 'reset'];

/** @param {WebAssembly.Module} modul jezgro.wasm */
export async function napraviPlocu(modul) {
  const e = (await WebAssembly.instantiate(modul, {})).exports, m = e.memory.buffer;
  const flash = new Uint8Array(m, e.gde_flash(), 0x80000), izlazT = new Float64Array(m, e.gde_izlaz_t(), IZLAZA), izlazV = new Uint32Array(m, e.gde_izlaz_v(), IZLAZA);
  const serijski = new Uint8Array(m, e.gde_serijski(), SERIJSKIH), serijskiKoji = new Uint8Array(m, e.gde_serijski_koji(), SERIJSKIH);
  const analogno = new Uint16Array(m, e.gde_analogno(), 20), redosled = new Uint32Array(m, e.gde_adc_redosled(), 20), promene = new Uint32Array(m, e.gde_promene(), 128);
  let simboli = [], uzeto = 0, uzetoSer = 0, citac, prosleZvuk = null;
  analogno.fill(2048);
  const razlozi = (n) => [n.charCodeAt(1) - 65, +n.slice(2)];

  const p = {
    e,
    /** Уписује програм у флеш и укључује напајање. */
    ucitaj(elf) {
      const x = procitajElf(elf);
      if (!x.delovi.length) throw new Error('У овој датотеци нема програма за флеш на адреси 0x08000000.');
      e.ocisti();
      for (const d of x.delovi) flash.set(d.bajtovi, d.adresa - 0x08000000);
      simboli = x.simboli;
      p.reset(true);
    },
    reset(napajanje = false) {
      e.resetuj(napajanje ? 1 : 0);
      if (napajanje) { uzeto = uzetoSer = 0; prosleZvuk = null; }
      citac = new TextDecoder();
    },
    /** Ради толико микросекунди времена плоче. Ресет из програма се изврши одмах. */
    radi(us) {
      const s = STANJA[e.radi(us)];
      if (s === 'reset') p.reset();
      return s;
    },
    vreme: () => e.vreme(),
    mhz: () => e.takt_mhz(),
    /** Промене DAC излаза од прошлог позива: време у µs и ниво (X у нижих 12 бита, Y у следећих 12). */
    izlaz() {
      const n = e.koliko_izlaza();
      let od = Math.max(uzeto, n - IZLAZA);
      const t = new Float64Array(n - od), v = new Uint32Array(n - od);
      for (let i = 0; od < n; i++, od++) { t[i] = izlazT[od & (IZLAZA - 1)]; v[i] = izlazV[od & (IZLAZA - 1)]; }
      uzeto = n;
      return { t, v };
    },
    /** Шта је програм послао на серијску везу од прошлог позива. */
    serijski() {
      const n = e.koliko_serijskih(), usb = [];
      for (let i = Math.max(uzetoSer, n - SERIJSKIH); i < n; i++) if (serijskiKoji[i & (SERIJSKIH - 1)] === 1) usb.push(serijski[i & (SERIJSKIH - 1)]);
      uzetoSer = n;
      return usb.length ? citac.decode(new Uint8Array(usb), { stream: true }) : '';
    },
    posalji(tekst) { for (const b of new TextEncoder().encode(tekst)) e.posalji_serijski(b); },
    /** nivo: 0 маса, 1 3,3 V, 2 није везана */
    nozica(ime, nivo) { const [port, broj] = razlozi(ime); e.nozica(port, broj, nivo); },
    /** v од 0 до 1 (3,3 V) */
    analogno(ime, v) { if (ime in ADC_KANALI) analogno[ADC_KANALI[ime]] = Math.max(0, Math.min(4095, Math.round(v * 4095))); },
    /** Аналогне ножице које програм мери, редом којим их је први пут прочитао. */
    mereno: () => [...redosled.subarray(0, e.koliko_adc())].map((k) => KANAL_NOZICA[k]).filter(Boolean),
    /** Режим ножице: ulaz, izlaz, funkcija, analogno, и отпорник gore, dole или null. */
    rezim(ime) {
      const [port, broj] = razlozi(ime), r = e.rezim_nozice(port, broj);
      return { rezim: ['ulaz', 'izlaz', 'funkcija', 'analogno'][r & 3], otpornik: [null, 'gore', 'dole', null][r >> 2 & 3], nivo: r >> 4 & 1, af: r >> 5 };
    },
    /** Осветљеност диоде LD2, од 0 до 1, за време од прошлог позива. */
    led(proteklo) { const x = e.led_us(); return x < 0 ? -x : proteklo > 0 ? Math.min(1, x / proteklo) : 0; },
    /** Тон који би дала пиштаљка: PWM тајмера, или ножица коју програм сам пребацује. */
    zvuk() {
      let najbolji = null;
      TAJMERI.forEach((broj, i) => { for (let k = 0; k < 4; k++) { const hz = e.pwm_hz(i, k), udeo = e.pwm_udeo(i, k); if (hz >= 70 && hz <= 12000 && udeo > 0.3 && udeo < 0.7 && !najbolji) najbolji = { hz, izvor: `TIM${broj}` }; } });
      const sad = e.vreme(), nove = Uint32Array.from(promene);
      if (prosleZvuk && sad > prosleZvuk.sad) {
        for (let i = 0; i < 128; i++) {
          const n = nove[i] - prosleZvuk.nove[i], hz = n / 2 / ((sad - prosleZvuk.sad) / 1e6);
          if (n >= 4 && hz >= 70 && hz <= 12000) { najbolji = { hz, izvor: `P${'ABCDEFGH'[i >> 4]}${i & 15}` }; break; }
        }
      }
      prosleZvuk = { sad, nove };
      return najbolji;
    },
    upozorenja() {
      const n = e.koliko_upozorenja(), u = new Uint32Array(m, e.gde_upozorenja(), n * 2), l = [];
      for (let i = 0; i < n; i++) {
        const [kod, sta] = [u[i * 2], u[i * 2 + 1]], ime = PERIFERIJE[sta] ?? hex(sta);
        l.push(kod === 1 ? `${ime} нема такт, па не ради. Недостаје __HAL_RCC_${ime}_CLK_ENABLE();`
          : kod === 2 ? `Емулатор нема ${ime}. Уписи се памте, али се ништа не дешава.`
            : kod === 3 ? `I2C уређај на адреси 0x${sta.toString(16).toUpperCase().padStart(2, '0')} не одговара, јер на емулираној плочи није везан ниједан.`
              : kod === 4 ? `На SPI${sta} није везан ниједан уређај, па се читају нуле.`
                : `Такт је подешен на ${sta} MHz, а овај чип ради највише на 250 MHz.`);
      }
      return l;
    },
    /** Опис грешке због које је процесор стао. */
    kvar() {
      const v = e.kvar_vrsta(), a = e.kvar_adresa() >>> 0, f = funkcijaNa(simboli, e.kvar_na() >>> 0);
      const sta = v === 1 ? (a < 0x100 ? `коришћен је празан показивач (адреса ${hex(a)})` : `приступ непостојећој адреси ${hex(a)}`)
        : v === 2 ? `приступ адреси ${hex(a)} која није дељива са 4` : v === 3 ? `непозната наредба на адреси ${hex(a)}` : `скок на погрешну адресу ${hex(a)}`;
      return { sta, funkcija: f?.ime ?? null, adresa: e.kvar_na() >>> 0 };
    },
    gde() { const f = funkcijaNa(simboli, e.pc() >>> 0); return f?.ime ?? hex(e.pc()); },
  };
  return p;
}
