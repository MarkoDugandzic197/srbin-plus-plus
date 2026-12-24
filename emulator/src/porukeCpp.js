// Clang-ове поруке на српском: најчешће, остале остају како јесу.
const PREVODI = [
  [/^use of undeclared identifier '(.+?)'(?:; did you mean '(.+?)'\?)?$/, (m) => `„${m[1]}“ није декларисано${m[2] ? `. Да није „${m[2]}“?` : ''}`],
  [/^call to undeclared function '(.+?)'.*$/, (m) => `Функција „${m[1]}“ није декларисана`],
  [/^unknown type name '(.+?)'(?:; did you mean '(.+?)'\?)?$/, (m) => `Непознат тип „${m[1]}“${m[2] ? `. Да није „${m[2]}“?` : ''}`],
  [/^no member named '(.+?)' in '(.+?)'(?:; did you mean '(.+?)'\?)?$/, (m) => `„${m[2]}“ нема члан „${m[1]}“${m[3] ? `. Да није „${m[3]}“?` : ''}`],
  [/^expected '(.+?)' after (.+)$/, (m) => `Недостаје „${m[1]}“ (${{ expression: 'иза израза', 'top level declarator': 'иза декларације', 'return statement': 'иза return', class: 'иза класе', struct: 'иза структуре' }[m[2]] ?? `after ${m[2]}`})`],
  [/^expected '(.+?)'$/, (m) => `Недостаје „${m[1]}“`],
  [/^expected expression$/, () => 'Овде треба да стоји израз'],
  [/^expected unqualified-id$/, () => 'Овде треба да стоји име'],
  [/^extraneous closing brace \('\}'\)$/, () => 'Вишак витичасте заграде „}“'],
  [/^redefinition of '(.+?)'.*$/, (m) => `„${m[1]}“ је већ написано`],
  [/^unused variable '(.+?)'$/, (m) => `Променљива „${m[1]}“ се нигде не користи`],
  [/^unused (?:static )?function '(.+?)'$/, (m) => `Функција „${m[1]}“ се нигде не користи`],
  [/^variable '(.+?)' set but not used$/, (m) => `Променљивој „${m[1]}“ се даје вредност, али се нигде не чита`],
  [/^variable '(.+?)' is uninitialized when used here$/, (m) => `Променљива „${m[1]}“ се чита, а још нема вредност`],
  [/^'(.+?)' file not found$/, (m) => `Нема датотеке „${m[1]}“`],
  [/^no matching function for call to '(.+?)'$/, (m) => `„${m[1]}“ се не позива са овим параметрима`],
  [/^too (few|many) arguments to function call, expected (\d+), have (\d+).*$/, (m) => `${m[1] === 'few' ? 'Премало' : 'Превише'} параметара: треба ${m[2]}, а има их ${m[3]}`],
  [/^non-void function does not return a value.*$/, () => 'Функција треба да врати вредност, а нема return'],
  [/^called object type '(.+?)' is not a function or function pointer$/, () => 'Ово није функција, па не може да се позове'],
  [/^cannot assign to variable '(.+?)' with const-qualified type.*$/, (m) => `„${m[1]}“ је константа, па не може да се мења`],
  [/^missing terminating '(.)' character$/, (m) => `Недостаје завршни знак ${m[1]}`],
  [/^function definition is not allowed here$/, () => 'Функција не може да се пише унутар друге функције. Провери да ли недостаје „}“ изнад'],
];
export function naSrpskom(poruka) {
  const cista = poruka.replace(/ \[-W[\w-=+]+\]$/, '');
  for (const [r, f] of PREVODI) { const m = cista.match(r); if (m) return f(m); }
  return cista;
}
