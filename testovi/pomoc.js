import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pripremiModule } from '../jezik/provera.js';

export const koren = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const citaj = (p) => fs.readFileSync(path.join(koren, p), 'utf8');
export const srbDatoteke = (dir) => fs.readdirSync(path.join(koren, dir)).filter((f) => f.endsWith('.txt')).sort();
export const moduli = pripremiModule(Object.fromEntries(srbDatoteke('moduli').map((f) => [f.slice(0, -4), citaj(`moduli/${f}`)])));
export const red = (tekst, mesto) => tekst.slice(0, mesto).split('\n').length;
