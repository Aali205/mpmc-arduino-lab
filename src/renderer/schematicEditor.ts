/**
 * Full-screen editor for a custom experiment's circuit diagram: a palette of
 * standard symbols on one side, a grid canvas on the other. Click a symbol in
 * the palette to add it, drag to move, R rotates, double-click edits the label
 * (and the pin names of an Arduino / module box), W starts a wire that goes
 * from click to click and snaps to terminals, Delete removes, Ctrl+Z / Ctrl+Y
 * undo and redo. Save hands the document back; nothing is stored here.
 */
import { closeChooser, askText } from './chooser';
import { t, getLang } from './i18n';
import { renderSchematicDoc, symbolPreview, defaultLabel } from './schematicDraw';
import {
  DEFAULT_ARDUINO_PINS, DEFAULT_MODULE_PINS, GRID, SYMBOL_KINDS, bounds, emptyDoc, hit, nearestTerminal, newId, nextRotation, snap, wireDistance,
  type SchPoint, type SchSymbol, type SchWire, type SchematicDoc, type SymbolKind,
} from '../circuit/schematicDoc';

export interface SchematicEditorOptions {
  title: string;
  doc: SchematicDoc | null;
  onSave: (doc: SchematicDoc) => void;
  onClose?: () => void;
}

/** handle for tests and the smoke script (window.__mpmc.schematic in DEV) */
export interface SchematicEditorHandle {
  add: (kind: SymbolKind) => SchSymbol;
  addWire: (points: SchPoint[]) => SchWire;
  select: (id: string | null) => void;
  rotate: () => void;
  remove: () => void;
  setLabel: (id: string, label: string, pins?: string[]) => void;
  undo: () => void;
  redo: () => void;
  doc: () => SchematicDoc;
  save: () => void;
  close: () => void;
  readonly open: boolean;
}

const SYMBOL_NAMES: Record<SymbolKind, { en: string; ar: string }> = {
  arduino: { en: 'Arduino', ar: 'أردوينو' },
  module: { en: 'Module / IC', ar: 'وحدة / دارة متكاملة' },
  resistor: { en: 'Resistor', ar: 'مقاومة' },
  led: { en: 'LED', ar: 'ليد' },
  diode: { en: 'Diode', ar: 'ديود' },
  capacitor: { en: 'Capacitor', ar: 'مكثف' },
  button: { en: 'Push button', ar: 'زر ضغط' },
  switch: { en: 'Switch', ar: 'مفتاح' },
  pot: { en: 'Potentiometer', ar: 'مقاومة متغيرة' },
  ldr: { en: 'LDR', ar: 'مقاومة ضوئية' },
  buzzer: { en: 'Buzzer', ar: 'بازر' },
  lamp: { en: 'Lamp', ar: 'مصباح' },
  motor: { en: 'Motor', ar: 'محرك' },
  transistor: { en: 'Transistor (NPN)', ar: 'ترانزستور NPN' },
  battery: { en: 'Battery', ar: 'بطارية' },
  vcc: { en: '5V', ar: '5V' },
  gnd: { en: 'GND', ar: 'أرضي GND' },
  dot: { en: 'Junction', ar: 'نقطة وصل' },
  text: { en: 'Text', ar: 'نص' },
};

export function openSchematicEditor(opts: SchematicEditorOptions): SchematicEditorHandle {
  closeChooser();
  const lang = getLang();
  let doc: SchematicDoc = opts.doc ? structuredClone(opts.doc) : emptyDoc();
  const undoStack: string[] = [];
  const redoStack: string[] = [];
  let selected: string | null = null;
  let tool: 'select' | 'wire' = 'select';
  let pending: SchPoint[] | null = null; // wire being drawn
  let drag: { id: string; dx: number; dy: number; moved: boolean } | null = null;
  let isOpen = true;

  // ---- DOM
  const overlay = document.createElement('div');
  overlay.className = 'chooser large sch-editor';
  overlay.setAttribute('role', 'dialog');
  const panel = document.createElement('div');
  panel.className = 'chooser-panel';
  const head = document.createElement('div');
  head.className = 'chooser-head';
  const title = document.createElement('h2');
  title.textContent = opts.title;
  const close = document.createElement('button');
  close.className = 'chooser-close';
  close.title = t('cancel');
  close.textContent = '✕';
  head.append(title, close);

  const body = document.createElement('div');
  body.className = 'sch-body';
  const palette = document.createElement('div');
  palette.className = 'sch-palette';
  const palTitle = document.createElement('div');
  palTitle.className = 'sch-palette-title';
  palTitle.textContent = t('schPalette');
  palette.append(palTitle);
  for (const kind of SYMBOL_KINDS) {
    const b = document.createElement('button');
    b.className = 'sch-pal';
    b.dataset['kind'] = kind;
    b.title = SYMBOL_NAMES[kind][lang];
    b.append(symbolPreview(kind));
    const cap = document.createElement('span');
    cap.textContent = SYMBOL_NAMES[kind][lang];
    b.append(cap);
    b.addEventListener('click', () => {
      add(kind);
    });
    palette.append(b);
  }

  const main = document.createElement('div');
  main.className = 'sch-main';
  const toolbar = document.createElement('div');
  toolbar.className = 'sch-toolbar';
  const mk = (id: string, label: string, cls = ''): HTMLButtonElement => {
    const b = document.createElement('button');
    b.id = id;
    b.className = cls;
    b.textContent = label;
    toolbar.append(b);
    return b;
  };
  const bSelect = mk('sch-tool-select', t('schSelect'), 'small active');
  const bWire = mk('sch-tool-wire', t('schWire'), 'small');
  const bRotate = mk('sch-rotate', t('schRotate'), 'small');
  const bLabel = mk('sch-label', t('schLabel'), 'small');
  const bDelete = mk('sch-delete', t('schDelete'), 'small danger');
  const bUndo = mk('sch-undo', t('schUndo'), 'small');
  const bRedo = mk('sch-redo', t('schRedo'), 'small');
  const bClear = mk('sch-clear', t('schClear'), 'small');
  const spacer = document.createElement('span');
  spacer.className = 'sch-spacer';
  toolbar.append(spacer);
  const bCancel = mk('sch-cancel', t('cancel'), 'small');
  const bSave = mk('sch-save', t('schSave'), 'teal');
  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'sch-canvas';
  const hint = document.createElement('div');
  hint.className = 'hint sch-hint';
  hint.textContent = t('schHint');
  main.append(toolbar, canvasWrap, hint);
  body.append(palette, main);
  panel.append(head, body);
  overlay.append(panel);
  document.body.appendChild(overlay);

  let svg: SVGSVGElement = renderSchematicDoc(doc, { editor: true });
  canvasWrap.append(svg);

  // ---- helpers
  const snapshot = (): void => {
    undoStack.push(JSON.stringify(doc));
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0;
  };
  const toDoc = (ev: { clientX: number; clientY: number }): SchPoint => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y };
  };
  const symbolAt = (p: SchPoint): SchSymbol | null => {
    for (let i = doc.symbols.length - 1; i >= 0; i--) if (hit(doc.symbols[i]!, p)) return doc.symbols[i]!;
    return null;
  };
  const wireAt = (p: SchPoint): SchWire | null => {
    let best: SchWire | null = null;
    let bd = 6;
    for (const w of doc.wires) {
      const d = wireDistance(w, p);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best;
  };
  const render = (): void => {
    const fresh = renderSchematicDoc(doc, { editor: true });
    if (pending && pending.length) {
      const pts = [...pending];
      fresh.append(svgEl('polyline', { points: pts.map((p) => `${p.x},${p.y}`).join(' '), class: 'sch-wire sch-pending' }));
      const last = pts[pts.length - 1]!;
      fresh.append(svgEl('circle', { cx: last.x, cy: last.y, r: 3, class: 'sch-dot' }));
    }
    if (selected) {
      const s = doc.symbols.find((x) => x.id === selected);
      if (s) {
        const b = bounds(s);
        fresh.append(svgEl('rect', { x: b.x - 6, y: b.y - 6, width: b.w + 12, height: b.h + 12, rx: 4, class: 'sch-selection' }));
      }
      const w = doc.wires.find((x) => x.id === selected);
      if (w) fresh.append(svgEl('polyline', { points: w.points.map((p) => `${p.x},${p.y}`).join(' '), class: 'sch-wire sch-wire-selected' }));
    }
    svg.replaceWith(fresh);
    svg = fresh;
    bSelect.classList.toggle('active', tool === 'select');
    bWire.classList.toggle('active', tool === 'wire');
    bUndo.disabled = undoStack.length === 0;
    bRedo.disabled = redoStack.length === 0;
    const sel = selected !== null;
    bRotate.disabled = !sel || !doc.symbols.some((x) => x.id === selected);
    bLabel.disabled = bRotate.disabled;
    bDelete.disabled = !sel;
    bSave.disabled = false;
  };
  const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };

  // ---- operations
  function add(kind: SymbolKind): SchSymbol {
    snapshot();
    // a free spot: walk a diagonal from the centre until nothing overlaps
    let x = snap(doc.w / 2 - 100);
    let y = snap(doc.h / 2 - 60);
    const probe: SchSymbol = { id: newId('s'), kind, x, y, rot: 0 };
    if (kind === 'arduino') probe.pins = [...DEFAULT_ARDUINO_PINS];
    if (kind === 'module') probe.pins = [...DEFAULT_MODULE_PINS];
    if (kind === 'led') probe.color = 'red';
    probe.label = defaultLabel(kind);
    const overlaps = (): boolean => {
      const b = bounds(probe);
      const pad = 16;
      return doc.symbols.some((s) => {
        const o = bounds(s);
        return b.x - pad < o.x + o.w && b.x + b.w + pad > o.x && b.y - pad < o.y + o.h && b.y + b.h + pad > o.y;
      });
    };
    // scan the grid row by row from the top-left until the symbol fits
    for (let i = 0; i < 400 && overlaps(); i++) {
      probe.x = snap(60 + (i % 20) * 36);
      probe.y = snap(50 + Math.floor(i / 20) * 50);
    }
    x = probe.x;
    y = probe.y;
    doc.symbols.push(probe);
    selected = probe.id;
    tool = 'select';
    render();
    return probe;
  }
  function addWire(points: SchPoint[]): SchWire {
    snapshot();
    const w: SchWire = { id: newId('w'), points: points.map((p) => ({ x: snap(p.x), y: snap(p.y) })) };
    doc.wires.push(w);
    render();
    return w;
  }
  function rotate(): void {
    const s = doc.symbols.find((x) => x.id === selected);
    if (!s) return;
    snapshot();
    s.rot = nextRotation(s.rot);
    render();
  }
  function remove(): void {
    if (!selected) return;
    snapshot();
    doc.symbols = doc.symbols.filter((x) => x.id !== selected);
    doc.wires = doc.wires.filter((x) => x.id !== selected);
    selected = null;
    render();
  }
  function setLabel(id: string, label: string, pins?: string[]): void {
    const s = doc.symbols.find((x) => x.id === id);
    if (!s) return;
    snapshot();
    s.label = label;
    if (pins && (s.kind === 'arduino' || s.kind === 'module')) s.pins = pins.length ? pins : s.kind === 'arduino' ? [...DEFAULT_ARDUINO_PINS] : [...DEFAULT_MODULE_PINS];
    render();
  }
  async function editLabel(): Promise<void> {
    const s = doc.symbols.find((x) => x.id === selected);
    if (!s) return;
    const label = await askText({ title: t('schLabelPrompt'), value: s.label ?? defaultLabel(s.kind), maxLength: 40 });
    // askText closes the chooser overlay it belongs to; ours is a separate element and stays
    if (label === null) return;
    let pins: string[] | undefined;
    if (s.kind === 'arduino' || s.kind === 'module') {
      const p = await askText({ title: t('schPinsPrompt'), value: (s.pins ?? []).join(', '), maxLength: 120, hint: t('schPinsHint') });
      if (p !== null) pins = p.split(/[,\s،]+/).map((x) => x.trim()).filter(Boolean).slice(0, 16);
    }
    if (s.kind === 'led') {
      const c = await askText({ title: t('schColorPrompt'), value: s.color ?? 'red', maxLength: 12, hint: 'red, green, yellow, blue, white, orange' });
      if (c !== null && c.trim()) s.color = c.trim().toLowerCase();
    }
    setLabel(s.id, label.trim() || defaultLabel(s.kind), pins);
  }
  function undo(): void {
    const prev = undoStack.pop();
    if (prev === undefined) return;
    redoStack.push(JSON.stringify(doc));
    doc = JSON.parse(prev) as SchematicDoc;
    selected = null;
    pending = null;
    render();
  }
  function redo(): void {
    const next = redoStack.pop();
    if (next === undefined) return;
    undoStack.push(JSON.stringify(doc));
    doc = JSON.parse(next) as SchematicDoc;
    selected = null;
    pending = null;
    render();
  }
  function finishWire(): void {
    if (pending && pending.length >= 2) {
      const pts = pending;
      pending = null;
      addWire(pts);
    } else {
      pending = null;
      render();
    }
  }
  function destroy(): void {
    if (!isOpen) return;
    isOpen = false;
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    overlay.remove();
    opts.onClose?.();
  }
  function save(): void {
    if (pending) finishWire();
    const out = structuredClone(doc);
    destroy();
    opts.onSave(out);
  }

  // ---- pointer handling on the canvas
  const snapPoint = (p: SchPoint): SchPoint => {
    const term = nearestTerminal(doc, p);
    return term ? { x: term.x, y: term.y } : { x: snap(p.x), y: snap(p.y) };
  };
  canvasWrap.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const p = toDoc(ev);
    if (tool === 'wire') {
      const q = snapPoint(p);
      if (!pending) pending = [q];
      else {
        const last = pending[pending.length - 1]!;
        if (last.x !== q.x || last.y !== q.y) pending.push(q);
      }
      render();
      return;
    }
    // select mode: a terminal starts a wire, a symbol starts a drag, a wire selects it
    const term = nearestTerminal(doc, p, 7);
    if (term) {
      tool = 'wire';
      pending = [{ x: term.x, y: term.y }];
      render();
      return;
    }
    const s = symbolAt(p);
    if (s) {
      selected = s.id;
      drag = { id: s.id, dx: s.x - p.x, dy: s.y - p.y, moved: false };
      render();
      return;
    }
    const w = wireAt(p);
    selected = w ? w.id : null;
    render();
  });
  const onMove = (ev: PointerEvent): void => {
    if (tool === 'wire' && pending) {
      // live preview of the next segment
      const p = snapPoint(toDoc(ev));
      const last = pending[pending.length - 1]!;
      const preview = svg.querySelector('.sch-pending-next');
      preview?.remove();
      svg.append(svgEl('line', { x1: last.x, y1: last.y, x2: p.x, y2: p.y, class: 'sch-wire sch-pending sch-pending-next' }));
      return;
    }
    if (!drag) return;
    const s = doc.symbols.find((x) => x.id === drag!.id);
    if (!s) return;
    const p = toDoc(ev);
    const nx = snap(p.x + drag.dx);
    const ny = snap(p.y + drag.dy);
    if (nx === s.x && ny === s.y) return;
    if (!drag.moved) {
      snapshot();
      drag.moved = true;
    }
    s.x = Math.max(10, Math.min(doc.w - 10, nx));
    s.y = Math.max(10, Math.min(doc.h - 10, ny));
    render();
  };
  const onUp = (): void => {
    drag = null;
  };
  canvasWrap.addEventListener('dblclick', (ev) => {
    const p = toDoc(ev);
    if (tool === 'wire') {
      finishWire();
      tool = 'select';
      render();
      return;
    }
    const s = symbolAt(p);
    if (s) {
      selected = s.id;
      void editLabel();
    }
  });
  canvasWrap.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (tool === 'wire') {
      finishWire();
      tool = 'select';
      render();
    }
  });
  const onKey = (ev: KeyboardEvent): void => {
    const tgt = ev.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
    if (ev.key === 'Escape') {
      if (pending || tool === 'wire') {
        pending = null;
        tool = 'select';
        render();
      } else if (selected) {
        selected = null;
        render();
      } else destroy();
      ev.preventDefault();
    } else if (ev.key === 'Enter' && tool === 'wire') {
      finishWire();
      tool = 'select';
      render();
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      remove();
    } else if (ev.key === 'r' || ev.key === 'R') {
      rotate();
    } else if (ev.key === 'w' || ev.key === 'W') {
      tool = 'wire';
      render();
    } else if (ev.key === 'v' || ev.key === 'V') {
      tool = 'select';
      pending = null;
      render();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.shiftKey ? redo() : undo();
      ev.preventDefault();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      redo();
      ev.preventDefault();
    }
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  bSelect.addEventListener('click', () => {
    tool = 'select';
    pending = null;
    render();
  });
  bWire.addEventListener('click', () => {
    tool = 'wire';
    render();
  });
  bRotate.addEventListener('click', rotate);
  bLabel.addEventListener('click', () => void editLabel());
  bDelete.addEventListener('click', remove);
  bUndo.addEventListener('click', undo);
  bRedo.addEventListener('click', redo);
  bClear.addEventListener('click', () => {
    if (doc.symbols.length === 0 && doc.wires.length === 0) return;
    snapshot();
    doc = emptyDoc();
    selected = null;
    pending = null;
    render();
  });
  bCancel.addEventListener('click', destroy);
  close.addEventListener('click', destroy);
  bSave.addEventListener('click', save);
  render();

  return {
    add,
    addWire,
    select: (id) => {
      selected = id;
      render();
    },
    rotate,
    remove,
    setLabel,
    undo,
    redo,
    doc: () => structuredClone(doc),
    save,
    close: destroy,
    get open() {
      return isOpen;
    },
  };
}
