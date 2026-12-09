/**
 * Code editor: CodeMirror 6 with C++ highlighting, line numbers and compiler
 * diagnostics shown as lint markers on the offending lines.
 */
import { cpp } from '@codemirror/lang-cpp';
import { setDiagnostics as cmSetDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { basicSetup } from 'codemirror';

export interface EditorDiagnostic {
  line: number;
  column: number;
  message: string;
}

export interface Editor {
  getValue(): string;
  setValue(text: string): void;
  setDiagnostics(d: EditorDiagnostic[]): void;
  clearDiagnostics(): void;
  focus(): void;
}

const theme = EditorView.theme({
  '&': { backgroundColor: '#0d1424', height: '100%' },
  '.cm-gutters': { backgroundColor: '#0d1424', borderRight: '1px solid #223252' },
  '.cm-activeLineGutter': { backgroundColor: '#172540' },
  '.cm-activeLine': { backgroundColor: 'rgba(23,37,64,0.5)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy #ef4444' },
});

export function createEditor(host: HTMLElement): Editor {
  host.querySelector('textarea')?.remove();
  const view = new EditorView({
    state: EditorState.create({
      doc: '',
      extensions: [basicSetup, keymap.of([indentWithTab]), cpp(), oneDark, theme, EditorState.tabSize.of(2)],
    }),
    parent: host,
  });

  const toCm = (d: EditorDiagnostic[]): Diagnostic[] => {
    const doc = view.state.doc;
    const out: Diagnostic[] = [];
    for (const x of d) {
      const lineNo = Math.max(1, Math.min(doc.lines, x.line));
      const line = doc.line(lineNo);
      out.push({ from: line.from, to: line.to, severity: 'error', message: x.message });
    }
    return out;
  };

  return {
    getValue: () => view.state.doc.toString(),
    setValue: (text) => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    setDiagnostics: (d) => {
      view.dispatch(cmSetDiagnostics(view.state, toCm(d)));
      if (d[0]) {
        const line = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, d[0].line)));
        view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
      }
    },
    clearDiagnostics: () => view.dispatch(cmSetDiagnostics(view.state, [])),
    focus: () => view.focus(),
  };
}
