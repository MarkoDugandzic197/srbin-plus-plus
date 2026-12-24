// CodeMirror подешен за Србин++: боје, увлачење, допуњавање, грешке и куцање ћирилице.
import { EditorState, Compartment, StateEffect } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, hoverTooltip } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, bracketMatching, indentUnit, indentOnInput, indentService, foldService, foldGutter, codeFolding, foldKeymap } from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, snippetCompletion } from '@codemirror/autocomplete';
import { linter, lintGutter, lintKeymap, forceLinting } from '@codemirror/lint';
import { searchKeymap, highlightSelectionMatches, search } from '@codemirror/search';
import { tags as t, Tag } from '@lezer/highlight';
import { REZERVISANE, STARE_RECI, KONTEKSTUALNE, DIREKTIVE_POTPROGRAMA, TIPOVI, UGRADJENO } from '../../jezik/reci.js';
import { otkucaj } from '../../jezik/slova.js';
import { leksiraj } from '../../jezik/lekser.js';
import { vidljivi, clanovi, tipIzraza, objasni } from '../../jezik/kontekst.js';

const REC = /^[\p{L}_][\p{L}\p{N}_]*/u;
const oznakaBiblioteke = Tag.define(), oznakaCpp = Tag.define();

// ---- боје ----
/** Да ли контекстуална реч (виртуелна, чита, корак…) на овом месту има посебно значење. */
function uKontekstu(r, pre, posle) {
  if (!Object.hasOwn(KONTEKSTUALNE, r)) return false;
  if (DIREKTIVE_POTPROGRAMA.includes(r)) return /;\s*$/.test(pre) && /^\s*[;']/.test(posle);
  if (r === 'чита' || r === 'пише') return /^\s*својство\s/i.test(pre);
  if (r === 'сваки') return /за\s+$/i.test(pre);
  if (r === 'корак') return /:=/.test(pre) && /ради/i.test(posle);
  if (r === 'апсолутно') return /:/.test(pre);
  return /^\s*$/.test(pre) && /^\s*'/.test(posle); // спољни
}
function jezik(bibliotekaIma) {
  return StreamLanguage.define({
    name: 'srbin',
    startState: () => ({ u: null }),
    token(s, st) {
      if (st.u) { // унутар вишередног коментара или цпп/асм блока
        const { kraj, stil } = st.u;
        if (s.match(kraj)) { st.u = null; return stil === 'cpp' ? 'keyword' : stil; }
        while (!s.eol() && !s.match(kraj, false)) s.next();
        return stil;
      }
      if (s.eatSpace()) return null;
      if (s.match('//')) { s.skipToEnd(); return 'comment'; }
      if (s.match('{$')) { st.u = { kraj: '}', stil: 'meta' }; return 'meta'; }
      if (s.match('{')) { st.u = { kraj: '}', stil: 'comment' }; return 'comment'; }
      if (s.match('(*')) { st.u = { kraj: '*)', stil: 'comment' }; return 'comment'; }
      if (s.match(/^'(?:[^']|'')*'?/)) return 'string';
      if (s.match(/^#\d+/)) return 'string';
      if (s.match(/^[$%][0-9a-fа-ф_]+/i) || s.match(/^\d[\d_]*(\.\d+)?([eе][+-]?\d+)?/i)) return 'number';
      const m = s.match(REC);
      if (m) {
        const r = m[0].toLowerCase();
        if (r === 'цпп' || r === 'асм') st.u = { kraj: r === 'цпп' ? /^крајцпп/i : /^крајасм/i, stil: 'cpp' };
        if (Object.hasOwn(REZERVISANE, r) || Object.hasOwn(STARE_RECI, r)) return ['тачно', 'нетачно', 'ништа'].includes(r) ? 'atom' : 'keyword';
        if (Object.hasOwn(TIPOVI, r) || /^Т[А-ЯЂЈЉЊЋЏ][а-яђјљњћџ]/.test(m[0])) return 'typeName'; // ТИме је по договору тип
        if (uKontekstu(r, s.string.slice(0, s.start), s.string.slice(s.pos))) return 'keyword';
        if (/^[a-z_][a-z0-9_]*$/i.test(r)) return 'cpp';
        if (r === 'резултат') return 'keyword';
        const v = Object.hasOwn(UGRADJENO, r) ? 'potprogram' : bibliotekaIma(r, s.string[s.start - 1] === '.');
        return v === 'tip' ? 'typeName' : v ? 'biblioteka' : null;
      }
      s.next();
      return null;
    },
    tokenTable: { biblioteka: oznakaBiblioteke, cpp: oznakaCpp },
    languageData: { commentTokens: { line: '//', block: { open: '{', close: '}' } }, closeBrackets: { brackets: ['(', '[', "'"] }, indentOnInput: /^\s*(крај|до|иначе|почетак|јавно|приватно|заштићено)$/i },
  });
}
export const boje = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--k-rec)', fontWeight: '600' },
  { tag: t.typeName, color: 'var(--k-tip)' },
  { tag: t.atom, color: 'var(--k-broj)' },
  { tag: t.number, color: 'var(--k-broj)' },
  { tag: t.string, color: 'var(--k-niska)' },
  { tag: t.comment, color: 'var(--k-komentar)' },
  { tag: t.meta, color: 'var(--k-cpp)', fontWeight: '600' },
  { tag: oznakaBiblioteke, color: 'var(--k-biblioteka)' },
  { tag: oznakaCpp, color: 'var(--k-cpp)' },
]);
export const izgled = EditorView.theme({
  '&': { height: '100%', fontSize: '15.5px', color: 'var(--mastilo)', backgroundColor: 'var(--papir)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--kod)', lineHeight: '1.55', fontFeatureSettings: '"calt" 0' },
  '.cm-content': { caretColor: 'var(--mastilo)', padding: '10px 0 40vh' },
  '.cm-cursor': { borderLeftColor: 'var(--mastilo)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--papir)', color: 'var(--bledo)', border: 'none', paddingLeft: '4px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--red)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--izbor) !important' },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--izbor) 55%, transparent)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--izbor)', outline: 'none' },
  '.cm-tooltip': { backgroundColor: 'var(--papir)', color: 'var(--mastilo)', border: '1px solid var(--crta)', borderRadius: '8px', boxShadow: '0 8px 24px #0003', overflow: 'hidden' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--kod)', maxHeight: '18em' },
  '.cm-tooltip-autocomplete ul li': { padding: '4px 10px !important' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--izbor)', color: 'var(--mastilo)' },
  '.cm-completionDetail': { fontFamily: 'var(--slova)', fontStyle: 'normal', color: 'var(--bledo)' },
  '.cm-completionInfo, .cm-opis': { fontFamily: 'var(--slova)', fontSize: '15px', maxWidth: '380px', padding: '8px 12px', lineHeight: '1.4' },
  '.cm-opis code': { fontFamily: 'var(--kod)', fontSize: '13.5px', color: 'var(--k-biblioteka)', display: 'block', overflowWrap: 'anywhere' },
  '.cm-diagnostic': { fontFamily: 'var(--slova)', fontSize: '15px', padding: '7px 12px', maxWidth: '420px' },
  '.cm-diagnosticAction': { display: 'block', margin: '6px 0 0', font: 'inherit', fontWeight: '600', padding: '4px 10px', borderRadius: '6px', color: 'var(--na-kucistu)', backgroundColor: 'var(--kuciste)' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--greska)' },
  '.cm-diagnostic-warning': { borderLeftColor: 'var(--upozorenje)' },
  '.cm-panels': { backgroundColor: 'var(--ploca)', color: 'var(--mastilo)', borderColor: 'var(--crta)' },
  '.cm-panel.cm-search': { fontFamily: 'var(--slova)', padding: '8px 12px' },
  '.cm-textfield': { backgroundColor: 'var(--papir)', border: '1px solid var(--crta)', borderRadius: '5px', fontSize: '15px', padding: '5px 8px' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--papir)', border: '1px solid var(--crta)', borderRadius: '5px', fontSize: '15px', padding: '4px 10px' },
  '.cm-panel.cm-search label': { fontSize: '15px' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--izbor)', border: 'none', color: 'inherit', padding: '0 6px' },
});
export const srpski = EditorState.phrases.of({
  Find: 'Нађи', Replace: 'Замени са', next: 'следеће', previous: 'претходно', all: 'означи све', 'match case': 'разликуј велика слова',
  'by word': 'цела реч', regexp: 'регуларни израз', replace: 'замени', 'replace all': 'замени све', close: 'затвори',
  'Go to line': 'Иди на ред', go: 'иди', 'current match': 'тренутно', 'on line': 'у реду', 'replaced $ matches': 'замењено: $',
  'replaced match on line $': 'замењено у реду $', Diagnostics: 'Проблеми', 'No diagnostics': 'Нема проблема', Completions: 'Предлози',
  'folded code': 'сакривен код', 'Folded lines': 'Сакривени редови', 'Unfolded lines': 'Откривени редови', to: 'до', unfold: 'откриј', 'Fold line': 'Сакриј', 'Unfold line': 'Откриј',
});

// ---- увлачење ----
const bezKomentara = (r) => r.replace(/'(?:[^']|'')*'/g, "''").replace(/\{[^}]*\}|\/\/.*$/g, '').trim().toLowerCase();
const OTVARA = /(^|[^\p{L}])(почетак|понављај|слог|цпп|асм|интерфејс|имплементација)$|^(конст|тип|променљива|пром|јавно|приватно|заштићено)$|класа(\([^)]*\))?$|^случај .*од$/u;
const JEDNA = /(^|[^\p{L}])(онда|ради|иначе)$/u;
const uvlacenje = indentService.of((cx, mesto) => {
  const red = cx.state.doc.lineAt(mesto);
  const sad = bezKomentara(red.text.slice(Math.max(0, mesto - red.from)) || red.text);
  const prethodni = [];
  for (let n = cx.state.doc.lineAt(mesto).number - (mesto === red.from || cx.simulatedBreak !== mesto ? 1 : 0); n > 0 && prethodni.length < 2; n--) {
    const l = cx.state.doc.line(n);
    const tekst = bezKomentara(cx.simulatedBreak !== null && l.from <= mesto && l.to >= mesto ? l.text.slice(0, mesto - l.from) : l.text);
    if (tekst) prethodni.push({ tekst, uvlaka: l.text.match(/^\s*/)[0].length });
  }
  const [p, pp] = prethodni;
  if (!p) return 0;
  let k = p.uvlaka;
  if (OTVARA.test(p.tekst)) k += 2;
  else if (JEDNA.test(p.tekst)) k += /^почетак/.test(sad) ? 0 : 2;
  else if (pp && JEDNA.test(pp.tekst) && p.uvlaka > pp.uvlaka) k = pp.uvlaka;
  if (/^(крај|до(?![\p{L}])|јавно|приватно|заштићено)/u.test(sad)) k -= 2;
  if (/^(јавно|приватно|заштићено)/.test(sad) && /класа(\([^)]*\))?$/.test(p.tekst)) k = p.uvlaka;
  return Math.max(0, k);
});

/** Enter после „почетак“, „понављај“ и сл. додаје завршну реч ако недостаје. */
function noviRed(view) {
  const { state } = view, m = state.selection.main;
  if (!m.empty) return false;
  const red = state.doc.lineAt(m.head);
  if (state.sliceDoc(m.head, red.to).trim()) return false;
  const otvara = bezKomentara(red.text).match(/(?:^|[^\p{L}])(почетак|понављај|слог|класа(?:\([^)]*\))?|случај .*од)$/u)?.[1];
  if (!otvara) return false;
  let blokova = 0, petlji = 0, prethodni;
  for (const k of leksiraj(state.doc.toString()).tokeni) {
    if (k.vrsta === 'rec' || k.vrsta === 'znak') {
      if (['почетак', 'слог', 'случај', 'класа'].includes(k.vrednost)) blokova++;
      else if (k.vrednost === 'крај') blokova--;
      else if (k.vrednost === ';' && prethodni === 'класа') blokova--; // најава класе
      else if (k.vrednost === 'понављај') petlji++;
      else if (k.vrednost === 'до' && petlji > 0) petlji--;
    }
    prethodni = k.vrednost;
  }
  const petlja = otvara === 'понављај';
  if (petlja ? petlji <= 0 : blokova <= 0) return false;
  const uvlaka = red.text.match(/^\s*/)[0], pocetak = `\n${uvlaka}  `;
  view.dispatch({ changes: { from: m.head, insert: `${pocetak}\n${uvlaka}${petlja ? 'до ' : 'крај;'}` }, selection: { anchor: m.head + pocetak.length }, scrollIntoView: true, userEvent: 'input' });
  return true;
}

// ---- сакривање блокова ----
const sakrivanje = foldService.of((state, od, do_) => {
  const red = state.doc.lineAt(od), uvlaka = red.text.match(/^\s*/)[0].length;
  if (!/(почетак|понављај|слог|класа(\([^)]*\))?|од)\s*$/iu.test(bezKomentara(red.text))) return null;
  for (let n = red.number + 1; n <= state.doc.lines; n++) {
    const l = state.doc.line(n);
    if (/^\s*(крај|до)(?![\p{L}])/iu.test(l.text) && l.text.match(/^\s*/)[0].length <= uvlaka) return { from: do_, to: l.from - 1 };
  }
  return null;
});

// ---- куцање ћирилице ----
/** Да ли је место у цпп/асм блоку, C++ наредби или упутству, где латиница остаје латиница. */
function uCppDelu(tekst, mesto) {
  const pre = tekst.slice(0, mesto).toLowerCase();
  const u = Math.max(pre.lastIndexOf('{$заглавље'), pre.lastIndexOf('{$одељак'));
  if (u >= 0 && !pre.includes('}', u)) return true;
  if (!/цпп|асм/.test(pre)) return false;
  const zadnji = leksiraj(tekst).tokeni.find((k) => k.vrsta === 'sirovo' && k.od <= mesto && mesto <= k.do && mesto > k.od);
  return Boolean(zadnji);
}
const pismoOdeljak = new Compartment();
const ponovo = StateEffect.define();
const kucanje = (ukljuceno) => pismoOdeljak.of(kucanjeDodatak(ukljuceno));
const kucanjeDodatak = (ukljuceno) => (!ukljuceno ? [] : EditorView.inputHandler.of((view, od, do_, tekst) => {
  if (tekst.length !== 1 || view.composing || !/\p{Script=Latin}/u.test(tekst)) return false;
  const { doc } = view.state;
  const red = doc.lineAt(od);
  if (uCppDelu(doc.toString(), od)) return false;
  const o = otkucaj(od > red.from ? doc.sliceString(od - 1, od) : '', tekst);
  if (!o) return false;
  view.dispatch({
    changes: { from: od - o.brisi, to: do_, insert: o.umetni }, selection: { anchor: od - o.brisi + o.umetni.length },
    userEvent: 'input.type', scrollIntoView: true, annotations: o.brisi ? isolateHistory.of('before') : undefined,
  });
  return true;
}));

// ---- допуњавање ----
const SABLONI = [
  ['ако', 'ако ${услов} онда\nпочетак\n  ${}\nкрај;', 'ако … онда почетак … крај'],
  ['за', 'за ${к} := ${1} до ${10} ради\nпочетак\n  ${}\nкрај;', 'петља са бројачем'],
  ['док', 'док ${услов} ради\nпочетак\n  ${}\nкрај;', 'петља док важи услов'],
  ['понављај', 'понављај\n  ${}\nдо ${услов};', 'петља са условом на крају'],
  ['случај', 'случај ${израз} од\n  ${вредност}: ${};\nкрај;', 'избор међу вредностима'],
  ['процедура', 'процедура ${назив};\nпочетак\n  ${}\nкрај;', 'нова процедура'],
  ['функција', 'функција ${назив}(${х}: ${цео}): ${цео};\nпочетак\n  резултат := ${};\nкрај;', 'нова функција'],
  ['програм', "програм ${Назив};\n\nкористи осцилоскоп;\n\nпроменљива\n  осц: ТОсцилоскоп;\n\nпочетак\n  осц.направи(800, 600);\n  осц.постави_ограничење_слика(60);\n\n  док осц.отворен ради\n  почетак\n    осц.обриши;\n    ${}\n    осц.прикажи;\n  крај;\nкрај.", 'програм за осцилоскоп'],
  ['класа', '${ТНазив} = класа(${ТЦртљиво})\n  приватно\n    ${х, у}: реалан;\n  јавно\n    процедура исцртај(променљива платно: ТПлатно); преклопљена;\n  крај;', 'нова класа'],
].map(([label, s, detail]) => snippetCompletion(s, { label, detail, type: 'text', boost: 1 }));
const UVEK = [
  ...SABLONI,
  ...Object.entries({ ...REZERVISANE, ...KONTEKSTUALNE }).map(([r, v]) => ({ label: r, type: 'keyword', info: v.opis, detail: v.pas === '–' ? '' : v.pas })),
  ...Object.entries(TIPOVI).map(([r, v]) => ({ label: r, type: 'type', info: v.opis, detail: 'тип' })),
  ...Object.entries(UGRADJENO).map(([r, v]) => ({ label: r, type: 'function', info: v.opis, detail: v.oblik.slice(r.length) })),
];
const kaoPredlog = (s) => ({
  label: s.pisano, type: { metoda: 'method', potprogram: 'function', tip: 'type', konstanta: 'constant', vrednost: 'enum', polje: 'property', svojstvo: 'property' }[s.vrsta] ?? 'variable',
  detail: ['metoda', 'potprogram'].includes(s.vrsta) ? s.potpis.slice(s.potpis.indexOf(s.pisano) + s.pisano.length) : s.vrsta === 'tip' ? 'тип' : s.potpis.split(':')[1]?.slice(0, 30) ?? '',
  info: s.dok || undefined,
});
function dopuna(stanjeProvere, moduli) {
  return (cx) => {
    const pre = cx.matchBefore(/[\p{L}\p{N}_]*$/u);
    if (!pre || (pre.from === pre.to && !cx.explicit && cx.state.sliceDoc(pre.from - 1, pre.from) !== '.')) return null;
    if (/^\d/.test(pre.text)) return null;
    const red = cx.state.doc.lineAt(cx.pos).text.slice(0, pre.from - cx.state.doc.lineAt(cx.pos).from);
    if ((red.replace(/''/g, '').match(/'/g)?.length ?? 0) % 2 || /\/\/|\{[^}]*$/.test(red)) return null;
    const p = stanjeProvere(), svi = p ? vidljivi(p, moduli) : [];
    const validFor = /^[\p{L}\p{N}_]*$/u;
    if (red.endsWith('.')) {
      const izraz = red.match(/((?:[\p{L}_][\p{L}\p{N}_]*(?:\[[^\]]*\])?(?:\([^()]*\))?\^?\.)+)$/u)?.[1].slice(0, -1);
      const tip = izraz && tipIzraza(svi, izraz);
      const c = tip ? clanovi(svi, tip) : svi.filter((s) => ['metoda', 'polje', 'svojstvo'].includes(s.vrsta));
      return c.length ? { from: pre.from, options: [...new Map(c.map((s) => [s.ime, kaoPredlog(s)])).values()], validFor } : null;
    }
    const imena = new Map(svi.filter((s) => !(s.vlasnik && s.vrsta !== 'vrednost')).map((s) => [s.ime, kaoPredlog(s)]));
    // Име које се управо декларише није само себи предлог.
    const upravo = p?.simboli.find((s) => s.od === pre.from);
    if (upravo && svi.filter((s) => s.ime === upravo.ime).length === 1) imena.delete(upravo.ime);
    return { from: pre.from, options: [...UVEK, ...imena.values()], validFor };
  };
}

// ---- склапање ----

export function napraviUredjivac({ roditelj, moduli, proveri, priIzmeni, priPomeranju, priProveri, pismoUkljuceno }) {
  let provera = null;
  const biblioteka = new Map(), clanoviBiblioteke = new Set();
  for (const s of Object.values(moduli).flatMap((m) => m.simboli)) if (!s.vlasnik) biblioteka.set(s.ime, s.vrsta); else if (s.vrsta !== 'polje') clanoviBiblioteke.add(s.ime);
  const objasnjenje = hoverTooltip((view, mesto) => {
    const red = view.state.doc.lineAt(mesto);
    let a = mesto - red.from, b = a;
    const slovo = (z) => z && /[\p{L}\p{N}_]/u.test(z);
    while (slovo(red.text[a - 1])) a--;
    while (slovo(red.text[b])) b++;
    const o = a < b && provera && objasni(red.text.slice(a, b), vidljivi(provera, moduli));
    if (!o) return null;
    return { pos: red.from + a, end: red.from + b, above: true, create() {
      const dom = document.createElement('div'); dom.className = 'cm-opis';
      const c = document.createElement('code'); c.textContent = o.naslov; dom.append(c, o.opis ?? '');
      return { dom };
    } };
  });
  const dodaci = (pismo) => [
    lineNumbers(), foldGutter(), codeFolding(), sakrivanje, highlightActiveLine(), highlightActiveLineGutter(), history(), drawSelection(), dropCursor(), rectangularSelection(),
    EditorState.allowMultipleSelections.of(true), indentUnit.of('  '), EditorState.tabSize.of(2), uvlacenje, indentOnInput(), bracketMatching(), closeBrackets(),
    jezik((r, izaTacke) => (izaTacke ? clanoviBiblioteke.has(r) && 'clan' : biblioteka.get(r))), syntaxHighlighting(boje), izgled, srpski, highlightSelectionMatches(), search({ top: true }),
    kucanje(pismo), autocompletion({ override: [dopuna(() => provera, moduli)], icons: false, maxRenderedOptions: 60 }), objasnjenje, lintGutter(),
    linter((view) => {
      provera = proveri(view.state.doc.toString());
      priProveri(provera, view);
      return provera.dijagnostike.map((d) => ({ from: Math.min(d.od, view.state.doc.length), to: Math.min(d.do, view.state.doc.length), severity: d.tezina === 'greska' ? 'error' : 'warning', message: d.poruka, actions: d.zameni ? [{ name: 'Замени свуда', apply: () => zameni(d.zameni) }] : [] }));
    }, { delay: 250, needsRefresh: (u) => u.transactions.some((t) => t.effects.some((e) => e.is(ponovo))) }),
    EditorView.contentAttributes.of({ 'aria-label': 'Програм', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) priIzmeni();
      if (u.selectionSet || u.docChanged) priPomeranju(u.state);
    }),
    keymap.of([{ key: 'Enter', run: noviRed }, ...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...lintKeymap, indentWithTab]),
  ];
  let pismo = pismoUkljuceno;
  const view = new EditorView({ parent: roditelj, state: EditorState.create({ doc: '', extensions: dodaci(pismo) }) });
  const zameni = (lista) => view.dispatch({ changes: lista.map((z) => ({ from: z.od, to: z.do, insert: z.tekst })), userEvent: 'input' });
  return {
    view, zameni,
    novoStanje: (tekst) => EditorState.create({ doc: tekst, extensions: dodaci(pismo) }),
    postaviPismo(v) { pismo = v; view.dispatch({ effects: pismoOdeljak.reconfigure(kucanjeDodatak(v)) }); },
    postaviStanje(stanje) {
      provera = proveri(stanje.doc.toString());
      view.setState(stanje);
      view.dispatch({ effects: pismoOdeljak.reconfigure(kucanjeDodatak(pismo)) });
      priProveri(provera, view); priPomeranju(view.state);
    },
    /** Поново проверава исти текст, на пример кад преводилац нађе још грешака. */
    proveriOpet() { view.dispatch({ effects: ponovo.of(null) }); forceLinting(view); },
    idiNa(mesto) { view.dispatch({ selection: { anchor: mesto }, effects: EditorView.scrollIntoView(mesto, { y: 'center' }) }); view.focus(); },
    umetni(tekst) { const m = view.state.selection.main; view.dispatch({ changes: { from: m.from, to: m.to, insert: tekst }, selection: { anchor: m.from + tekst.length }, scrollIntoView: true, userEvent: 'input' }); view.focus(); },
  };
}
