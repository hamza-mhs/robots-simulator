// CodeMirror 6 editor for Arduino sketches: C++ highlighting, line numbers, search, bracket matching,
// undo history, plus two kinds of line marks: the lines that talk to the selected part, and an error line.
import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, StateEffect, StateField, RangeSetBuilder, Compartment } from '@codemirror/state';
import { Decoration, keymap, type DecorationSet } from '@codemirror/view';
import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const setMarks = StateEffect.define<{ part: number[]; error: number | null }>();
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) {
      const b = new RangeSetBuilder<Decoration>();
      const all = [...new Set([...e.value.part, ...(e.value.error ? [e.value.error] : [])])].sort((x, y) => x - y);
      for (const n of all) {
        if (n < 1 || n > tr.state.doc.lines) continue;
        const line = tr.state.doc.line(n);
        b.add(line.from, line.from, Decoration.line({ class: n === e.value.error ? 'cm-err-line' : 'cm-part-line' }));
      }
      deco = b.finish();
    }
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});

const theme = EditorView.theme({
  '&': { color: '#e6e6e9', backgroundColor: '#0f0f11', fontSize: '13.5px', height: '100%' },
  '.cm-content': { fontFamily: 'var(--mono)', caretColor: '#fff', padding: '8px 0' },
  '.cm-gutters': { backgroundColor: '#0f0f11', color: '#5d5f66', border: 'none', borderRight: '1px solid #222226' },
  '.cm-activeLine': { backgroundColor: '#ffffff08' }, '.cm-activeLineGutter': { backgroundColor: '#ffffff08', color: '#c9c9ce' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#3b5bdb55 !important' },
  '.cm-cursor': { borderLeftColor: '#fff' },
  '.cm-part-line': { backgroundColor: '#8af0ae14', boxShadow: 'inset 3px 0 0 #8af0ae' },
  '.cm-err-line': { backgroundColor: '#e2483d22', boxShadow: 'inset 3px 0 0 #e2483d' },
  '.cm-panels': { backgroundColor: '#151518', color: '#e6e6e9' },
  '.cm-searchMatch': { backgroundColor: '#f2c23055' },
  '.cm-tooltip': { backgroundColor: '#151518', border: '1px solid #34343a' },
}, { dark: true });
const hl = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier], color: '#c792ea' },
  { tag: [t.typeName, t.standard(t.typeName)], color: '#82aaff' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#ffcb6b' },
  { tag: [t.number, t.bool], color: '#f78c6c' },
  { tag: [t.string], color: '#c3e88d' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#6b6e76', fontStyle: 'italic' },
  { tag: [t.processingInstruction, t.macroName], color: '#89ddff' },
  { tag: [t.constant(t.variableName)], color: '#f78c6c' },
]);

export default function CodeEditor({ value, onChange, partLines = [], errorLine = null, readOnly = false, onRun, label = 'Arduino sketch' }: {
  value: string; onChange?: (v: string) => void; partLines?: number[]; errorLine?: number | null; readOnly?: boolean; onRun?: () => void; label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cb = useRef({ onChange, onRun });
  useEffect(() => { cb.current = { onChange, onRun }; });
  const ro = useRef(new Compartment());
  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup, cpp(), theme, syntaxHighlighting(hl), markField,
          ro.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
          keymap.of([{ key: 'Mod-Enter', run: () => { cb.current.onRun?.(); return true; } }]),
          EditorView.updateListener.of(u => { if (u.docChanged) cb.current.onChange?.(u.state.doc.toString()); }),
          EditorView.contentAttributes.of({ 'aria-label': label }),
        ],
      }),
    });
    view.current = v;
    return () => { v.destroy(); view.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // outside changes (Reset, Load this code): replace the document without losing the editor
  useEffect(() => {
    const v = view.current; if (!v) return;
    const cur = v.state.doc.toString();
    if (cur !== value) v.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
  }, [value]);
  useEffect(() => { view.current?.dispatch({ effects: ro.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) }); }, [readOnly]);
  useEffect(() => {
    const v = view.current; if (!v) return;
    v.dispatch({ effects: setMarks.of({ part: partLines, error: errorLine }) });
    const first = partLines[0] ?? errorLine;
    if (first && first <= v.state.doc.lines) v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(first).from, { y: 'center' }) });
  }, [partLines.join(','), errorLine]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="cm-host" ref={host} />;
}
