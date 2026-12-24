import test from 'node:test';
import assert from 'node:assert/strict';
import { AZBUKA, uCppIme, otkucaj, pismo } from '../jezik/slova.js';
import { REZERVISANE, KONTEKSTUALNE, TIPOVI, UGRADJENO } from '../jezik/reci.js';
import { leksiraj } from '../jezik/lekser.js';
import { parsiraj } from '../jezik/parser.js';
import { proveri } from '../jezik/provera.js';
import { citaj, moduli, red, srbDatoteke } from './pomoc.js';

const poruke = (t) => proveri(t, moduli).dijagnostike.map((d) => `${red(t, d.od)}: ${d.poruka}`);
const telo = (naredbe, dekl = 'променљива а, б: цео; л: логички;') => `програм П; ${dekl} почетак ${naredbe} крај.`;
const ispravno = (n, d) => assert.deepEqual(poruke(telo(n, d)), []);
const neispravno = (n, uzorak, d) => assert.match(poruke(telo(n, d)).join('\n'), uzorak);

test('азбука има 30 слова и свако има своје C++ име', () => {
  assert.equal(new Set(AZBUKA).size, 30);
  const imena = [...AZBUKA].map((s) => uCppIme(s));
  assert.equal(new Set(imena).size, 30);
  assert.ok(imena.every((i) => /^[a-z]+$/.test(i)));
});

test('C++ имена су једнозначна и кад се слова нижу', () => {
  // Сви парови и тројке слова која праве двослове у латиници.
  const slova = [...'лљнњјдџжзсшцчћђ'];
  const vidjeno = new Map();
  for (const a of slova) for (const b of ['', ...slova]) for (const c of ['', ...slova]) {
    const rec = a + b + c, cpp = uCppIme(rec);
    assert.ok(!vidjeno.has(cpp) || vidjeno.get(cpp) === rec, `${rec} и ${vidjeno.get(cpp)} дају ${cpp}`);
    vidjeno.set(cpp, rec);
  }
  assert.equal(uCppIme('ТОсцилоскоп'), 'tosciloskop');
  assert.equal(uCppIme('ауто'), 'auto_');
});

test('куцање ћирилице на латиничној тастатури', () => {
  const kucaj = (s) => { let r = ''; for (const z of s) { const o = otkucaj(r.slice(-1), z); r = o ? r.slice(0, r.length - o.brisi) + o.umetni : r + z; } return r; };
  assert.equal(kucaj('program Zdravo;'), 'програм Здраво;');
  assert.equal(kucaj('ljuljasxka njiva xep'), 'љуљашка њива џеп');
  assert.equal(kucaj('sxesxir cxasxa cyup zxaba dxak dyep'), 'шешир чаша ћуп жаба ђак џеп');
  assert.equal(kucaj('šešir čaša ćup žaba đak džep'), 'шешир чаша ћуп жаба ђак џеп');
  assert.equal(kucaj('SXEST Qubav Wegosx'), 'ШЕСТ Љубав Његош');
  assert.equal(kucaj('injjekcija'), 'инјекција');
  assert.equal(kucaj('a := 5 + b_1'), 'а := 5 + б_1');
});

test('све речи језика су писане српском ћирилицом и не понављају се', () => {
  const sve = [REZERVISANE, KONTEKSTUALNE, TIPOVI, UGRADJENO].flatMap((r) => Object.keys(r));
  assert.equal(new Set(sve).size, sve.length);
  for (const r of sve) assert.equal(pismo(r), 'cirilica', r);
});

test('лексер: бројеви, ниске и знаци', () => {
  const v = (t) => leksiraj(t).tokeni.slice(0, -1).map((x) => x.vrednost);
  assert.deepEqual(v('1 1_000 $FF $ФФ %1010 3.14 1.5е3 2e-1'), [1, 1000, 255, 255, 10, 3.14, 1500, 0.2]);
  assert.deepEqual(v('1..10'), [1, '..', 10]);
  assert.deepEqual(v("'а''б' 'крај'#13#10 #65"), ["а'б", 'крај\r\n', 'A']);
  assert.deepEqual(leksiraj("{ а } (* б *) // в\nг").tokeni.map((t) => t.vrsta), ['ime', 'kraj']);
});

test('велика и мала слова се не разликују', () => ispravno('А := Б; ПОЧЕТАК б := 1 Крај'));

test('изрази имају приоритете као у Паскалу', () => {
  const izraz = (t) => {
    const s = (c) => ({ binarni: () => `(${s(c.a)} ${c.op} ${s(c.b)})`, unarni: () => `(${c.op} ${s(c.a)})`, zagrade: () => s(c.a), ime: () => c.pisano, broj: () => String(c.vrednost) }[c.v]());
    return s(parsiraj(telo(`а := ${t};`)).stablo.telo.naredbe[0].desno);
  };
  assert.equal(izraz('1 + 2 * 3'), '(1 + (2 * 3))');
  assert.equal(izraz('-а + б'), '((- а) + б)');
  assert.equal(izraz('(а > 1) и (б < 2) или не л'), '(((а > 1) и (б < 2)) или (не л))');
  assert.equal(izraz('а дел 2 ост 3'), '((а дел 2) ост 3)');
  assert.equal(izraz('1 помл 4 + 1'), '((1 помл 4) + 1)');
});

test('наредбе', () => {
  ispravno('ако а > б онда а := 1 иначе б := 2;');
  ispravno('ако а > б онда ако л онда а := 1 иначе б := 2;');
  ispravno('за а := 1 до 10 ради б += а; за а := 10 надоле 1 ради б -= а; за а := 0 до 100 корак 5 ради ;');
  ispravno('за сваки а из н ради б += а;', 'променљива а, б: цео; н: низ[1..3] од цео;');
  ispravno('док не л ради почетак прекини; настави крај;');
  ispravno('понављај а += 1; б -= 1 до а > 5');
  ispravno('случај а од 1, 2: б := 1; 3..5: почетак крај; иначе б := 0; б := 1; крај');
  ispravno('с := [1, 3..5]; ако а међу с онда укључи(с, 7);', 'променљива а: цео; с: скуп од 0..31;');
  ispravno('п := @а; п^ := 5; ако п = ништа онда изађи;', 'тип ПЦео = ^цео; променљива а: цео; п: ПЦео;');
  ispravno('цпп if (x) { y(); } // крај\n крајцпп; а := 1; асм nop крајасм;');
  ispravno('поново: а += 1; ако а < 5 онда скочи поново;', 'ознака поново; променљива а: цео;');
});

test('корак и сваки смеју да буду обична имена', () => {
  ispravno('корак := 2; за сваки := 1 до 5 ради корак += сваки;', 'променљива корак, сваки: цео;');
});

test('типови и почетне вредности', () => {
  ispravno('', `тип Т = слог х, у: реалан; н: ниска[20] крај; Е = (један, два = 5, три); О = 1..10; Б = низ[Е] од цео;
    конст А: низ[0..1, 1..2] од цео = ((1, 2), (3, 4)); В: Т = (х: 1; у: 2 * (3 + 1); н: 'а'); Г = (1 + 2) * 3;
    променљива р: испарљив природан32 апсолутно $40000000; ф: функција(х: реалан): реалан;`);
});

test('поруке о честим грешкама', () => {
  neispravno('а = 5;', /„:=“/);
  neispravno('ако а > 5 и б < 3 онда а := 1;', /своје заграде/);
  neispravno('ако л онда а := 1; иначе а := 2;', /Испред „иначе“/);
  neispravno('а := 1 б := 2;', /Недостаје „;“/);
  neispravno('а := (1 + 2;', /„\)“ за отворену заграду/);
  neispravno("пиши('аб);", /није затворен/);
  neispravno('пиши("аб");', /између знакова '/);
  neispravno('почетак а := 1;', /недостаје „крај“/);
  neispravno('', /резервисана реч.*бројач петље/s, 'променљива и: цео;');
  neispravno('бpoj := 1;', /меша ћирилицу и латиницу/);
  neispravno('йод := 1;', /није из српске азбуке/);
});

test('једна грешка не прави лавину', () => {
  assert.equal(poruke(telo('а := ; б := 2; а := б + ; б := 1;')).length, 2);
  assert.equal(poruke(telo('а := 1 б := 2; ако а > 1 онда б := 3;')).length, 1);
  assert.equal(poruke('програм П; тип Т = слог х цео; крај; променљива а: цео; почетак а := 1; крај.').length, 1);
});

test('непозната имена', () => {
  neispravno('ц := 1;', /нигде није декларисана/);
  neispravno('пишиерд(а);', /Можда „пиширед“/);
  neispravno('осц.направи(1, 1);', /користи осцилоскоп/, 'променљива осц: ТОсцилоскоп;');
  neispravno('x := 1;', /написано латиницом/, 'променљива х: цео;');
  ispravno('HAL_Delay(5); TIM2^.CCR1 := 7; huart2.Instance^.CR1 := а;');
});

test('парсер се завршава и на оштећеном тексту', () => {
  const izvor = citaj('primeri/04-астероиди.txt');
  for (let i = 0; i < izvor.length; i += 97) {
    proveri(izvor.slice(0, i), moduli);
    proveri(izvor.slice(0, i) + izvor.slice(i + 13), moduli);
  }
});

for (const d of ['moduli', 'primeri']) for (const f of srbDatoteke(d)) {
  test(`${d}/${f} је исправан`, () => {
    const t = citaj(`${d}/${f}`);
    assert.deepEqual(proveri(t, moduli).dijagnostike.map((g) => `${red(t, g.od)}: ${g.poruka}`), []);
  });
}

test('сваки јавни део модула има опис', () => {
  for (const m of Object.values(moduli)) {
    const bez = m.simboli.filter((s) => ['potprogram', 'metoda', 'tip'].includes(s.vrsta) && !s.dok && !/преклопљена/.test(s.potpis));
    const dozvoljeno = new Set(['исцртај', 'број_тачака', 'теме']); // описани у основној класи
    assert.deepEqual(bez.filter((s) => !dozvoljeno.has(s.ime)).map((s) => s.pisano), [], m.ime);
  }
});

test('допуњавање зна тип израза испред тачке', async () => {
  const { vidljivi, clanovi, tipIzraza, objasni } = await import('../jezik/kontekst.js');
  const p = proveri(citaj('primeri/03-понг.txt'), moduli), svi = vidljivi(p, moduli);
  assert.equal(tipIzraza(svi, 'осц'), 'тосцилоскоп');
  assert.equal(tipIzraza(svi, 'играчи[1].рекет'), 'тправоугаоник');
  assert.equal(tipIzraza(svi, 'лопта.положај'), 'твектор2');
  assert.equal(tipIzraza(svi, 'ничега'), null);
  const metode = clanovi(svi, 'тосцилоскоп').map((s) => s.ime);
  assert.ok(metode.includes('прикажи') && metode.includes('нацртај'), 'и наслеђене методе');
  assert.match(objasni('прикажи', svi).opis, /х\(т\)/);
  assert.match(objasni('почетак', svi).naslov, /begin/);
});
