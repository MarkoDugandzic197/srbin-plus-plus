// Отварање и чување датотека, на најбољи начин који окружење нуди:
//   електрон (window.srbinDisk) → приступ датотекама у прегледачу → преузимање.
const VRSTE = [{ description: 'Србин++', accept: { 'text/plain': ['.txt', '.срб', '.srb'] } }];
const uOkviru = window.top !== window;
const saRuckom = !uOkviru && 'showSaveFilePicker' in window;

/** Да ли „Сачувај“ може да пише преко исте датотеке. */
export const cuvaNaMestu = Boolean(window.srbinDisk) || saRuckom;

/** @returns {Promise<{ime, tekst, putanja?, rucka?}[]>} празно ако корисник одустане */
export async function otvoriDatoteke(biraj) {
  if (window.srbinDisk) return window.srbinDisk.otvori();
  if (saRuckom) {
    try {
      const rucke = await window.showOpenFilePicker({ multiple: true, types: VRSTE });
      return Promise.all(rucke.map(async (rucka) => ({ ime: rucka.name, tekst: await (await rucka.getFile()).text(), rucka })));
    } catch (g) {
      if (g.name === 'AbortError') return [];
    }
  }
  return new Promise((gotovo) => {
    biraj.value = '';
    biraj.oncancel = () => gotovo([]);
    biraj.onchange = async () => gotovo(await procitaj(biraj.files));
    biraj.click();
  });
}
export const procitaj = (datoteke) => Promise.all([...datoteke].map(async (f) => ({ ime: f.name, tekst: await f.text() })));

/**
 * @param kao true: увек питај где да сачува
 * @returns {Promise<{ime, putanja?, rucka?}|null>} null ако корисник одустане; баца грешку ако упис не успе
 */
export async function sacuvajDatoteku({ ime, tekst, putanja, rucka }, kao) {
  if (window.srbinDisk) return window.srbinDisk.sacuvaj({ ime, tekst, putanja: kao ? null : putanja });
  if (saRuckom) {
    try {
      const r = (!kao && rucka) || await window.showSaveFilePicker({ suggestedName: ime, types: VRSTE });
      const w = await r.createWritable();
      await w.write(tekst);
      await w.close();
      return { ime: r.name, rucka: r };
    } catch (g) {
      if (g.name === 'AbortError') return null;
      throw g;
    }
  }
  return (await preuzmi(ime, tekst, 'користите „Копирај код“')) ? { ime } : null;
}

/** Преузимање готове датотеке. @returns {Promise<boolean>} false ако корисник одустане */
export async function preuzmi(ime, podaci, savet = 'пробајте поново') {
  if (uOkviru && window.claude?.use) {
    const preuzimanja = await window.claude.use('downloads');
    if (!preuzimanja) throw new Error(`овде није могуће преузимати датотеке; ${savet}`);
    try {
      await preuzimanja.save({ filename: ime, data: podaci });
      return true;
    } catch (g) {
      if (g.code === 'declined') return false;
      throw new Error(`преузимање није успело; ${savet}`);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([podaci], { type: typeof podaci === 'string' ? 'text/plain;charset=utf-8' : 'application/zip' }));
  a.download = ime;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return true;
}
