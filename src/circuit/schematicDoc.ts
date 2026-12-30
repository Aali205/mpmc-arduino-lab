/**
 * A hand-drawn circuit diagram for a custom experiment: standard symbols placed
 * on a grid plus wires between them. Pure model (no DOM) so the geometry can be
 * unit-tested; drawing lives in renderer/schematicDraw.ts and the editor in
 * renderer/schematicEditor.ts.
 */

export type SymbolKind =
  | 'arduino'
  | 'module'
  | 'resistor'
  | 'led'
  | 'diode'
  | 'capacitor'
  | 'button'
  | 'switch'
  | 'pot'
  | 'ldr'
  | 'buzzer'
  | 'lamp'
  | 'motor'
  | 'transistor'
  | 'battery'
  | 'vcc'
  | 'gnd'
  | 'dot'
  | 'text';

export type Rotation = 0 | 90 | 180 | 270;

export interface SchSymbol {
  id: string;
  kind: SymbolKind;
  /** centre, in diagram units (the grid is GRID units) */
  x: number;
  y: number;
  rot: Rotation;
  /** value / name shown next to the symbol (220Ω, LED, Arduino Uno, HC-SR04 …) */
  label?: string;
  /** pin names for 'arduino' (right side) and 'module' (left side) */
  pins?: string[];
  /** LED colour */
  color?: string;
}

export interface SchPoint {
  x: number;
  y: number;
}

export interface SchWire {
  id: string;
  points: SchPoint[];
}

export interface SchematicDoc {
  v: 1;
  w: number;
  h: number;
  symbols: SchSymbol[];
  wires: SchWire[];
}

export const GRID = 10;
export const DOC_W = 800;
export const DOC_H = 480;

export const SYMBOL_KINDS: readonly SymbolKind[] = [
  'arduino', 'module', 'resistor', 'led', 'diode', 'capacitor', 'button', 'switch', 'pot', 'ldr',
  'buzzer', 'lamp', 'motor', 'transistor', 'battery', 'vcc', 'gnd', 'dot', 'text',
];

export const DEFAULT_ARDUINO_PINS = ['D13', 'D8', 'A0', '5V', 'GND'];
export const DEFAULT_MODULE_PINS = ['VCC', 'GND', 'OUT'];
export const PIN_PITCH = 20;

export function emptyDoc(): SchematicDoc {
  return { v: 1, w: DOC_W, h: DOC_H, symbols: [], wires: [] };
}

export const snap = (v: number, grid = GRID): number => Math.round(v / grid) * grid;

/** unrotated bounding box (width, height) of a symbol, centred on its origin */
export function symbolSize(s: Pick<SchSymbol, 'kind' | 'pins' | 'label'>): { w: number; h: number } {
  switch (s.kind) {
    case 'arduino': {
      const n = (s.pins ?? DEFAULT_ARDUINO_PINS).length;
      return { w: 110, h: Math.max(80, n * PIN_PITCH + 40) };
    }
    case 'module': {
      const n = (s.pins ?? DEFAULT_MODULE_PINS).length;
      return { w: 80, h: Math.max(44, n * PIN_PITCH + 24) };
    }
    case 'pot':
    case 'ldr':
    case 'battery':
      return { w: 44, h: 40 };
    case 'transistor':
      return { w: 40, h: 40 };
    case 'vcc':
    case 'gnd':
      return { w: 24, h: 24 };
    case 'dot':
      return { w: 6, h: 6 };
    case 'text':
      return { w: Math.max(30, (s.label ?? '').length * 6), h: 14 };
    default:
      return { w: 40, h: 24 };
  }
}

/** terminals in local (unrotated) coordinates, with the name a wire can attach to */
export function localTerminals(s: Pick<SchSymbol, 'kind' | 'pins' | 'label'>): { name: string; x: number; y: number }[] {
  switch (s.kind) {
    case 'arduino': {
      const pins = s.pins ?? DEFAULT_ARDUINO_PINS;
      const { h } = symbolSize(s);
      const top = -h / 2 + 40;
      return pins.map((name, i) => ({ name, x: 55 + 15, y: top + i * PIN_PITCH }));
    }
    case 'module': {
      const pins = s.pins ?? DEFAULT_MODULE_PINS;
      const { h } = symbolSize(s);
      const top = -h / 2 + 24;
      return pins.map((name, i) => ({ name, x: -40 - 15, y: top + i * PIN_PITCH }));
    }
    case 'pot':
      return [{ name: '1', x: 0, y: -20 }, { name: '2', x: 0, y: 20 }, { name: 'wiper', x: 22, y: 0 }];
    case 'ldr':
    case 'battery':
      return [{ name: '1', x: 0, y: -20 }, { name: '2', x: 0, y: 20 }];
    case 'transistor':
      return [{ name: 'B', x: -20, y: 0 }, { name: 'C', x: 10, y: -20 }, { name: 'E', x: 10, y: 20 }];
    case 'vcc':
    case 'gnd':
    case 'dot':
      return [{ name: '1', x: 0, y: 0 }];
    case 'text':
      return [];
    case 'led':
    case 'diode':
      return [{ name: 'anode', x: -20, y: 0 }, { name: 'cathode', x: 20, y: 0 }];
    default:
      return [{ name: '1', x: -20, y: 0 }, { name: '2', x: 20, y: 0 }];
  }
}

export function rotatePoint(p: SchPoint, rot: Rotation): SchPoint {
  switch (rot) {
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/** terminals in diagram coordinates (rotation and position applied) */
export function terminals(s: SchSymbol): { name: string; x: number; y: number }[] {
  return localTerminals(s).map((t) => {
    const r = rotatePoint(t, s.rot);
    return { name: t.name, x: s.x + r.x, y: s.y + r.y };
  });
}

/** rotated bounding box in diagram coordinates */
export function bounds(s: SchSymbol): { x: number; y: number; w: number; h: number } {
  const { w, h } = symbolSize(s);
  const rw = s.rot === 90 || s.rot === 270 ? h : w;
  const rh = s.rot === 90 || s.rot === 270 ? w : h;
  return { x: s.x - rw / 2, y: s.y - rh / 2, w: rw, h: rh };
}

export const hit = (s: SchSymbol, p: SchPoint, pad = 4): boolean => {
  const b = bounds(s);
  return p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;
};

/** the nearest terminal of any symbol within `radius`, or null */
export function nearestTerminal(doc: SchematicDoc, p: SchPoint, radius = 12): { symbol: SchSymbol; name: string; x: number; y: number } | null {
  let best: { symbol: SchSymbol; name: string; x: number; y: number } | null = null;
  let bestD = radius * radius;
  for (const s of doc.symbols) {
    for (const t of terminals(s)) {
      const d = (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
      if (d <= bestD) {
        bestD = d;
        best = { symbol: s, name: t.name, x: t.x, y: t.y };
      }
    }
  }
  return best;
}

/** distance from p to the polyline, for selecting wires */
export function wireDistance(w: SchWire, p: SchPoint): number {
  let best = Infinity;
  for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i]!;
    const b = w.points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const qx = a.x + t * dx;
    const qy = a.y + t * dy;
    best = Math.min(best, Math.hypot(p.x - qx, p.y - qy));
  }
  return best;
}

export const nextRotation = (r: Rotation): Rotation => (((r + 90) % 360) as Rotation);

let counter = 0;
export const newId = (prefix: string): string => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Parse a stored document; anything malformed yields null. */
export function parseSchematicDoc(json: unknown): SchematicDoc | null {
  const d = json as SchematicDoc;
  if (!d || typeof d !== 'object' || d.v !== 1 || !Array.isArray(d.symbols) || !Array.isArray(d.wires)) return null;
  const symbols = d.symbols.filter(
    (s): s is SchSymbol => !!s && typeof s.id === 'string' && SYMBOL_KINDS.includes(s.kind) && Number.isFinite(s.x) && Number.isFinite(s.y) && [0, 90, 180, 270].includes(s.rot),
  );
  const wires = d.wires.filter((w): w is SchWire => !!w && typeof w.id === 'string' && Array.isArray(w.points) && w.points.length >= 2 && w.points.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)));
  return { v: 1, w: Number.isFinite(d.w) ? d.w : DOC_W, h: Number.isFinite(d.h) ? d.h : DOC_H, symbols, wires };
}

export const isEmptyDoc = (d: SchematicDoc | null | undefined): boolean => !d || (d.symbols.length === 0 && d.wires.length === 0);
