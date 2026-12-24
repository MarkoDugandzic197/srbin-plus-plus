// CodeMirror за C и C++: исте боје као за Србин++, а грешке стижу од Clang-а.
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, rectangularSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { StreamLanguage, syntaxHighlighting, bracketMatching, foldGutter, codeFolding, foldKeymap, indentUnit, indentOnInput } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion, completeAnyWord, completionKeymap } from '@codemirror/autocomplete';
import { setDiagnostics, lintGutter } from '@codemirror/lint';
import { searchKeymap, search, highlightSelectionMatches } from '@codemirror/search';
import { cpp } from '@codemirror/legacy-modes/mode/clike';
import { boje, izgled, srpski } from '../../aplikacija/src/uredjivac.js';

export function napraviCppUredjivac({ roditelj, priIzmeni, priPomeranju }) {
  const dodaci = [
    lineNumbers(), foldGutter(), codeFolding(), history(), drawSelection(), dropCursor(), rectangularSelection(), EditorState.allowMultipleSelections.of(true),
    highlightActiveLine(), highlightActiveLineGutter(), bracketMatching(), closeBrackets(), indentUnit.of('  '), EditorState.tabSize.of(2), indentOnInput(), highlightSelectionMatches(), search({ top: true }),
    StreamLanguage.define(cpp), syntaxHighlighting(boje), izgled, srpski, lintGutter(), autocompletion({ override: [completeAnyWord], icons: false, activateOnTyping: false }),
    EditorView.contentAttributes.of({ 'aria-label': 'C++ код', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    EditorView.updateListener.of((u) => { if (u.docChanged) priIzmeni(); if (u.selectionSet || u.docChanged) priPomeranju(u.state); }),
    keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
  ];
  const novoStanje = (tekst) => EditorState.create({ doc: tekst, extensions: dodaci });
  const view = new EditorView({ parent: roditelj, state: novoStanje('') });
  return {
    view, novoStanje,
    postaviStanje(s) { view.setState(s); priPomeranju(view.state); },
    /** @param {{ red, kolona, vrsta, poruka }[]} lista */
    greske(lista) {
      const { doc } = view.state;
      view.dispatch(setDiagnostics(view.state, lista.filter((g) => g.red).map((g) => {
        const l = doc.line(Math.min(g.red, doc.lines)), od = Math.min(l.from + Math.max(0, g.kolona - 1), l.to), rec = doc.sliceString(od, l.to).match(/^[\w]+|^\S/)?.[0].length ?? 0;
        return { from: od, to: od + rec, severity: g.vrsta === 'error' ? 'error' : 'warning', message: g.poruka };
      })));
    },
    idiNa(red, kolona = 1) { const l = view.state.doc.line(Math.max(1, Math.min(red, view.state.doc.lines))), m = Math.min(l.from + kolona - 1, l.to); view.dispatch({ selection: { anchor: m }, effects: EditorView.scrollIntoView(m, { y: 'center' }) }); view.focus(); },
  };
}
