// Азбука језика Србин++ и пресловљавање.
// Иста табела служи за две ствари:
//   1. куцање ћирилице на латиничној тастатури (апликација),
//   2. имена у преведеном C++ коду (будући преводилац и C++ библиотека).

export const AZBUKA = 'абвгдђежзијклљмнњопрстћуфхцчџш';

// Слова x и y не постоје у српској латиници, па су овде само ознаке. Зато је
// пресликавање једнозначно: два различита ћирилична имена никад не дају исто C++ име.
const U_CPP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dx', е: 'e', ж: 'zx', з: 'z', и: 'i',
  ј: 'j', к: 'k', л: 'l', љ: 'lx', м: 'm', н: 'n', њ: 'nx', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', ћ: 'cy', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'cx', џ: 'dy', ш: 'sx',
};

// Речи које у C++ већ имају значење (резервисане речи и чести макрои малим словима).
const ZAUZETO_U_CPP = new Set(('alignas alignof and asm auto bool break case catch char class concept const ' +
  'constexpr continue default delete do double else enum explicit export extern false final float for friend ' +
  'goto if inline int long mutable namespace new noexcept not nullptr operator or override private protected ' +
  'public register requires return short signed sizeof static struct switch template this throw true try ' +
  'typedef typeid typename union unsigned using virtual void volatile while xor main std srb').split(' '));

/** Ћирилично име → име у C++. Мала и велика слова се не разликују (као у Паскалу). */
export function uCppIme(ime) {
  let izlaz = '';
  for (const znak of ime.toLowerCase()) izlaz += U_CPP[znak] ?? znak;
  return ZAUZETO_U_CPP.has(izlaz) ? izlaz + '_' : izlaz;
}

const JEDNO = {
  a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', đ: 'ђ', e: 'е', ž: 'ж', z: 'з', i: 'и', j: 'ј', k: 'к', l: 'л',
  m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', ć: 'ћ', u: 'у', f: 'ф', h: 'х', c: 'ц', č: 'ч',
  š: 'ш', q: 'љ', w: 'њ', x: 'џ', y: 'у',
};
// Друго слово се додаје на већ откуцано ћирилично: „с“ па x даје „ш“.
const DVA = {
  лj: 'љ', лx: 'љ', нj: 'њ', нx: 'њ', сx: 'ш', цx: 'ч', цy: 'ћ', зx: 'ж', дx: 'ђ', дy: 'џ', дž: 'џ',
};

const kaoVeliko = (uzor, slovo) => (uzor !== uzor.toLowerCase() ? slovo.toUpperCase() : slovo);

/**
 * Куцање ћирилице на латиничној тастатури, слово по слово.
 * @param prethodno знак испред курсора (или '')
 * @param znak      откуцани знак
 * @returns {{brisi:number, umetni:string}|null} null ако се знак не мења
 */
export function otkucaj(prethodno, znak) {
  const malo = znak.toLowerCase();
  const spoj = DVA[prethodno.toLowerCase() + malo];
  if (spoj) return { brisi: 1, umetni: kaoVeliko(prethodno, spoj) };
  // Још једно j раставља спој: „нj“ је њ, а „нjj“ је нј (као у „инјекција“).
  const p = prethodno.toLowerCase();
  if (malo === 'j' && (p === 'љ' || p === 'њ')) return { brisi: 1, umetni: kaoVeliko(prethodno, p === 'љ' ? 'л' : 'н') + 'ј' };
  const jedno = JEDNO[malo];
  return jedno ? { brisi: 0, umetni: kaoVeliko(znak, jedno) } : null;
}

const jeCirilica = (z) => /\p{Script=Cyrillic}/u.test(z);
const jeLatinica = (z) => /\p{Script=Latin}/u.test(z);

/** Којим је писмом написана реч: 'cirilica', 'latinica', 'mesano' или 'bez'. */
export function pismo(rec) {
  let cir = false, lat = false;
  for (const z of rec) {
    if (jeCirilica(z)) cir = true;
    else if (jeLatinica(z)) lat = true;
  }
  return cir && lat ? 'mesano' : cir ? 'cirilica' : lat ? 'latinica' : 'bez';
}

/** Прво слово које није из српске азбуке, или null. */
export function stranoSlovo(rec) {
  for (const z of rec.toLowerCase()) if (jeCirilica(z) && !AZBUKA.includes(z)) return z;
  return null;
}
