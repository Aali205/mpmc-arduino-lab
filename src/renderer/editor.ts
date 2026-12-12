/**
 * Code editor: CodeMirror 6 with C++ highlighting, line numbers, live error
 * checking while typing (red wavy underline + hover note with the fix, see
 * src/lint/sketchLint.ts) and compiler diagnostics after a Verify/Upload.
 */
import { cpp } from '@codemirror/lang-cpp';
import { forceLinting, lintGutter, linter, setDiagnostics as cmSetDiagnostics, type Action, type Diagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { basicSetup } from 'codemirror';
import { lintSketch } from '../lint/sketchLint';

export interface EditorDiagnostic {
  line: number;
  column: number;
  message: string;
}

export interface Editor {
  getValue(): string;
  setValue(text: string): void;
  /** compiler errors: shown until the text changes */
  setDiagnostics(d: EditorDiagnostic[]): void;
  clearDiagnostics(): void;
  /** re-run the live checker (e.g. after a language switch, so notes change language) */
  relint(): void;
  focus(): void;
}

export interface EditorOptions {
  /** language of the live notes */
  lang: () => 'en' | 'ar';
  /** label of the quick-fix button */
  fixLabel: () => string;
}

const theme = EditorView.theme({
  '&': { backgroundColor: '#0d1424', height: '100%' },
  '.cm-gutters': { backgroundColor: '#0d1424', borderRight: '1px solid #223252' },
  '.cm-activeLineGutter': { backgroundColor: '#172540' },
  '.cm-activeLine': { backgroundColor: 'rgba(23,37,64,0.5)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy #ef4444', textDecorationSkipInk: 'none' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy #f59e0b', textDecorationSkipInk: 'none' },
  '.cm-tooltip': { backgroundColor: '#111a2e', border: '1px solid #2a3a5c', borderRadius: '8px', color: '#e2e8f0' },
  '.cm-tooltip-lint': { maxWidth: '460px' },
  '.cm-diagnostic': { padding: '6px 10px', borderLeftWidth: '4px', fontFamily: 'Segoe UI, Tahoma, system-ui, sans-serif', fontSize: '13px', lineHeight: '1.5' },
  '.cm-diagnostic-error': { borderLeftColor: '#ef4444' },
  '.cm-diagnostic-warning': { borderLeftColor: '#f59e0b' },
  '.cm-diagnosticAction': { backgroundColor: '#0f766e', color: '#ccfbf1', borderRadius: '6px', padding: '2px 8px', marginInlineStart: '0', marginTop: '4px', cursor: 'pointer' },
  '.cm-lint-note .what': { fontWeight: '600' },
  '.cm-lint-note .how': { color: '#99f6e4', whiteSpace: 'pre-wrap', marginTop: '2px' },
  '.cm-lint-note .how b': { color: '#5eead4', fontWeight: '600' },
  '.cm-lint-note .compiler': { color: '#fca5a5', fontFamily: 'Consolas, monospace', fontSize: '12px' },
  '.cm-lint-marker-error, .cm-lint-marker-warning': { width: '0.9em', height: '0.9em' },
});

export function createEditor(host: HTMLElement, opts: EditorOptions): Editor {
  host.querySelector('textarea')?.remove();

  /** compiler diagnostics stay only while the text that was compiled is unchanged */
  let compiled: { text: string; items: EditorDiagnostic[] } | null = null;

  const note = (what: string, how: string, rtl: boolean): (() => HTMLElement) => () => {
    const box = document.createElement('div');
    box.className = 'cm-lint-note';
    box.dir = rtl ? 'rtl' : 'ltr';
    const a = document.createElement('div');
    a.className = 'what';
    a.textContent = what;
    const b = document.createElement('div');
    b.className = 'how';
    const label = document.createElement('b');
    label.textContent = rtl ? 'الصواب: ' : 'How to fix: ';
    b.append(label, document.createTextNode(how));
    box.append(a, b);
    return box;
  };

  const liveSource = (view: EditorView): Diagnostic[] => {
    const doc = view.state.doc;
    const text = doc.toString();
    const lang = opts.lang();
    const out: Diagnostic[] = [];
    for (const i of lintSketch(text)) {
      if (i.line < 1 || i.line > doc.lines) continue;
      const line = doc.line(i.line);
      const from = Math.min(line.to, line.from + i.from);
      const to = Math.max(from + (from === line.to ? 0 : 1), Math.min(line.to, line.from + i.to));
      const actions: Action[] = [];
      if (i.replacement !== undefined) {
        const replacement = i.replacement;
        actions.push({
          name: opts.fixLabel(),
          apply(v, f, t) {
            v.dispatch({ changes: { from: f, to: t, insert: replacement } });
          },
        });
      }
      out.push({
        from,
        to,
        severity: i.severity,
        message: `${i.message[lang]}\n${i.fix[lang]}`,
        renderMessage: note(i.message[lang], i.fix[lang], lang === 'ar'),
        actions,
      });
    }
    if (compiled && compiled.text === text) {
      for (const x of compiled.items) {
        const line = doc.line(Math.max(1, Math.min(doc.lines, x.line)));
        const el = (): HTMLElement => {
          const box = document.createElement('div');
          box.className = 'cm-lint-note';
          box.dir = 'ltr';
          const a = document.createElement('div');
          a.className = 'compiler';
          a.textContent = x.message;
          box.append(a);
          return box;
        };
        out.push({ from: line.from, to: line.to, severity: 'error', message: x.message, renderMessage: el });
      }
    }
    return out;
  };

  const view = new EditorView({
    state: EditorState.create({
      doc: '',
      extensions: [
        basicSetup,
        keymap.of([indentWithTab]),
        cpp(),
        oneDark,
        theme,
        EditorState.tabSize.of(2),
        linter(liveSource, { delay: 350 }),
        lintGutter(),
      ],
    }),
    parent: host,
  });

  return {
    getValue: () => view.state.doc.toString(),
    setValue: (text) => {
      compiled = null;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    setDiagnostics: (d) => {
      compiled = { text: view.state.doc.toString(), items: d };
      view.dispatch(cmSetDiagnostics(view.state, liveSource(view)));
      if (d[0]) {
        const line = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, d[0].line)));
        view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
      }
    },
    clearDiagnostics: () => {
      compiled = null;
      forceLinting(view);
    },
    relint: () => forceLinting(view),
    focus: () => view.focus(),
  };
}
