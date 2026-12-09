/**
 * SVG drawing for the workbench: the Mega header, the breadboard, parts,
 * wires and the placement ghost. Everything is positioned through
 * circuit/geometry so what is drawn is exactly what is connected.
 */
import {
  BB_COLS,
  BB_ROWS,
  BOARD,
  DRAWN_PINS,
  MEGA,
  PITCH,
  RAILS,
  RAIL_HOLES,
  canonicalPinName,
  endpointKey,
  endpointXY,
  holeXY,
  pinXY,
  railXY,
  type BbRow,
  type Endpoint,
  type RailId,
} from '../../circuit/geometry';
import { legEndpoints, resistorLabel, type LedColor, type Part, type Wire, type WireColor } from '../../circuit/parts';

export const NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (SVGElement | string)[]): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const c of children) e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return e;
}

export const WIRE_CSS: Record<WireColor, string> = {
  red: '#e03b3b',
  black: '#1b1b1b',
  green: '#2eaa4a',
  blue: '#2f6fe0',
  yellow: '#e8c92a',
  orange: '#f08a24',
  purple: '#8f4fd6',
  white: '#e9e9e9',
};

const LED_CSS: Record<LedColor, string> = { red: '#ff3b3b', green: '#35e05a', yellow: '#ffd23b', blue: '#3b8bff' };

/** parse the data-ep attribute written by renderStatic */
export function endpointFromKey(key: string): Endpoint | null {
  const h = /^h:(\d+)([a-j])$/.exec(key);
  if (h) return { type: 'hole', col: Number(h[1]), row: h[2] as BbRow };
  const r = /^r:(T\+|T-|B\+|B-):(\d+)$/.exec(key);
  if (r) return { type: 'rail', rail: r[1] as RailId, index: Number(r[2]) };
  const p = /^p:(.+)$/.exec(key);
  if (p) return { type: 'pin', name: p[1]! };
  return null;
}

// ---------------------------------------------------------------- static
export function renderStatic(layer: SVGGElement): void {
  layer.replaceChildren();
  // --- Arduino Mega
  const mega = el('g', { class: 'mega' });
  mega.append(el('rect', { x: MEGA.x, y: MEGA.y, width: MEGA.width, height: MEGA.height, rx: 8, class: 'mega-body' }));
  mega.append(el('rect', { x: MEGA.x - 10, y: MEGA.y + 30, width: 34, height: 40, class: 'mega-usb' }));
  mega.append(el('rect', { x: MEGA.x - 10, y: MEGA.y + MEGA.height - 70, width: 34, height: 40, class: 'mega-jack' }));
  mega.append(el('rect', { x: MEGA.x + 120, y: MEGA.y + 90, width: 120, height: 56, rx: 3, class: 'mega-chip' }));
  mega.append(el('text', { x: MEGA.x + 180, y: MEGA.y + 122, class: 'mega-chip-label' }, 'ATmega2560'));
  mega.append(el('text', { x: MEGA.x + 60, y: MEGA.y + 130, class: 'mega-brand' }, 'MEGA 2560'));
  // on-board LED L (pin 13) and ON LED
  mega.append(el('circle', { cx: MEGA.x + 250, cy: MEGA.y + 50, r: 3.5, class: 'mega-led13', id: 'mega-led13' }));
  mega.append(el('text', { x: MEGA.x + 258, y: MEGA.y + 53, class: 'mega-tiny' }, 'L'));
  mega.append(el('circle', { cx: MEGA.x + 40, cy: MEGA.y + 100, r: 3, class: 'mega-ledon' }));
  mega.append(el('text', { x: MEGA.x + 46, y: MEGA.y + 103, class: 'mega-tiny' }, 'ON'));
  // header strips
  const top = pinXY('D13');
  const bottom = pinXY('A0');
  mega.append(el('rect', { x: MEGA.x + 20, y: top.y - 8, width: MEGA.width - 30, height: 16, class: 'mega-header' }));
  mega.append(el('rect', { x: MEGA.x + 60, y: bottom.y - 8, width: MEGA.width - 70, height: 16, class: 'mega-header' }));
  for (const name of DRAWN_PINS) {
    const { x, y } = pinXY(name);
    const label = canonicalPinName(name).replace(/^D/, '');
    const isTop = y < MEGA.y + MEGA.height / 2;
    const g = el('g', { class: 'hdr-pin', 'data-ep': `p:${name}` });
    g.append(el('rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'hdr-hole' }));
    g.append(el('title', {}, name === 'GND1' || name === 'GND2' ? 'GND' : canonicalPinName(name)));
    const t = el('text', { class: 'hdr-label', transform: `translate(${x + 2.5} ${isTop ? y + 12 : y - 12}) rotate(${isTop ? 90 : -90})` }, label);
    if (label === '13') t.classList.add('hdr-13');
    g.append(t);
    mega.append(g);
  }
  layer.append(mega);

  // --- breadboard
  const bb = el('g', { class: 'breadboard' });
  bb.append(el('rect', { x: BOARD.x, y: BOARD.y, width: BOARD.width, height: BOARD.height, rx: 6, class: 'bb-body' }));
  // centre gap
  const gapY = (holeXY(1, 'e').y + holeXY(1, 'f').y) / 2;
  bb.append(el('rect', { x: BOARD.x + 6, y: gapY - 5, width: BOARD.width - 12, height: 10, class: 'bb-gap' }));
  // rails: lines + holes
  for (const rail of RAILS) {
    const first = railXY(rail, 0);
    const last = railXY(rail, RAIL_HOLES - 1);
    const plus = rail.endsWith('+');
    const ly = first.y + (rail.startsWith('T') ? (plus ? -9 : 9) : plus ? 9 : -9);
    bb.append(el('line', { x1: first.x - 8, y1: ly, x2: last.x + 8, y2: ly, class: plus ? 'rail-line plus' : 'rail-line minus' }));
    bb.append(el('text', { x: first.x - 14, y: first.y + 3, class: plus ? 'rail-sign plus' : 'rail-sign minus' }, plus ? '+' : '−'));
    bb.append(el('text', { x: last.x + 10, y: first.y + 3, class: plus ? 'rail-sign plus' : 'rail-sign minus' }, plus ? '+' : '−'));
    for (let i = 0; i < RAIL_HOLES; i++) {
      const { x, y } = railXY(rail, i);
      bb.append(el('circle', { cx: x, cy: y, r: 3.6, class: 'hole', 'data-ep': `r:${rail}:${i}` }));
    }
  }
  // terminal strips
  for (let col = 1; col <= BB_COLS; col++) {
    if (col === 1 || col % 5 === 0) {
      const xa = holeXY(col, 'a');
      bb.append(el('text', { x: xa.x, y: xa.y - 9, class: 'bb-num' }, String(col)));
      const xj = holeXY(col, 'j');
      bb.append(el('text', { x: xj.x, y: xj.y + 15, class: 'bb-num' }, String(col)));
    }
    for (const row of BB_ROWS) {
      const { x, y } = holeXY(col, row);
      bb.append(el('circle', { cx: x, cy: y, r: 3.6, class: 'hole', 'data-ep': `h:${col}${row}` }));
    }
  }
  for (const row of BB_ROWS) {
    const l = holeXY(1, row);
    const r = holeXY(BB_COLS, row);
    bb.append(el('text', { x: l.x - 12, y: l.y + 3, class: 'bb-row' }, row));
    bb.append(el('text', { x: r.x + 12, y: r.y + 3, class: 'bb-row' }, row));
  }
  layer.append(bb);
  // rails are powered by the bench: short fixed wires from the Mega 5V/GND
  const pw = el('g', { class: 'rail-power' });
  pw.append(railPowerWire(pinXY('5V'), railXY('B+', 0), WIRE_CSS.red));
  pw.append(railPowerWire(pinXY('GND1'), railXY('B-', 0), WIRE_CSS.black));
  pw.append(railPowerWire(pinXY('GND'), railXY('T-', 0), WIRE_CSS.black));
  pw.append(railPowerWire(pinXY('5V'), railXY('T+', 0), WIRE_CSS.red));
  layer.append(pw);
}

function railPowerWire(a: { x: number; y: number }, b: { x: number; y: number }, color: string): SVGPathElement {
  return el('path', { d: wirePath(a, b), class: 'wire fixed', stroke: color });
}

// ---------------------------------------------------------------- wires
export function wirePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bulge = Math.min(40, len * 0.2);
  // perpendicular offset, always bending "up" on screen for readability
  const nx = (-dy / len) * bulge;
  const ny = (dx / len) * bulge;
  const sign = ny > 0 ? -1 : 1;
  const cx = (a.x + b.x) / 2 + nx * sign;
  const cy = (a.y + b.y) / 2 + ny * sign;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

export function renderWire(w: Wire, selected: boolean): SVGGElement {
  const a = endpointXY(w.from);
  const b = endpointXY(w.to);
  const d = wirePath(a, b);
  const g = el('g', { class: selected ? 'wire-g selected' : 'wire-g', 'data-wire': w.id });
  g.append(el('path', { d, class: 'wire-hit' }));
  if (selected) g.append(el('path', { d, class: 'wire-sel' }));
  g.append(el('path', { d, class: 'wire', stroke: WIRE_CSS[w.color] }));
  g.append(el('circle', { cx: a.x, cy: a.y, r: 3, class: 'wire-end', fill: WIRE_CSS[w.color] }));
  g.append(el('circle', { cx: b.x, cy: b.y, r: 3, class: 'wire-end', fill: WIRE_CSS[w.color] }));
  return g;
}

export function renderGhostWire(from: Endpoint, to: { x: number; y: number }, color: WireColor): SVGPathElement {
  return el('path', { d: wirePath(endpointXY(from), to), class: 'wire ghost', stroke: WIRE_CSS[color] });
}

// ---------------------------------------------------------------- parts
export interface PartVisual {
  selected: boolean;
  pressed: boolean;
  /** pot wiper 0..1 */
  potPos: number;
  /** LED brightness 0..1 */
  brightness: number;
  /** flagged by the wiring check */
  issue: boolean;
  /** draw as a placement ghost (valid / invalid) */
  ghost?: 'ok' | 'bad';
}

const DEFAULT_VISUAL: PartVisual = { selected: false, pressed: false, potPos: 0.5, brightness: 0, issue: false };

export function partTitle(p: Part): string {
  switch (p.kind) {
    case 'resistor':
      return `Resistor ${resistorLabel(p.params.value ?? 0)}`;
    case 'led':
      return `LED (${p.params.color ?? 'red'})${p.burned ? ' — burned out! double-click to replace' : ''} — long leg (+) on the left`;
    case 'button':
      return 'Push button — click the cap to press';
    case 'pot':
      return 'Potentiometer 10kΩ — drag the knob';
    case 'buzzer':
      return 'Buzzer — + leg on the left';
    case 'ldr':
      return 'LDR (light sensor)';
  }
}

export function renderPart(p: Part, v: Partial<PartVisual> = {}): SVGGElement {
  const vis = { ...DEFAULT_VISUAL, ...v };
  const legs = legEndpoints(p).map((l) => (l.endpoint ? endpointXY(l.endpoint) : null));
  const cls = ['part', p.kind, vis.selected ? 'selected' : '', vis.issue ? 'issue' : '', vis.ghost ? `ghost ${vis.ghost}` : '', p.burned ? 'burned' : '']
    .filter(Boolean)
    .join(' ');
  const g = el('g', { class: cls, 'data-part': p.id });
  if (!vis.ghost) g.append(el('title', {}, partTitle(p)));
  const pts = legs.filter((x): x is { x: number; y: number } => x !== null);
  if (pts.length !== legs.length) {
    // off-board ghost: draw where the legs would be, approximately
    const a = holeXY(Math.max(1, Math.min(BB_COLS, p.col)), p.row);
    g.append(el('circle', { cx: a.x, cy: a.y, r: 8, class: 'part-bad' }));
    return g;
  }
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const bbox = { x: Math.min(...xs) - 7, y: Math.min(...ys) - 22, w: Math.max(...xs) - Math.min(...xs) + 14, h: Math.max(...ys) - Math.min(...ys) + 29 };

  if (p.kind === 'button') {
    drawButton(g, pts, vis.pressed);
  } else {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const body = el('g', { transform: `translate(${a.x} ${a.y}) rotate(${angle})` });
    switch (p.kind) {
      case 'resistor':
        drawResistor(body, L, p.params.value ?? 220);
        break;
      case 'led':
        drawLed(body, L, p.params.color ?? 'red', vis.brightness, !!p.burned);
        break;
      case 'pot':
        drawPot(body, L, vis.potPos);
        break;
      case 'buzzer':
        drawBuzzer(body, L);
        break;
      case 'ldr':
        drawLdr(body, L);
        break;
    }
    g.append(body);
  }
  if (vis.selected || vis.issue) {
    g.append(el('rect', { x: bbox.x, y: bbox.y, width: bbox.w, height: bbox.h, rx: 4, class: 'part-outline' }));
  }
  return g;
}

function leg(g: SVGGElement, x1: number, y1: number, x2: number, y2: number, cls = 'leg'): void {
  g.append(el('line', { x1, y1, x2, y2, class: cls }));
}

const BAND_COLORS: Record<number, string> = {
  0: '#000',
  1: '#8b4513',
  2: '#e02020',
  3: '#f28c28',
  4: '#f2d41d',
  5: '#2aa84a',
  6: '#2f6fe0',
  7: '#8f4fd6',
  8: '#888',
  9: '#fff',
};

function resistorBands(ohms: number): string[] {
  const digits = String(Math.round(ohms)).replace(/0+$/, '');
  const d1 = Number(digits[0] ?? 0);
  const d2 = Number(digits[1] ?? 0);
  const zeros = String(Math.round(ohms)).length - 2;
  return [BAND_COLORS[d1]!, BAND_COLORS[d2]!, BAND_COLORS[Math.max(0, zeros)]!, '#d4a017'];
}

function drawResistor(g: SVGGElement, L: number, ohms: number): void {
  const bodyL = Math.min(22, L - 10);
  const x0 = (L - bodyL) / 2;
  leg(g, 0, 0, x0, 0);
  leg(g, x0 + bodyL, 0, L, 0);
  g.append(el('rect', { x: x0, y: -4.5, width: bodyL, height: 9, rx: 3, class: 'res-body' }));
  const bands = resistorBands(ohms);
  bands.forEach((c, i) => {
    const bx = x0 + 3 + i * (i === 3 ? 4.5 : 3.5) + (i === 3 ? bodyL - 20 : 0);
    g.append(el('rect', { x: bx, y: -4.5, width: 2, height: 9, fill: c }));
  });
}

function drawLed(g: SVGGElement, L: number, color: LedColor, brightness: number, burned: boolean): void {
  const cx = L / 2;
  const cy = -11;
  const css = LED_CSS[color];
  leg(g, 0, 0, 1, -5, 'leg anode');
  leg(g, L, 0, L - 1, -5);
  leg(g, 1, -5, cx - 3, -7, 'leg anode');
  leg(g, L - 1, -5, cx + 3, -7);
  const b = burned ? 0 : Math.max(0, Math.min(1, brightness));
  g.append(el('circle', { cx, cy, r: 13, class: 'led-glow', fill: css, style: `opacity:${(0.75 * b).toFixed(3)}` }));
  // dome with a flat edge on the cathode side
  const dome = el('path', {
    d: `M ${cx - 6.5} ${cy + 4} L ${cx - 6.5} ${cy} A 6.5 6.5 0 1 1 ${cx + 6.5} ${cy} L ${cx + 6.5} ${cy + 4} Z`,
    class: 'led-body',
    fill: burned ? '#3a3a3a' : css,
    style: `fill-opacity:${(0.35 + 0.65 * b).toFixed(3)}`,
  });
  g.append(dome);
  if (burned) g.append(el('path', { d: `M ${cx - 4} ${cy - 5} l 3 4 l -2 3 l 4 4`, class: 'led-crack' }));
  g.append(el('text', { x: 1, y: 8, class: 'part-tiny' }, '+'));
}

function drawPot(g: SVGGElement, L: number, pos: number): void {
  for (const x of [0, L / 2, L]) leg(g, x, 0, x, -4);
  g.append(el('rect', { x: -7, y: -24, width: L + 14, height: 21, rx: 2, class: 'pot-body' }));
  const kx = L / 2;
  const ky = -13.5;
  const knob = el('g', { 'data-role': 'knob', class: 'pot-knob' });
  knob.append(el('circle', { cx: kx, cy: ky, r: 7.5, class: 'pot-knob-disc' }));
  const ang = -135 + 270 * Math.max(0, Math.min(1, pos));
  knob.append(el('line', { x1: kx, y1: ky, x2: kx, y2: ky - 6.5, class: 'pot-knob-mark', transform: `rotate(${ang} ${kx} ${ky})` }));
  g.append(knob);
}

function drawBuzzer(g: SVGGElement, L: number): void {
  leg(g, 0, 0, 0, -3);
  leg(g, L, 0, L, -3);
  g.append(el('circle', { cx: L / 2, cy: -13, r: 13, class: 'buzzer-body' }));
  g.append(el('circle', { cx: L / 2, cy: -13, r: 2.5, class: 'buzzer-hole' }));
  g.append(el('text', { x: -1, y: 7, class: 'part-tiny' }, '+'));
}

function drawLdr(g: SVGGElement, L: number): void {
  leg(g, 0, 0, 0, -4);
  leg(g, L, 0, L, -4);
  g.append(el('ellipse', { cx: L / 2, cy: -11, rx: 10, ry: 7, class: 'ldr-body' }));
  let d = `M ${L / 2 - 7} ${-14}`;
  for (let i = 0; i < 6; i++) d += ` l 2.3 ${i % 2 ? -5 : 5}`;
  g.append(el('path', { d, class: 'ldr-track' }));
}

function drawButton(g: SVGGElement, pts: { x: number; y: number }[], pressed: boolean): void {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  for (const q of pts) g.append(el('circle', { cx: q.x, cy: q.y, r: 2.2, class: 'leg-dot' }));
  g.append(el('rect', { x: x0 - 5, y: y0 - 5, width: x1 - x0 + 10, height: y1 - y0 + 10, rx: 3, class: 'btn-body' }));
  const cap = el('circle', { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, r: pressed ? 7 : 8, class: pressed ? 'btn-cap pressed' : 'btn-cap', 'data-role': 'cap' });
  g.append(cap);
}

/** key of the endpoint under an element, if it is a hole / header pin */
export function endpointOfElement(target: EventTarget | null): Endpoint | null {
  const e = (target as Element | null)?.closest?.('[data-ep]');
  const key = e?.getAttribute('data-ep');
  return key ? endpointFromKey(key) : null;
}

export { endpointKey };
