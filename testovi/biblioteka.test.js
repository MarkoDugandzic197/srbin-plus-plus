import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { koren, srbDatoteke } from './pomoc.js';
import { potpisi } from './potpisi.js';

const imaGpp = spawnSync('g++', ['--version']).status === 0;
const privremeno = fs.mkdtempSync(path.join(os.tmpdir(), 'srbin-'));
test.after(() => fs.rmSync(privremeno, { recursive: true, force: true }));

function pokreni(cmd, arg) {
  const r = spawnSync(cmd, arg, { cwd: koren, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${arg.join(' ')}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
const GPP = ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-DSRB_RACUNAR', '-Ibiblioteka', '-Itestovi'];
const IZVORI = ['biblioteka/srb_osnova.cpp', 'biblioteka/srb_osciloskop.cpp', 'biblioteka/srb_slova.cpp', 'testovi/racunar.cpp'];

test('библиотека ради на рачунару, без недозвољених приступа меморији', { skip: !imaGpp && 'нема g++' }, () => {
  const izlaz = path.join(privremeno, 'provere');
  pokreni('g++', [...GPP, '-g', '-O1', '-fsanitize=address,undefined', '-fno-sanitize-recover=all', ...IZVORI, 'testovi/biblioteka.cpp', '-o', izlaz]);
  assert.match(pokreni(izlaz, []), /Све провере су прошле/);
});

test('модул „систем“ се поклапа са C++ библиотеком', { skip: !imaGpp && 'нема g++' }, () => {
  const f = path.join(privremeno, 'sistem.cpp');
  fs.writeFileSync(f, potpisi(['систем']));
  pokreni('g++', [...GPP, '-fsyntax-only', f]);
});

// ---- провере за саму плочу ----
// Траже arm-none-eabi-g++ и ST-ове библиотеке. Променљива SRB_ST је фасцикла са
// клонираним cmsis-device-h5, stm32h5xx-hal-driver и cmsis-core (github.com/STMicroelectronics).
const ST = process.env.SRB_ST;
const imaArm = ST && spawnSync('arm-none-eabi-g++', ['--version']).status === 0;
const bezArma = !imaArm && 'нема arm-none-eabi-g++ или SRB_ST';
const JEZGRO = ['-mcpu=cortex-m33', '-mthumb', '-mfpu=fpv5-sp-d16', '-mfloat-abi=hard', '-Os', '-ffunction-sections', '-fdata-sections'];
const HAL = imaArm ? ['-DSTM32H533xx', '-DUSE_HAL_DRIVER', `-I${privremeno}`, '-Itestovi/h533', '-Ibiblioteka',
  `-isystem${ST}/stm32h5xx-hal-driver/Inc`, `-isystem${ST}/cmsis-device-h5/Include`, `-isystem${ST}/cmsis-core/CMSIS/Core/Include`] : [];
const ARM = [...JEZGRO, ...HAL, '-std=gnu++17', '-Wall', '-Wextra', '-Werror', '-Wdouble-promotion', '-fno-exceptions', '-fno-rtti', '-fno-threadsafe-statics'];
if (imaArm) fs.copyFileSync(`${ST}/stm32h5xx-hal-driver/Inc/stm32h5xx_hal_conf_template.h`, path.join(privremeno, 'stm32h5xx_hal_conf.h'));

test('сви модули се поклапају са C++ библиотеком на плочи', { skip: bezArma }, () => {
  const f = path.join(privremeno, 'svi.cpp');
  fs.writeFileSync(f, potpisi(['систем', 'плоча', 'осцилоскоп']));
  pokreni('arm-none-eabi-g++', [...ARM, '-fsyntax-only', f]);
});

// Библиотека и HAL су исти за све примере, па се преводе једном, више датотека одједном.
async function prevediZajednicko() {
  const D = `${ST}/stm32h5xx-hal-driver/Src/stm32h5xx_hal`;
  const moduliHal = ['gpio', 'rcc', 'rcc_ex', 'cortex', 'pwr', 'pwr_ex', 'uart', 'uart_ex', 'i2c', 'spi', 'spi_ex', 'tim', 'tim_ex', 'dma', 'dma_ex', 'flash', 'flash_ex'];
  const poslovi = [
    ...['srb_osnova', 'srb_ploca', 'srb_osciloskop', 'srb_slova', 'srb_izlaz_h533'].map((n) => ['g++', ARM, `biblioteka/${n}.cpp`]),
    ...[`${D}.c`, ...moduliHal.map((m) => `${D}_${m}.c`), `${ST}/cmsis-device-h5/Source/Templates/system_stm32h5xx.c`, 'testovi/h533/main.c'].map((f) => ['gcc', [...JEZGRO, ...HAL], f]),
    ['gcc', JEZGRO, `${ST}/cmsis-device-h5/Source/Templates/gcc/startup_stm32h533xx.s`],
  ].map(([alat, zastavice, f]) => ({ alat, zastavice, f, o: path.join(privremeno, `${path.basename(f)}.o`) }));
  const red = [...poslovi];
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, async () => {
    for (let q; (q = red.shift());) {
      await promisify(execFile)(`arm-none-eabi-${q.alat}`, [...q.zastavice, '-c', q.f, '-o', q.o], { cwd: koren });
    }
  }));
  return poslovi.map((q) => q.o);
}

test('преводи свих примера се повезују у програм за STM32H533RE', { skip: bezArma }, async () => {
  const zajednicko = await prevediZajednicko();
  await Promise.all(srbDatoteke('primeri').map(async (primer) => {
    const uradi = async (cmd, arg) => (await promisify(execFile)(cmd, arg, { cwd: koren })).stdout;
    const van = path.join(privremeno, primer);
    await uradi('python3', ['-m', 'prevodilac', `primeri/${primer}`, '--cilj', 'cube', '-o', van]);
    const [ime] = fs.readdirSync(van), o = path.join(van, 'program.o'), elf = path.join(van, 'program.elf');
    await uradi('arm-none-eabi-g++', [...ARM, '-c', path.join(van, ime, 'Core/Src', `${ime}.cpp`), '-o', o]);
    await uradi('arm-none-eabi-g++', [...JEZGRO, ...zajednicko, o, `-T${ST}/cmsis-device-h5/Source/Templates/gcc/linker/STM32H533xx_FLASH.ld`,
      '--specs=nano.specs', '--specs=nosys.specs', '-Wl,--gc-sections', '-Wl,--no-warn-rwx-segments', '-o', elf]);
    const [text, data, bss] = (await uradi('arm-none-eabi-size', [elf])).split('\n')[1].trim().split(/\s+/).map(Number);
    console.log(`${primer}: флеш ${((text + data) / 1024).toFixed(1)} KB од 512, RAM ${((data + bss) / 1024).toFixed(1)} KB од 272`);
    assert.ok(text + data < 512 * 1024 && data + bss < 272 * 1024);
  }));
});
