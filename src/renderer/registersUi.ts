/**
 * The Registers tab: an assembly editor, the machine-code listing, a register
 * board with seven-segment digits and bit lamps, the flags, memory and I/O
 * ports, and a timeline the student can play (one step a second), pause and
 * walk forwards and backwards through. Every step is explained in words.
 */
import { indentWithTab } from '@codemirror/commands';
import { StreamLanguage } from '@codemirror/language';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { buildRegCustom, isRegCustom, nextRegCustomId, parseRegCustomList, toRegInput, type RegCustomExperiment } from '../experiments/regCustom';
import { REG_EXPERIMENTS, REG_TEMPLATE, type RegCheck, type RegExperiment } from '../experiments/registers';
import { assemble, type Program } from '../registers/assembler';
import type { RegName, Regs, StepRecord } from '../registers/cpu';
import { hex2, hex4, MNEMONICS, PAIR_NAMES, PUSH_NAMES, REG_NAMES } from '../registers/isa';
import { MAX_STEPS, Timeline } from '../registers/timeline';
import { getLang, onLangChange, otherLang, t, tm } from './i18n';

const KEY_EXP = 'mpmc.reg.exp';
const KEY_DONE = 'mpmc.reg.done';
const KEY_CUSTOM = 'mpmc.reg.custom';
const keySrc = (id: string): string => `mpmc.reg.src.${id}`;

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const SVG_NS = 'http://www.w3.org/2000/svg';
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

// ------------------------------------------------------------------ syntax highlighting
const REGISTER_WORDS = new Set<string>([...REG_NAMES, ...PAIR_NAMES, ...PUSH_NAMES]);
const DIRECTIVES = new Set(['ORG', 'EQU', 'SET', 'DB', 'DW', 'DS', 'END']);
const asmLanguage = StreamLanguage.define<{ sol: boolean }>({
  startState: () => ({ sol: true }),
  token(stream, state) {
    if (stream.sol()) state.sol = true;
    if (stream.eatSpace()) return null;
    if (stream.peek() === ';') {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^'(?:[^']|'')*'/)) return 'string';
    if (stream.match(/^[0-9][0-9A-Fa-f]*[HhDdOoQqBb]?\b/)) return 'number';
    if (stream.match(/^[A-Za-z?@_][A-Za-z0-9?@_]*:/)) {
      state.sol = false;
      return 'labelName';
    }
    const word = stream.match(/^[A-Za-z?@_$][A-Za-z0-9?@_$]*/);
    if (word) {
      const w = (word as RegExpMatchArray)[0].toUpperCase();
      if (MNEMONICS.has(w)) {
        state.sol = false;
        return 'keyword';
      }
      if (DIRECTIVES.has(w)) {
        state.sol = false;
        return 'meta';
      }
      if (REGISTER_WORDS.has(w)) return 'atom';
      if (state.sol) {
        state.sol = false;
        return 'labelName';
      }
      return 'variableName';
    }
    stream.next();
    return null;
  },
});

const editorTheme = EditorView.theme({
  '&': { backgroundColor: '#0d1424', height: '100%' },
  '.cm-gutters': { backgroundColor: '#0d1424', borderRight: '1px solid #223252' },
  '.cm-activeLineGutter': { backgroundColor: '#172540' },
  '.cm-activeLine': { backgroundColor: 'rgba(23,37,64,0.5)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy #ef4444', textDecorationSkipInk: 'none' },
  '.cm-tooltip': { backgroundColor: '#111a2e', border: '1px solid #2a3a5c', borderRadius: '8px', color: '#e2e8f0' },
  '.cm-diagnostic': { padding: '6px 10px', borderLeftWidth: '4px', fontFamily: 'Segoe UI, Tahoma, system-ui, sans-serif', fontSize: '13px' },
  '.cm-diagnostic-error': { borderLeftColor: '#ef4444' },
});

// ------------------------------------------------------------------ the register board (SVG)
const DIG_W = 20;
const DIG_H = 34;
/** segments lit for each hex digit (a top, b top-right, c bottom-right, d bottom, e bottom-left, f top-left, g middle) */
const SEGS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];
const FLAGS = ['S', 'Z', 'AC', 'P', 'CY'] as const;
type Flag = (typeof FLAGS)[number];
const FLAG_KEY: Record<Flag, keyof Regs> = { S: 's', Z: 'z', AC: 'ac', P: 'p', CY: 'cy' };
type Reg8 = 'A' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L';
const REG8_KEY: Record<Reg8, keyof Regs> = { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e', H: 'h', L: 'l' };
const LEFT = 16;
const RIGHT = 266;
const ROWS = [14, 98, 182, 266, 350];
const MEM_Y = 436;
const BOARD_W = 520;
const BOARD_H = 492;
/** where each node sits, for the data arrows */
const NODE: Record<RegName, [number, number]> = {
  A: [LEFT + 72, ROWS[0]! + 27],
  F: [RIGHT + 110, ROWS[0]! + 24],
  B: [LEFT + 72, ROWS[1]! + 27],
  C: [RIGHT + 72, ROWS[1]! + 27],
  D: [LEFT + 72, ROWS[2]! + 27],
  E: [RIGHT + 72, ROWS[2]! + 27],
  H: [LEFT + 72, ROWS[3]! + 27],
  L: [RIGHT + 72, ROWS[3]! + 27],
  SP: [LEFT + 100, ROWS[4]! + 27],
  PC: [RIGHT + 100, ROWS[4]! + 27],
  M: [BOARD_W / 2, MEM_Y + 20],
};

interface Digit {
  segs: Record<string, SVGRectElement>;
}

function makeDigit(x: number, y: number): { g: SVGGElement; d: Digit } {
  const g = svg('g', { class: 'digit', transform: `translate(${x} ${y}) skewX(-6)` });
  const w = DIG_W;
  const h = DIG_H;
  const th = 4;
  const half = h / 2 - 5;
  const rects: Record<string, [number, number, number, number]> = {
    a: [3, 0, w - 6, th],
    b: [w - th, 3, th, half],
    c: [w - th, h / 2 + 2, th, half],
    d: [3, h - th, w - 6, th],
    e: [0, h / 2 + 2, th, half],
    f: [0, 3, th, half],
    g: [3, h / 2 - 2, w - 6, th],
  };
  const segs: Record<string, SVGRectElement> = {};
  for (const [k, [rx, ry, rw, rh]] of Object.entries(rects)) {
    const r = svg('rect', { x: rx, y: ry, width: rw, height: rh, rx: 1.5, class: 'seg' });
    segs[k] = r;
    g.appendChild(r);
  }
  return { g, d: { segs } };
}

function setDigit(d: Digit, v: number): void {
  const on = SEGS[v & 0xf]!;
  for (const [k, r] of Object.entries(d.segs)) r.classList.toggle('on', on.includes(k));
}

interface RegBlock {
  g: SVGGElement;
  digits: Digit[];
  bits: SVGCircleElement[];
  dec: SVGTextElement;
}

class Board {
  readonly root: SVGSVGElement;
  private flows: SVGGElement;
  private regs8 = new Map<Reg8, RegBlock>();
  private regs16 = new Map<'SP' | 'PC', RegBlock>();
  private flags = new Map<Flag, SVGCircleElement>();
  private memText: SVGTextElement;
  private memBox: SVGRectElement;
  private prev: Regs | null = null;
  private flowTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(host: HTMLElement) {
    this.root = svg('svg', { viewBox: `0 0 ${BOARD_W} ${BOARD_H}`, class: 'reg-svg', role: 'img' });
    const defs = svg('defs');
    const pattern = svg('pattern', { id: 'reg-grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' });
    pattern.appendChild(svg('path', { d: 'M 20 0 L 0 0 0 20', fill: 'none', stroke: '#15213a', 'stroke-width': 1 }));
    defs.appendChild(pattern);
    const marker = svg('marker', { id: 'reg-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    marker.appendChild(svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'arrow-head' }));
    defs.appendChild(marker);
    this.root.appendChild(defs);
    this.root.appendChild(svg('rect', { x: 0, y: 0, width: BOARD_W, height: BOARD_H, rx: 14, class: 'board-bg' }));
    this.root.appendChild(svg('rect', { x: 0, y: 0, width: BOARD_W, height: BOARD_H, rx: 14, fill: 'url(#reg-grid)' }));

    const pairs: [Reg8, Reg8 | 'F'][] = [
      ['A', 'F'],
      ['B', 'C'],
      ['D', 'E'],
      ['H', 'L'],
    ];
    pairs.forEach(([l, r], i) => {
      this.regs8.set(l, this.block8(l, LEFT, ROWS[i]!));
      if (r === 'F') this.flagsBlock(RIGHT, ROWS[0]!);
      else this.regs8.set(r, this.block8(r, RIGHT, ROWS[i]!));
    });
    this.regs16.set('SP', this.block16('SP', LEFT, ROWS[4]!));
    this.regs16.set('PC', this.block16('PC', RIGHT, ROWS[4]!));

    const mg = svg('g', { class: 'node mem', id: 'rg-M' });
    this.memBox = svg('rect', { x: LEFT, y: MEM_Y, width: BOARD_W - 2 * LEFT, height: 40, rx: 10, class: 'node-bg' });
    mg.appendChild(this.memBox);
    mg.appendChild(svg('text', { x: LEFT + 14, y: MEM_Y + 27, class: 'reg-label' })).textContent = 'M';
    this.memText = svg('text', { x: BOARD_W / 2 + 10, y: MEM_Y + 26, class: 'mem-text', 'text-anchor': 'middle' });
    mg.appendChild(this.memText);
    this.root.appendChild(mg);

    this.flows = svg('g', { class: 'flows' });
    this.root.appendChild(this.flows);
    host.replaceChildren(this.root);
  }

  private block8(name: Reg8, x: number, y: number): RegBlock {
    const g = svg('g', { class: 'node reg8', id: `rg-${name}` });
    g.appendChild(svg('rect', { x, y, width: 238, height: 72, rx: 10, class: 'node-bg' }));
    g.appendChild(svg('text', { x: x + 14, y: y + 37, class: 'reg-label' })).textContent = name;
    const digits: Digit[] = [];
    for (let i = 0; i < 2; i++) {
      const { g: dg, d } = makeDigit(x + 46 + i * 28, y + 9);
      g.appendChild(dg);
      digits.push(d);
    }
    g.appendChild(svg('text', { x: x + 106, y: y + 39, class: 'reg-h' })).textContent = 'H';
    const bits: SVGCircleElement[] = [];
    for (let b = 7; b >= 0; b--) {
      const c = svg('circle', { cx: x + 48 + (7 - b) * 11, cy: y + 58, r: 3.6, class: 'bit' });
      g.appendChild(c);
      bits.push(c);
    }
    g.appendChild(svg('text', { x: x + 48 + 8 * 11 + 6, y: y + 61, class: 'bit-label' })).textContent = 'bits 7..0';
    const dec = svg('text', { x: x + 226, y: y + 39, class: 'reg-dec', 'text-anchor': 'end' });
    g.appendChild(dec);
    this.root.appendChild(g);
    return { g, digits, bits, dec };
  }

  private block16(name: 'SP' | 'PC', x: number, y: number): RegBlock {
    const g = svg('g', { class: 'node reg16', id: `rg-${name}` });
    g.appendChild(svg('rect', { x, y, width: 238, height: 72, rx: 10, class: 'node-bg' }));
    g.appendChild(svg('text', { x: x + 14, y: y + 37, class: 'reg-label' })).textContent = name;
    const digits: Digit[] = [];
    for (let i = 0; i < 4; i++) {
      const { g: dg, d } = makeDigit(x + 62 + i * 28, y + 9);
      g.appendChild(dg);
      digits.push(d);
    }
    g.appendChild(svg('text', { x: x + 178, y: y + 39, class: 'reg-h' })).textContent = 'H';
    const dec = svg('text', { x: x + 226, y: y + 62, class: 'reg-dec', 'text-anchor': 'end' });
    g.appendChild(dec);
    g.appendChild(svg('text', { x: x + 62, y: y + 62, class: 'bit-label' })).textContent = name === 'SP' ? 'stack pointer' : 'program counter';
    this.root.appendChild(g);
    return { g, digits, bits: [], dec };
  }

  private flagsBlock(x: number, y: number): void {
    const g = svg('g', { class: 'node flags', id: 'rg-F' });
    g.appendChild(svg('rect', { x, y, width: 238, height: 72, rx: 10, class: 'node-bg' }));
    g.appendChild(svg('text', { x: x + 14, y: y + 37, class: 'reg-label small' })).textContent = 'F';
    FLAGS.forEach((f, i) => {
      const cx = x + 62 + i * 42;
      const lamp = svg('circle', { cx, cy: y + 27, r: 9, class: 'lamp', id: `fl-${f}` });
      g.appendChild(lamp);
      this.flags.set(f, lamp);
      g.appendChild(svg('text', { x: cx, y: y + 58, class: 'flag-label', 'text-anchor': 'middle' })).textContent = f;
    });
    this.root.appendChild(g);
  }

  /** show a register set; registers that differ from the last shown set flash */
  render(r: Regs, memAddr: number | undefined, memValue: number | undefined): void {
    const prev = this.prev;
    for (const [name, blk] of this.regs8) {
      const v = r[REG8_KEY[name]] as number;
      setDigit(blk.digits[0]!, v >> 4);
      setDigit(blk.digits[1]!, v & 0xf);
      blk.bits.forEach((c, i) => c.classList.toggle('on', ((v >> (7 - i)) & 1) === 1));
      blk.dec.textContent = String(v);
      this.flash(blk.g, prev !== null && (prev[REG8_KEY[name]] as number) !== v);
    }
    for (const [name, blk] of this.regs16) {
      const v = name === 'SP' ? r.sp : r.pc;
      for (let i = 0; i < 4; i++) setDigit(blk.digits[i]!, (v >> (12 - 4 * i)) & 0xf);
      blk.dec.textContent = String(v);
      this.flash(blk.g, prev !== null && (name === 'SP' ? prev.sp : prev.pc) !== v);
    }
    let flagChanged = false;
    for (const f of FLAGS) {
      const v = r[FLAG_KEY[f]] as number;
      const lamp = this.flags.get(f)!;
      lamp.classList.toggle('on', v === 1);
      const changed = prev !== null && (prev[FLAG_KEY[f]] as number) !== v;
      lamp.classList.toggle('changed', changed);
      if (changed) flagChanged = true;
    }
    this.flash(document.getElementById('rg-F') as unknown as SVGGElement, flagChanged);
    if (memAddr !== undefined && memValue !== undefined) {
      this.memText.textContent = `M[${hex4(memAddr)}H] = ${hex2(memValue)}H`;
      this.memBox.classList.add('active');
    } else {
      this.memText.textContent = `M[....H]`;
      this.memBox.classList.remove('active');
    }
    this.prev = { ...r };
  }

  private flash(g: SVGGElement | null, on: boolean): void {
    if (!g) return;
    g.classList.remove('changed');
    if (on) {
      // restart the CSS animation
      void g.getBoundingClientRect();
      g.classList.add('changed');
    }
  }

  /** forget the previous values (a new program): nothing flashes on the next render */
  reset(): void {
    this.prev = null;
    this.clearFlows();
  }

  clearFlows(): void {
    this.flows.replaceChildren();
    if (this.flowTimer) clearTimeout(this.flowTimer);
    this.flowTimer = null;
  }

  /** arrows for one step; back = the undo direction (destination → source, amber) */
  showFlows(rec: StepRecord, back: boolean): void {
    this.clearFlows();
    const from = rec.from.length ? rec.from : (['PC'] as RegName[]);
    const to = rec.to;
    if (!to.length) return;
    const pairs: [RegName, RegName][] = [];
    for (const f of from) for (const d of to) if (f !== d && pairs.length < 4) pairs.push(back ? [d, f] : [f, d]);
    if (!pairs.length) return;
    pairs.forEach(([a, b], i) => {
      const [x1, y1] = NODE[a];
      const [x2, y2] = NODE[b];
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const bend = 28 + i * 10;
      const cx = mx - (dy / len) * bend;
      const cy = my + (dx / len) * bend;
      const id = `flow-${i}`;
      const path = svg('path', { id, d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`, class: `flow ${back ? 'back' : ''}`, 'marker-end': 'url(#reg-arrow)' });
      this.flows.appendChild(path);
      const packet = svg('circle', { r: 5.5, class: `packet ${back ? 'back' : ''}` });
      const motion = svg('animateMotion', { dur: '0.7s', begin: 'indefinite', fill: 'freeze', calcMode: 'spline', keySplines: '0.3 0 0.2 1', keyTimes: '0;1' });
      const mpath = svg('mpath');
      mpath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `#${id}`);
      mpath.setAttribute('href', `#${id}`);
      motion.appendChild(mpath);
      packet.appendChild(motion);
      this.flows.appendChild(packet);
      (motion as unknown as { beginElement: () => void }).beginElement();
    });
    this.flowTimer = setTimeout(() => this.clearFlows(), 1600);
  }
}

// ------------------------------------------------------------------ the tab
export interface RegistersUi {
  timeline: Timeline;
  getSource(): string;
  setSource(text: string): void;
  load(): Program;
  runToEnd(): void;
  stepForward(): void;
  stepBack(): void;
  goTo(n: number): void;
  play(): void;
  pause(): void;
  selectExperiment(id: string): void;
  solution(): void;
  newProgram(): void;
  check(): { ok: boolean; lines: string[] };
  /** the student's own register experiments */
  openCustomDialog(id: string | null): void;
  saveCustomDialog(): boolean;
  deleteCustom(id: string): void;
  getCustoms(): readonly RegCustomExperiment[];
  currentId(): string;
  /** the pane became visible */
  shown(): void;
}

export function setupRegisters(pane: HTMLElement): RegistersUi {
  const tl = new Timeline();
  const board = new Board($('reg-board'));
  const listingHost = $('reg-listing');
  const errorsHost = $('reg-errors');
  const memHost = $('reg-mem');
  const portsHost = $('reg-ports');
  const expList = $<HTMLUListElement>('reg-exp-list');
  const expDesc = $('reg-exp-desc');
  const checkOut = $('reg-check-out');
  const slider = $<HTMLInputElement>('reg-slider');
  const stepLabel = $('reg-step');
  const tstates = $('reg-tstates');
  const instr = $('reg-instr');
  const explain = $('reg-explain');
  const explainAlt = $('reg-explain-alt');
  const nextLine = $('reg-next');
  const btnPlay = $<HTMLButtonElement>('reg-play');
  const btnBack = $<HTMLButtonElement>('reg-back');
  const btnFwd = $<HTMLButtonElement>('reg-fwd');
  const btnFirst = $<HTMLButtonElement>('reg-first');
  const btnLast = $<HTMLButtonElement>('reg-last');
  const gotoInput = $<HTMLInputElement>('reg-goto');
  const speed = $<HTMLSelectElement>('reg-speed');

  let program: Program | null = null;
  let customs: RegCustomExperiment[] = parseRegCustomList(localStorage.getItem(KEY_CUSTOM));
  const saveCustoms = (): void => localStorage.setItem(KEY_CUSTOM, JSON.stringify(customs));
  const allExperiments = (): readonly RegExperiment[] => [...REG_EXPERIMENTS, ...customs];
  const expById = (id: string): RegExperiment | undefined => allExperiments().find((e) => e.id === id);
  let currentId = localStorage.getItem(KEY_EXP) ?? REG_EXPERIMENTS[0]!.id;
  if (!expById(currentId)) currentId = REG_EXPERIMENTS[0]!.id;
  const done = new Set<string>(JSON.parse(localStorage.getItem(KEY_DONE) ?? '[]') as string[]);
  /** bytes the student typed into the memory grid (kept across loads) */
  const userMem = new Map<number, number>();
  let memBase = 0x2000;
  let lastCheck: { ok: boolean; items: { text: string; ok: boolean }[] } | null = null;
  let portsSeen = new Set<number>();

  // ---- editor
  const editorHost = $('reg-editor');
  let liveTimer: ReturnType<typeof setTimeout> | null = null;
  const view = new EditorView({
    state: EditorState.create({
      doc: '',
      extensions: [
        basicSetup,
        keymap.of([indentWithTab]),
        asmLanguage,
        oneDark,
        editorTheme,
        lintGutter(),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          if (liveTimer) clearTimeout(liveTimer);
          liveTimer = setTimeout(() => {
            liveTimer = null;
            const p = assemble(view.state.doc.toString());
            showErrors(p);
            localStorage.setItem(keySrc(currentId), view.state.doc.toString());
          }, 250);
        }),
      ],
    }),
    parent: editorHost,
  });
  const getSource = (): string => view.state.doc.toString();
  const setSource = (text: string): void => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  };

  function showErrors(p: Program): void {
    const diags: Diagnostic[] = [];
    for (const e of p.errors) {
      const line = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, e.line)));
      diags.push({ from: line.from, to: line.to, severity: 'error', message: `${e.message.en}\n${e.message.ar}` });
    }
    view.dispatch(setDiagnostics(view.state, diags));
    errorsHost.replaceChildren();
    if (p.errors.length) {
      for (const e of p.errors) {
        const row = el('div', 'err');
        row.append(el('b', '', t('regLine', { n: e.line })), document.createTextNode(` ${tm(e.message)}`));
        errorsHost.appendChild(row);
      }
    } else {
      const bytes = p.image.reduce((s, b) => s + b.bytes.length, 0);
      errorsHost.appendChild(el('div', 'ok', t('regAssembled', { bytes, entry: `${hex4(p.entry)}H` })));
    }
  }

  // ---- listing
  function renderListing(): void {
    listingHost.replaceChildren();
    if (!program) return;
    for (const l of program.listing) {
      if (l.addr === undefined) continue;
      const row = el('div', 'll');
      row.dataset['line'] = String(l.line);
      if (l.addr !== undefined) row.dataset['addr'] = String(l.addr);
      row.append(el('span', 'addr', hex4(l.addr)), el('span', 'bytes', l.bytes.map(hex2).join(' ')), el('span', 'lbl', l.label ?? ''), el('span', 'src', l.text.replace(/^[A-Za-z?@_][A-Za-z0-9?@_]*:\s*/, '')));
      listingHost.appendChild(row);
    }
  }

  function highlightListing(): void {
    const st = tl.state();
    const nextLineNo = st.next?.line;
    const lastLineNo = st.last ? program?.lineAt.get(st.last.pc) : undefined;
    let nextRow: HTMLElement | null = null;
    for (const row of listingHost.querySelectorAll<HTMLElement>('.ll')) {
      const n = Number(row.dataset['line']);
      row.classList.toggle('next', n === nextLineNo);
      row.classList.toggle('last', n === lastLineNo);
      if (n === nextLineNo) nextRow = row;
    }
    nextRow?.scrollIntoView({ block: 'nearest' });
  }

  // ---- memory grid
  function renderMemory(): void {
    const st = tl.state();
    const changedNow = new Set<number>();
    const written = new Set<number>();
    if (st.last) for (const w of st.last.mem) changedNow.add(w.addr);
    if (tl.cursor <= 5000) for (let i = 0; i < tl.cursor; i++) for (const w of tl.records[i]!.mem) written.add(w.addr);
    const hl = (st.regs.h << 8) | st.regs.l;
    memHost.replaceChildren();
    const head = el('div', 'mrow head');
    head.appendChild(el('span', 'maddr', ''));
    for (let c = 0; c < 8; c++) head.appendChild(el('span', 'mcell h', `+${c}`));
    memHost.appendChild(head);
    for (let r = 0; r < 8; r++) {
      const row = el('div', 'mrow');
      const base = (memBase + r * 8) & 0xffff;
      row.appendChild(el('span', 'maddr', hex4(base)));
      for (let c = 0; c < 8; c++) {
        const addr = (base + c) & 0xffff;
        const v = tl.cpu.mem[addr]!;
        const cell = el('button', 'mcell', hex2(v));
        cell.title = `${hex4(addr)}H = ${hex2(v)}H (${v})`;
        if (changedNow.has(addr)) cell.classList.add('changed');
        else if (written.has(addr)) cell.classList.add('written');
        if (addr === st.regs.pc) cell.classList.add('pc');
        if (addr === hl) cell.classList.add('hl');
        if (addr === st.regs.sp) cell.classList.add('sp');
        if (v !== 0 && !written.has(addr) && !changedNow.has(addr)) cell.classList.add('data');
        cell.addEventListener('click', () => editCell(cell, v, (nv) => setMemory(addr, nv)));
        row.appendChild(cell);
      }
      memHost.appendChild(row);
    }
  }

  function editCell(cell: HTMLElement, current: number, commit: (v: number) => void): void {
    tl.stop();
    const input = el('input', 'mcell-edit');
    input.value = hex2(current);
    input.maxLength = 2;
    input.dir = 'ltr';
    cell.replaceChildren(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = (save: boolean): void => {
      if (finished) return;
      finished = true;
      const v = parseInt(input.value, 16);
      if (save && !Number.isNaN(v) && v >= 0 && v <= 0xff) commit(v);
      else render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
      e.stopPropagation();
    });
    input.addEventListener('blur', () => finish(true));
  }

  function setMemory(addr: number, v: number): void {
    tl.cpu.mem[addr] = v;
    userMem.set(addr, v);
    tl.truncate();
    tl.setPreload(preloadBlocks());
    render();
  }

  function preloadBlocks(): { addr: number; bytes: number[] }[] {
    const exp = expById(currentId);
    const blocks = exp ? exp.memory.map((b) => ({ addr: b.addr, bytes: [...b.bytes] })) : [];
    for (const [addr, v] of userMem) blocks.push({ addr, bytes: [v] });
    return blocks;
  }

  // ---- ports
  function renderPorts(): void {
    portsHost.replaceChildren();
    const st = tl.state();
    const ports = new Set<number>(portsSeen);
    for (let i = 0; i < 256; i++) if (tl.cpu.ports[i] !== 0) ports.add(i);
    const changed = new Set<number>(st.last?.ports.map((p) => p.port) ?? []);
    if (!ports.size) {
      portsHost.appendChild(el('div', 'hint', t('regNoPorts')));
      return;
    }
    for (const p of [...ports].sort((a, b) => a - b).slice(0, 8)) {
      const v = tl.cpu.ports[p]!;
      const row = el('div', 'prow');
      row.appendChild(el('span', 'paddr', `${hex2(p)}H`));
      const cell = el('button', 'mcell' + (changed.has(p) ? ' changed' : ''), hex2(v));
      cell.title = t('regPortHint');
      cell.addEventListener('click', () =>
        editCell(cell, v, (nv) => {
          tl.cpu.ports[p] = nv;
          tl.truncate();
          render();
        }),
      );
      row.appendChild(cell);
      const bits = el('span', 'pbits');
      for (let b = 7; b >= 0; b--) bits.appendChild(el('i', ((v >> b) & 1) === 1 ? 'on' : ''));
      row.appendChild(bits);
      row.appendChild(el('span', 'pdec', String(v)));
      portsHost.appendChild(row);
    }
  }

  // ---- experiments
  function renderExperiments(): void {
    expList.replaceChildren(
      ...allExperiments().map((e, i) => {
        const li = el('li', (e.id === currentId ? 'active ' : '') + (done.has(e.id) ? 'done ' : '') + (isRegCustom(e) ? 'custom' : ''));
        li.dataset['id'] = e.id;
        const n = el('span', 'n', String(i + 1));
        const titles = el('div');
        titles.append(el('div', 't1', tm(e.title)), el('div', 't2', e.title[otherLang()]));
        const chk = el('span', 'chk', '✓');
        li.append(n, titles, chk);
        li.addEventListener('click', () => selectExperiment(e.id));
        return li;
      }),
    );
    const add = el('li', 'add');
    add.id = 'reg-add-exp';
    add.append(el('span', 'n', '+'), el('div', 't1', t('regNewExperiment')));
    add.addEventListener('click', () => openCustomDialog(null));
    expList.appendChild(add);
    const exp = expById(currentId);
    expDesc.textContent = exp ? tm(exp.description) : '';
    const custom = exp !== undefined && isRegCustom(exp);
    btnEditExp.hidden = !custom;
    btnDeleteExp.hidden = !custom;
    renderCheck();
  }

  function renderCheck(): void {
    checkOut.replaceChildren();
    const exp = expById(currentId);
    if (!exp) return;
    const want = el('div', 'hint');
    want.textContent = `${t('regExpected')}: ${exp.expect.length ? exp.expect.map(describeCheck).join(' · ') : t('regCustomOnlyHalt')}`;
    checkOut.appendChild(want);
    if (lastCheck) {
      for (const it of lastCheck.items) checkOut.appendChild(el('div', it.ok ? 'ok' : 'err', `${it.ok ? '✓' : '✗'} ${it.text}`));
    }
  }

  const describeCheck = (c: RegCheck): string => (c.kind === 'reg' ? `${c.reg} = ${hex2(c.value)}H` : c.kind === 'mem' ? `M[${hex4(c.addr)}H] = ${hex2(c.value)}H` : `${t('regPort')} ${hex2(c.port)}H = ${hex2(c.value)}H`);

  function selectExperiment(id: string, keepCurrentSource = true): void {
    const exp = expById(id);
    if (!exp) return;
    tl.stop();
    if (keepCurrentSource) localStorage.setItem(keySrc(currentId), getSource());
    currentId = id;
    localStorage.setItem(KEY_EXP, id);
    userMem.clear();
    lastCheck = null;
    setSource(localStorage.getItem(keySrc(id)) ?? REG_TEMPLATE);
    tl.setPreload(preloadBlocks());
    memBase = exp.memory[0]?.addr ?? 0x2000;
    gotoInput.value = hex4(memBase);
    load();
    renderExperiments();
  }

  function check(): { ok: boolean; lines: string[] } {
    const exp = expById(currentId)!;
    const p = load();
    if (p.errors.length) {
      lastCheck = { ok: false, items: [{ text: t('regFixErrors', { n: p.errors.length }), ok: false }] };
      renderCheck();
      return { ok: false, lines: lastCheck.items.map((i) => i.text) };
    }
    tl.runToEnd();
    const r = tl.cpu.r;
    const items = exp.expect.map((c) => {
      const got = c.kind === 'reg' ? (r[REG8_KEY[c.reg]] as number) : c.kind === 'mem' ? tl.cpu.mem[c.addr]! : tl.cpu.ports[c.port]!;
      const ok = got === c.value;
      return { ok, text: ok ? describeCheck(c) : `${describeCheck(c)} — ${t('regGot', { v: `${hex2(got)}H` })}` };
    });
    if (!tl.cpu.r.halted) items.push({ ok: false, text: t('regNoHalt') });
    const ok = items.every((i) => i.ok);
    lastCheck = { ok, items };
    if (ok) {
      done.add(currentId);
      localStorage.setItem(KEY_DONE, JSON.stringify([...done]));
    }
    renderExperiments();
    render();
    return { ok, lines: items.map((i) => i.text) };
  }

  // ---- loading and the timeline
  function load(): Program {
    tl.stop();
    board.reset();
    tl.setPreload(preloadBlocks());
    const p = tl.load(getSource());
    program = p;
    portsSeen = new Set();
    for (const l of p.listing) if (l.op && (l.op.mnem === 'OUT' || l.op.mnem === 'IN') && l.bytes[1] !== undefined) portsSeen.add(l.bytes[1]);
    showErrors(p);
    renderListing();
    render();
    return p;
  }

  let prevCursor = 0;
  function render(): void {
    const st = tl.state();
    const last = st.last;
    let memAddr: number | undefined;
    if (last?.memAddr !== undefined) memAddr = last.memAddr;
    board.render(st.regs, memAddr, memAddr !== undefined ? tl.cpu.mem[memAddr] : undefined);
    // the arrows: only when the cursor moved by one (a step), not on jumps
    if (last && st.cursor === prevCursor + 1) board.showFlows(last, false);
    else if (st.cursor === prevCursor - 1 && tl.records[st.cursor]) board.showFlows(tl.records[st.cursor]!, true);
    else if (st.cursor !== prevCursor) board.clearFlows();
    prevCursor = st.cursor;
    // follow the memory the program touched most recently (a HLT after a STA still shows the stored byte)
    let follow = memAddr;
    for (let i = st.cursor - 1; follow === undefined && i >= 0 && i >= st.cursor - 64; i--) follow = tl.records[i]!.memAddr;
    if (follow !== undefined && (follow < memBase || follow >= memBase + 64)) {
      memBase = follow & 0xffc0;
      gotoInput.value = hex4(memBase);
    }
    renderMemory();
    renderPorts();
    highlightListing();
    // controls
    slider.max = String(st.length);
    slider.value = String(st.cursor);
    const more = st.loaded && !st.halted && !st.overflow;
    stepLabel.textContent = st.loaded ? t('regStep', { n: st.cursor, total: st.length }) + (more && st.cursor === st.length ? '…' : '') : '';
    tstates.textContent = st.loaded ? `${t('regTstates')}: ${st.tstates}` : '';
    btnBack.disabled = st.cursor === 0;
    btnFirst.disabled = st.cursor === 0;
    btnFwd.disabled = !st.loaded || (st.cursor === st.length && !more);
    btnLast.disabled = !st.loaded || (st.cursor === st.length && !more);
    btnPlay.disabled = !st.loaded;
    btnPlay.textContent = tl.playing ? '⏸' : '▶';
    btnPlay.title = t(tl.playing ? 'regPause' : 'regPlay');
    btnPlay.classList.toggle('playing', tl.playing);
    // words
    if (!st.loaded) {
      instr.textContent = '';
      explain.textContent = program?.errors.length ? t('regHasErrors') : t('regNotLoaded');
      explainAlt.textContent = '';
      nextLine.textContent = '';
    } else {
      if (last) {
        instr.replaceChildren(el('span', 'at', `${hex4(last.pc)}H`), el('span', 'bytes', last.bytes.map(hex2).join(' ')), el('span', 'mn', last.text));
        explain.textContent = last.explain[getLang()];
        explainAlt.textContent = last.explain[otherLang()] === last.explain[getLang()] ? '' : last.explain[otherLang()];
      } else {
        instr.textContent = '';
        explain.textContent = t('regStart');
        explainAlt.textContent = '';
      }
      if (st.overflow && st.cursor === st.length) nextLine.textContent = t('regOverflow', { n: MAX_STEPS });
      else if (st.halted) nextLine.textContent = t('regHalted');
      else if (st.next) nextLine.textContent = `${t('regNext')}: ${st.next.text} @ ${hex4(st.next.pc)}H`;
      else nextLine.textContent = '';
    }
  }
  tl.onChange(render);

  // ---- controls
  const stepForward = (): void => {
    tl.stop();
    tl.stepForward();
  };
  const stepBack = (): void => {
    tl.stop();
    tl.stepBack();
  };
  const play = (): void => {
    if (!tl.loaded) return;
    const st = tl.state();
    if (st.cursor === st.length && (st.halted || st.overflow)) tl.goTo(0); // replay from the start
    tl.play();
  };
  const pause = (): void => tl.stop();
  btnFwd.addEventListener('click', stepForward);
  btnBack.addEventListener('click', stepBack);
  btnFirst.addEventListener('click', () => {
    tl.stop();
    tl.goTo(0);
  });
  btnLast.addEventListener('click', () => tl.runToEnd());
  btnPlay.addEventListener('click', () => (tl.playing ? pause() : play()));
  slider.addEventListener('input', () => {
    tl.stop();
    tl.goTo(Number(slider.value));
  });
  speed.addEventListener('change', () => tl.setInterval(Number(speed.value)));
  gotoInput.addEventListener('change', () => {
    const v = parseInt(gotoInput.value, 16);
    if (!Number.isNaN(v)) {
      memBase = v & 0xffc0;
      gotoInput.value = hex4(memBase);
      renderMemory();
    }
  });
  $('reg-load').addEventListener('click', () => load());
  $('reg-new').addEventListener('click', () => newProgram());
  $('reg-solution').addEventListener('click', () => solution());
  $('reg-check').addEventListener('click', () => check());
  function newProgram(): void {
    lastCheck = null;
    setSource(REG_TEMPLATE);
    load();
    renderCheck();
  }
  function solution(): void {
    const exp = expById(currentId);
    if (!exp) return;
    lastCheck = null;
    if (!exp.solution.trim()) {
      renderCheck();
      checkOut.appendChild(el('div', 'err', t('regCustomNoSolution')));
      return;
    }
    setSource(exp.solution);
    load();
    renderCheck();
  }

  // ---- the student's own experiments
  const btnEditExp = $<HTMLButtonElement>('reg-edit-exp');
  const btnDeleteExp = $<HTMLButtonElement>('reg-delete-exp');
  const dlgCustom = $<HTMLDialogElement>('dlg-reg-custom');
  const field = (id: string): HTMLInputElement | HTMLTextAreaElement => $<HTMLInputElement | HTMLTextAreaElement>(id);
  let editingCustomId: string | null = null;

  function openCustomDialog(id: string | null): void {
    tl.stop();
    editingCustomId = id;
    const existing = id === null ? null : customs.find((c) => c.id === id) ?? null;
    const v = existing ? toRegInput(existing) : { titleAr: '', titleEn: '', descAr: '', descEn: '', memory: '', expect: '', solution: '' };
    field('reg-custom-title-ar').value = v.titleAr;
    field('reg-custom-title-en').value = v.titleEn;
    field('reg-custom-desc-ar').value = v.descAr;
    field('reg-custom-desc-en').value = v.descEn;
    field('reg-custom-memory').value = v.memory;
    field('reg-custom-expect').value = v.expect;
    // a new experiment usually starts from the program the student just wrote
    $<HTMLInputElement>('reg-custom-use-program').checked = existing === null;
    $('reg-custom-error').textContent = '';
    $('reg-custom-heading').textContent = existing ? t('editExperimentTitle') : t('regNewExperiment');
    dlgCustom.showModal();
    field('reg-custom-title-ar').focus();
  }

  function saveCustomDialog(): boolean {
    const existing = editingCustomId === null ? null : customs.find((c) => c.id === editingCustomId) ?? null;
    const useProgram = $<HTMLInputElement>('reg-custom-use-program').checked;
    const input = {
      titleAr: field('reg-custom-title-ar').value,
      titleEn: field('reg-custom-title-en').value,
      descAr: field('reg-custom-desc-ar').value,
      descEn: field('reg-custom-desc-en').value,
      memory: field('reg-custom-memory').value,
      expect: field('reg-custom-expect').value,
      solution: useProgram ? getSource() : (existing?.solution ?? ''),
    };
    let e: RegCustomExperiment;
    try {
      e = buildRegCustom(input, existing?.id ?? nextRegCustomId(customs));
    } catch (err) {
      const why = (err as Error).message;
      $('reg-custom-error').textContent = t(why === 'memory' ? 'regCustomBadMemory' : why === 'expect' ? 'regCustomBadExpect' : 'customTitleRequired');
      return false;
    }
    if (existing) {
      e.createdAt = existing.createdAt;
      customs = customs.map((c) => (c.id === existing.id ? e : c));
      // the expected result may have changed: judge it again
      done.delete(e.id);
      localStorage.setItem(KEY_DONE, JSON.stringify([...done]));
    } else customs = [...customs, e];
    saveCustoms();
    dlgCustom.close();
    if (existing && currentId === e.id) {
      lastCheck = null;
      userMem.clear();
      tl.setPreload(preloadBlocks());
      load();
      renderExperiments();
    } else {
      selectExperiment(e.id); // a new experiment opens on the template...
      if (!existing && useProgram) {
        setSource(e.solution); // ...unless the student's program was saved as its solution: keep working on it
        load();
      }
    }
    checkOut.appendChild(el('div', 'ok', t('regCustomSaved')));
    return true;
  }

  function deleteCustom(id: string): void {
    if (!customs.some((c) => c.id === id)) return;
    if (!confirm(t('regConfirmDelete'))) return;
    customs = customs.filter((c) => c.id !== id);
    saveCustoms();
    localStorage.removeItem(keySrc(id));
    done.delete(id);
    localStorage.setItem(KEY_DONE, JSON.stringify([...done]));
    if (currentId === id) selectExperiment(REG_EXPERIMENTS[0]!.id, false); // nothing of the deleted experiment is written back
    else renderExperiments();
  }
  $('btn-save-reg-custom').addEventListener('click', () => saveCustomDialog());
  btnEditExp.addEventListener('click', () => openCustomDialog(currentId));
  btnDeleteExp.addEventListener('click', () => deleteCustom(currentId));
  document.addEventListener('keydown', (e) => {
    if (pane.hidden) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('.cm-editor') || target.matches('input, select, textarea, button'))) return;
    if (e.key === 'ArrowRight') stepForward();
    else if (e.key === 'ArrowLeft') stepBack();
    else if (e.key === ' ') {
      e.preventDefault();
      if (tl.playing) pause();
      else play();
    } else if (e.key === 'Home') {
      tl.stop();
      tl.goTo(0);
    } else if (e.key === 'End') tl.runToEnd();
    else return;
    e.preventDefault();
  });

  onLangChange(() => {
    renderExperiments();
    if (program) showErrors(program);
    render();
  });

  // ---- boot
  setSource(localStorage.getItem(keySrc(currentId)) ?? REG_TEMPLATE);
  memBase = expById(currentId)?.memory[0]?.addr ?? 0x2000;
  gotoInput.value = hex4(memBase);
  load();
  renderExperiments();

  return {
    timeline: tl,
    getSource,
    setSource,
    load,
    runToEnd: () => tl.runToEnd(),
    stepForward,
    stepBack,
    goTo: (n) => {
      tl.stop();
      tl.goTo(n);
    },
    play,
    pause,
    selectExperiment,
    solution,
    newProgram,
    check,
    openCustomDialog,
    saveCustomDialog,
    deleteCustom,
    getCustoms: () => customs,
    currentId: () => currentId,
    shown: () => view.requestMeasure(),
  };
}

export type { RegExperiment };
