// Од .ino датотека прави C++ како то ради Arduino IDE: Arduino.h на почетак, а декларације функција пре прве од њих.

/** Исти текст, а коментари, ниске и претпроцесорски редови замењени размацима (дужина и редови остају). */
function ogoli(t) {
  return t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|R"(\w*)\([\s\S]*?\)\1"|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|^[ \t]*#(?:\\\r?\n|[^\n])*/gm,
    (m) => m.replace(/[^\n]/g, ' '));
}

/** Функције написане на највишем нивоу: [{ mesto, deklaracija }]. */
export function funkcije(t) {
  const g = ogoli(t), nadjene = [];
  let dubina = 0, pocetak = 0;
  for (let i = 0; i < g.length; i++) {
    const z = g[i];
    if (z === '{') {
      if (dubina++ === 0) {
        const glava = g.slice(pocetak, i).trim();
        const m = glava.match(/^((?:[\w:<>,*&\s]|\[\[.*?\]\])+?[\s*&])([A-Za-z_]\w*)\s*\(([^{}]*)\)(?:\s*noexcept)?$/s);
        if (m && !/^(?:.*\b)?(template|class|struct|union|enum|namespace|operator|extern|typedef|using|return|else|constexpr)\b/s.test(m[1]) && !/=/.test(m[3]) && !['if', 'for', 'while', 'switch'].includes(m[2])) {
          const mesto = pocetak + g.slice(pocetak, i).search(/\S/);
          nadjene.push({ mesto, deklaracija: `${t.slice(mesto, i).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()};` });
        }
      }
    } else if (z === '}') { if (--dubina <= 0) { dubina = 0; pocetak = i + 1; } } else if (z === ';' && dubina === 0) pocetak = i + 1;
  }
  return nadjene;
}

/** @param {{ ime, tekst }[]} skice прва је главна */
export function skicaUCpp(skice) {
  let izlaz = '#include <Arduino.h>\n', upisane = false;
  const sve = skice.flatMap(({ tekst }) => funkcije(tekst).map((f) => f.deklaracija));
  for (const { ime, tekst } of skice) {
    izlaz += `#line 1 "${ime}"\n`;
    const prva = upisane ? null : funkcije(tekst)[0];
    if (prva && sve.length) {
      const red = tekst.slice(0, prva.mesto).split('\n').length;
      const pocetakReda = tekst.lastIndexOf('\n', prva.mesto - 1) + 1;
      izlaz += `${tekst.slice(0, pocetakReda)}${sve.join('\n')}\n#line ${red} "${ime}"\n${tekst.slice(pocetakReda)}\n`;
      upisane = true;
    } else izlaz += `${tekst}\n`;
  }
  return izlaz;
}
