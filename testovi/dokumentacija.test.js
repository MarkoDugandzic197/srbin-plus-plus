// Сваки пример кода из упутстава мора да буде исправан.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { proveri } from '../jezik/provera.js';
import { koren, citaj, moduli } from './pomoc.js';

const spisak = ['README.md', ...fs.readdirSync(path.join(koren, 'dokumentacija')).filter((f) => f.endsWith('.md')).map((f) => `dokumentacija/${f}`)];
const omotaj = (kod) => {
  const prva = kod.match(/^\s*([\p{L}]+)/u)?.[1];
  if (['програм', 'модул'].includes(prva)) return { kod, ceo: true };
  if (['тип', 'конст', 'пром', 'функција', 'процедура', 'оператор', 'користи'].includes(prva)) return { kod: `програм П;\n${kod}\nпочетак крај.` };
  return { kod: `програм П;\nпочетак\n${kod}\nкрај.` };
};

for (const f of spisak) test(`примери кода: ${f}`, () => {
  for (const [, blok] of citaj(f).matchAll(/```pascal\n([\s\S]*?)```/g)) {
    const { kod, ceo } = omotaj(blok);
    // Исечци смеју да помену имена која нису декларисана; цели програми не смеју.
    const lose = proveri(kod, moduli).dijagnostike.filter((d) => ceo || d.tezina === 'greska');
    assert.deepEqual(lose.map((d) => `${d.poruka}  ←  ${kod.slice(d.od, d.do + 30)}`), []);
  }
});

test('везе међу упутствима воде до постојећих датотека', () => {
  for (const f of spisak) for (const [, veza] of citaj(f).matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)) {
    assert.ok(fs.existsSync(path.join(koren, path.dirname(f), decodeURIComponent(veza))), `${f}: ${veza}`);
  }
});
