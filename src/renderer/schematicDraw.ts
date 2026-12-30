/**
 * Draws a SchematicDoc (a custom experiment's hand-made diagram) as SVG with
 * the same symbol style as the built-in diagrams in schematic.ts.
 */
import { el } from './workbench/draw';
import {
  DEFAULT_ARDUINO_PINS, DEFAULT_MODULE_PINS, PIN_PITCH, bounds, localTerminals, symbolSize, terminals,
  type SchSymbol, type SchematicDoc, type SymbolKind,
} from '../circuit/schematicDoc';

type G = SVGGElement;
const path = (g: G, d: string, cls = 'sch-sym'): void => {
  g.append(el('path', { d, class: cls }));
};
const text = (g: G, x: number, y: number, s: string, cls = 'sch-label', anchor = 'middle'): void => {
  g.append(el('text', { x, y, class: cls, 'text-anchor': anchor }, s));
};

export const LED_COLORS: Record<string, string> = { red: '#ff4d4d', yellow: '#ffd23b', green: '#35e05a', blue: '#60a5fa', white: '#f8fafc', orange: '#fb923c' };

/** default label per kind (the user can change it) */
export function defaultLabel(kind: SymbolKind): string {
  switch (kind) {
    case 'arduino': return 'Arduino';
    case 'module': return 'Module';
    case 'resistor': return '220Ω';
    case 'led': return 'LED';
    case 'diode': return '1N4007';
    case 'capacitor': return '100µF';
    case 'button': return 'button';
    case 'switch': return 'switch';
    case 'pot': return '10kΩ';
    case 'ldr': return 'LDR';
    case 'buzzer': return 'buzzer';
    case 'lamp': return 'lamp';
    case 'motor': return 'M';
    case 'transistor': return 'NPN';
    case 'battery': return '9V';
    case 'vcc': return '5V';
    case 'gnd': return 'GND';
    case 'text': return 'text';
    default: return '';
  }
}

/** the shape in local coordinates (unrotated, centred); labels are added by drawSymbol */
function shape(g: G, s: Pick<SchSymbol, 'kind' | 'pins' | 'label' | 'color'>): void {
  switch (s.kind) {
    case 'resistor':
      path(g, 'M -20 0 l 4 0 l 2 -6 l 4 12 l 4 -12 l 4 12 l 4 -12 l 4 12 l 4 -12 l 2 6 l 4 0');
      break;
    case 'led':
    case 'diode': {
      path(g, 'M -20 0 L -8 0 M 8 0 L 20 0');
      g.append(el('path', { d: 'M -8 -8 L 8 0 L -8 8 Z', class: 'sch-sym', fill: s.kind === 'led' ? (LED_COLORS[s.color ?? 'red'] ?? s.color ?? '#ff4d4d') : 'none', 'fill-opacity': 0.7 }));
      path(g, 'M 8 -8 L 8 8');
      if (s.kind === 'led') path(g, 'M -2 -11 l 6 -6 m -2 0 l 2 0 l 0 2 M 4 -11 l 6 -6 m -2 0 l 2 0 l 0 2', 'sch-sym thin');
      break;
    }
    case 'capacitor':
      path(g, 'M -20 0 L -3 0 M 3 0 L 20 0 M -3 -10 L -3 10 M 3 -10 L 3 10');
      break;
    case 'button':
      path(g, 'M -20 0 L -10 0 M 10 0 L 20 0 M -12 -7 L 12 -7 M 0 -7 L 0 -14');
      g.append(el('circle', { cx: -10, cy: 0, r: 2.5, class: 'sch-dot' }), el('circle', { cx: 10, cy: 0, r: 2.5, class: 'sch-dot' }));
      break;
    case 'switch':
      path(g, 'M -20 0 L -10 0 M 10 0 L 20 0 M -10 0 L 9 -9');
      g.append(el('circle', { cx: -10, cy: 0, r: 2.5, class: 'sch-dot' }), el('circle', { cx: 10, cy: 0, r: 2.5, class: 'sch-dot' }));
      break;
    case 'pot':
      path(g, 'M 0 -20 l 0 4 l -6 2 l 12 4 l -12 4 l 12 4 l -12 4 l 12 4 l -12 4 l 6 2 l 0 4');
      path(g, 'M 22 0 L 9 0 l 5 -3 m -5 3 l 5 3');
      break;
    case 'ldr':
      path(g, 'M 0 -20 l 0 4 l -6 2 l 12 4 l -12 4 l 12 4 l -12 4 l 12 4 l -12 4 l 6 2 l 0 4');
      path(g, 'M -22 -12 l 10 6 m -3 -4 l 3 4 l -4 1 M -22 -2 l 10 6 m -3 -4 l 3 4 l -4 1', 'sch-sym thin');
      break;
    case 'buzzer':
      path(g, 'M -20 0 L -11 0 M 11 0 L 20 0');
      g.append(el('circle', { cx: 0, cy: 0, r: 11, class: 'sch-sym' }));
      path(g, 'M -11 3 L 11 3');
      text(g, -8, -2, '+', 'sch-label small');
      break;
    case 'lamp':
      path(g, 'M -20 0 L -11 0 M 11 0 L 20 0 M -7.8 -7.8 L 7.8 7.8 M -7.8 7.8 L 7.8 -7.8');
      g.append(el('circle', { cx: 0, cy: 0, r: 11, class: 'sch-sym' }));
      break;
    case 'motor':
      path(g, 'M -20 0 L -11 0 M 11 0 L 20 0');
      g.append(el('circle', { cx: 0, cy: 0, r: 11, class: 'sch-sym' }));
      text(g, 0, 4, 'M', 'sch-label');
      break;
    case 'transistor':
      path(g, 'M -20 0 L -6 0 M -6 -10 L -6 10 M -6 -3 L 10 -12 L 10 -20 M -6 3 L 10 12 L 10 20 M 4 11 l 6 1 l -2 -5', 'sch-sym');
      g.append(el('circle', { cx: 2, cy: 0, r: 13, class: 'sch-sym thin' }));
      break;
    case 'battery':
      path(g, 'M 0 -20 L 0 -6 M -10 -6 L 10 -6 M -4 0 L 4 0 M -10 6 L 10 6 M -4 12 L 4 12 M 0 12 L 0 20');
      text(g, 13, -3, '+', 'sch-label small', 'start');
      break;
    case 'vcc':
      path(g, 'M 0 0 l 0 -10 m -6 0 l 12 0');
      break;
    case 'gnd':
      path(g, 'M 0 0 l 0 8 m -10 0 l 20 0 m -16 5 l 12 0 m -8 5 l 4 0');
      break;
    case 'dot':
      g.append(el('circle', { cx: 0, cy: 0, r: 3, class: 'sch-dot' }));
      break;
    case 'arduino': {
      const { w, h } = symbolSize(s);
      g.append(el('rect', { x: -w / 2 + 10, y: -h / 2, width: w - 30, height: h, rx: 6, class: 'sch-board' }));
      for (const t of localTerminals(s)) {
        path(g, `M ${w / 2 - 20} ${t.y} L ${t.x} ${t.y}`, 'sch-wire');
        text(g, w / 2 - 24, t.y + 4, t.name, 'sch-pin', 'end');
      }
      break;
    }
    case 'module': {
      const { w, h } = symbolSize(s);
      g.append(el('rect', { x: -w / 2 + 15, y: -h / 2, width: w - 15, height: h, rx: 4, class: 'sch-box' }));
      for (const t of localTerminals(s)) {
        path(g, `M ${-w / 2 + 15} ${t.y} L ${t.x} ${t.y}`, 'sch-wire');
        text(g, -w / 2 + 19, t.y + 4, t.name, 'sch-pin', 'start');
      }
      break;
    }
    case 'text':
      break;
  }
}

/** a symbol group positioned and rotated; the label stays upright under it */
export function drawSymbol(s: SchSymbol): SVGGElement {
  const g = el('g', { transform: `translate(${s.x} ${s.y})`, class: 'sch-symbol', 'data-id': s.id, 'data-kind': s.kind });
  const inner = el('g', { transform: `rotate(${s.rot})` });
  shape(inner, s);
  g.append(inner);
  const label = s.label ?? defaultLabel(s.kind);
  const b = bounds(s);
  if (label) {
    if (s.kind === 'arduino' || s.kind === 'module') {
      const lines = label.split('\n').slice(0, 2);
      lines.forEach((ln, i) => text(g, s.kind === 'arduino' ? -10 : 7, -b.h / 2 + 14 + i * 12, ln, s.kind === 'arduino' ? 'sch-board-label' : 'sch-label'));
    } else if (s.kind === 'text') {
      text(g, 0, 4, label, 'sch-label');
    } else if (s.kind === 'vcc') {
      text(g, 0, -b.h / 2 - 2, label, 'sch-label');
    } else if (s.kind === 'gnd') {
      text(g, 0, b.h / 2 + 10, label, 'sch-label');
    } else if (s.kind === 'dot') {
      // no label
    } else {
      text(g, 0, b.h / 2 + 11, label, 'sch-label');
    }
  }
  return g;
}

/** terminal markers (editor only) */
export function drawTerminals(s: SchSymbol): SVGGElement {
  const g = el('g', { class: 'sch-terms' });
  for (const t of terminals(s)) g.append(el('circle', { cx: t.x, cy: t.y, r: 3.5, class: 'sch-term', 'data-id': s.id, 'data-term': t.name }));
  return g;
}

export function renderSchematicDoc(doc: SchematicDoc, opts: { editor?: boolean } = {}): SVGSVGElement {
  const svg = el('svg', { viewBox: `0 0 ${doc.w} ${doc.h}`, class: 'schematic sch-doc' });
  if (opts.editor) {
    const defs = el('defs');
    const pat = el('pattern', { id: 'sch-grid', width: 10, height: 10, patternUnits: 'userSpaceOnUse' });
    pat.append(el('circle', { cx: 5, cy: 5, r: 0.7, class: 'sch-grid-dot' }));
    defs.append(pat);
    svg.append(defs, el('rect', { x: 0, y: 0, width: doc.w, height: doc.h, fill: 'url(#sch-grid)', class: 'sch-bg' }));
  }
  const wires = el('g', { class: 'sch-wires' });
  for (const w of doc.wires) {
    wires.append(el('polyline', { points: w.points.map((p) => `${p.x},${p.y}`).join(' '), class: 'sch-wire', 'data-id': w.id }));
  }
  const syms = el('g', { class: 'sch-symbols' });
  for (const s of doc.symbols) syms.append(drawSymbol(s));
  svg.append(wires, syms);
  if (opts.editor) {
    const terms = el('g', { class: 'sch-terms-layer' });
    for (const s of doc.symbols) terms.append(drawTerminals(s));
    svg.append(terms);
  }
  return svg;
}

/** small preview of a kind for the palette */
export function symbolPreview(kind: SymbolKind): SVGSVGElement {
  const s: SchSymbol = { id: 'p', kind, x: 0, y: 0, rot: 0 };
  if (kind === 'arduino') s.pins = DEFAULT_ARDUINO_PINS.slice(0, 3);
  if (kind === 'module') s.pins = DEFAULT_MODULE_PINS;
  const b = bounds(s);
  const pad = 14;
  const svg = el('svg', { viewBox: `${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2 + (kind === 'arduino' || kind === 'module' ? 0 : 10)}`, class: 'sch-preview' });
  svg.append(drawSymbol(s));
  return svg;
}

export { PIN_PITCH };
