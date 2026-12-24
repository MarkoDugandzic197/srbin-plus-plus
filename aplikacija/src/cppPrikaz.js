// Преглед преведеног кода: само за читање.
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, drawSelection, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { StreamLanguage, syntaxHighlighting, bracketMatching, foldGutter, codeFolding } from '@codemirror/language';
import { searchKeymap, search, highlightSelectionMatches } from '@codemirror/search';
import { cpp } from '@codemirror/legacy-modes/mode/clike';
import { boje, izgled, srpski } from './uredjivac.js';

export function napraviPrikaz(roditelj) {
  const dodaci = [
    lineNumbers(), foldGutter(), codeFolding(), drawSelection(), highlightActiveLine(), highlightActiveLineGutter(), bracketMatching(), highlightSelectionMatches(), search({ top: true }),
    StreamLanguage.define(cpp), syntaxHighlighting(boje), izgled, srpski, EditorState.readOnly.of(true),
    EditorView.contentAttributes.of({ 'aria-label': 'Преведени C++ код', spellcheck: 'false' }), keymap.of([...defaultKeymap, ...searchKeymap]),
  ];
  const view = new EditorView({ parent: roditelj, state: EditorState.create({ doc: '', extensions: dodaci }) });
  return {
    view,
    /** @param red ред који треба показати, од 1 */
    prikazi(tekst, red = 1) {
      view.setState(EditorState.create({ doc: tekst, extensions: dodaci }));
      const mesto = view.state.doc.line(Math.min(Math.max(1, red), view.state.doc.lines)).from;
      view.dispatch({ selection: { anchor: mesto }, effects: EditorView.scrollIntoView(mesto, { y: red > 1 ? 'center' : 'start' }) });
    },
  };
}
