// Прави src/ploce.json из boards.txt језгра STM32duino: node ploce.mjs <putanja/boards.txt> <izdanje>
import { readFileSync, writeFileSync } from 'node:fs';

const [putanja, izdanje] = process.argv.slice(2);
const porodice = new Map();
for (const red of readFileSync(putanja, 'utf8').split('\n')) {
  const m = red.match(/^([\w-]+)\.(?:name|menu\.(pnum|upload_method)\.([\w.()-]+?))=(.*)$/);
  if (!m) continue;
  const [, id, meni, vrednost, naziv] = m;
  if (!meni) porodice.set(id, { id, naziv, ploce: [], nacini: [] });
  // „pnum.X=“ је плоча; „pnum.X.build…=“ су њена подешавања и њих препознаје тачка у имену.
  else if (!vrednost.includes('.')) porodice.get(id)[meni === 'pnum' ? 'ploce' : 'nacini'].push(meni === 'pnum' ? [vrednost, naziv] : vrednost);
}
const lista = [...porodice.values()].filter((p) => p.ploce.length);
writeFileSync(new URL('src/ploce.json', import.meta.url), `${JSON.stringify({ izdanje, porodice: lista })}\n`);
console.log(`${lista.length} породица, ${lista.reduce((s, p) => s + p.ploce.length, 0)} плоча`);
