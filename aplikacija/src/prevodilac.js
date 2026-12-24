// Преводилац (Python) у страници, и распоред датотека за сваки циљ.
import { loadMicroPython } from 'srbin:micropython';
import wasm from '@micropython/micropython-webassembly-pyscript/micropython.wasm';
import IZVORI from 'srbin:python';
import BIBLIOTEKA from 'srbin:biblioteka';
import { pokreniPrevodilac } from './python.js';

export const CILJEVI = { arduino: 'STM32duino C++', kocka: 'STM32CubeIDE C++' };

let spreman = null;
/** Покреће се унапред, чим страница стигне да предахне, да прво превођење буде брзо. */
export const pripremi = () => (spreman ??= pokreniPrevodilac(loadMicroPython, wasm, IZVORI));

/** @returns резултат из prevodilac/prevod.py; уз њега и potrebne: датотеке библиотеке */
export async function prevedi(tekst, cilj, moduli) {
  const r = (await pripremi())(tekst, cilj, moduli);
  return { ...r, cilj, potrebne: (r.biblioteka ?? []).map((ime) => ({ ime, tekst: BIBLIOTEKA[ime] })) };
}

/** Име → текст, све у једној фасцикли, као у Arduino скици. */
export const skica = (r) => Object.fromEntries([...r.datoteke, ...r.potrebne].map((d) => [d.ime, d.tekst]));

/** Путања → текст за преузимање: Arduino скица, или Core/Src и Core/Inc за CubeIDE. */
export function projekat(r) {
  const gde = (ime) => (r.cilj !== 'kocka' ? '' : ime.endsWith('.cpp') ? 'Core/Src/' : ime.endsWith('.hpp') ? 'Core/Inc/' : '');
  return Object.fromEntries(Object.entries(skica(r)).map(([ime, tekst]) => [`${r.fascikla}/${gde(ime)}${ime}`, tekst]));
}
