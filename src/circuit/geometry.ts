/**
 * Physical layout of the bench: a half-size breadboard (30 columns, rows a–j,
 * two power rails on each side) and the Arduino Mega headers. Pure data +
 * helpers; shared by the netlist (electrical node ids) and the renderer
 * (coordinates).
 */

export const BB_COLS = 30;
export const BB_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export type BbRow = (typeof BB_ROWS)[number];
export type RailId = 'T+' | 'T-' | 'B+' | 'B-';
export const RAILS: readonly RailId[] = ['T+', 'T-', 'B+', 'B-'];
/** holes per rail (5 groups of 5) */
export const RAIL_HOLES = 25;

/** Where a wire end or a part leg sits. */
export type Endpoint =
  | { type: 'hole'; col: number; row: BbRow }
  | { type: 'rail'; rail: RailId; index: number }
  | { type: 'pin'; name: string };

export type PinName = string; // 'D13', 'A0', '5V', 'GND', ...

/** Arduino header pins exposed on the bench, grouped as drawn on the board. */
export const MEGA_HEADERS: { group: string; pins: PinName[] }[] = [
  { group: 'digital-high', pins: ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'] },
  { group: 'digital-low', pins: ['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'] },
  { group: 'comm', pins: ['D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20', 'D21'] },
  { group: 'power', pins: ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'] },
  { group: 'analog-low', pins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'] },
  { group: 'analog-high', pins: ['A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15'] },
];

/** Electrical node id of an endpoint (what the netlist unions). */
export function nodeIdOf(e: Endpoint): string {
  switch (e.type) {
    case 'hole':
      return BB_ROWS.indexOf(e.row) < 5 ? `bb:T${e.col}` : `bb:B${e.col}`;
    case 'rail':
      return `rail:${e.rail}`;
    case 'pin':
      return pinNodeId(e.name);
  }
}

/** All GND pins share one node; everything else is its own node. */
export function pinNodeId(name: PinName): string {
  return `pin:${canonicalPinName(name)}`;
}

/** Arduino digital pin number for a 'Dn' / 'An' node, or null for power pins. */
export function arduinoPinNumber(name: PinName): number | null {
  const d = /^D(\d+)$/.exec(name);
  if (d) return Number(d[1]);
  const a = /^A(\d+)$/.exec(name);
  if (a) return 54 + Number(a[1]);
  if (name === 'SDA') return 20;
  if (name === 'SCL') return 21;
  return null;
}

export function endpointKey(e: Endpoint): string {
  switch (e.type) {
    case 'hole':
      return `h:${e.col}${e.row}`;
    case 'rail':
      return `r:${e.rail}:${e.index}`;
    case 'pin':
      return `p:${e.name}`;
  }
}

export function sameEndpoint(a: Endpoint, b: Endpoint): boolean {
  return endpointKey(a) === endpointKey(b);
}

export function isValidHole(col: number, row: string): row is BbRow {
  return Number.isInteger(col) && col >= 1 && col <= BB_COLS && (BB_ROWS as readonly string[]).includes(row);
}

// ---------------------------------------------------------------------------
// Rendering coordinates (SVG user units). The renderer and the hit-testing
// both use these, so a part drawn at a hole is exactly where its leg connects.
// ---------------------------------------------------------------------------
export const PITCH = 12; // hole pitch
export const BOARD = {
  /** breadboard top-left corner */
  x: 400,
  y: 40,
  /** padding around the hole field */
  pad: 18,
  get width(): number {
    return (BB_COLS - 1) * PITCH + 2 * this.pad + 2 * PITCH;
  },
  get height(): number {
    return 14 * PITCH + 2 * this.pad;
  },
};

/** Row index on the vertical axis (rails above/below the terminal strips). */
const ROW_Y: Record<string, number> = {
  'T+': 0,
  'T-': 1,
  a: 3,
  b: 4,
  c: 5,
  d: 6,
  e: 7,
  f: 9,
  g: 10,
  h: 11,
  i: 12,
  j: 13,
  'B-': 15,
  'B+': 16,
};

export function holeXY(col: number, row: BbRow): { x: number; y: number } {
  return {
    x: BOARD.x + BOARD.pad + PITCH + (col - 1) * PITCH,
    y: BOARD.y + BOARD.pad + ROW_Y[row]! * PITCH,
  };
}

/** rail hole index 0..49 → column position (groups of 5 with a gap) */
export function railCol(index: number): number {
  return 2 + index + Math.floor(index / 5);
}

export function railXY(rail: RailId, index: number): { x: number; y: number } {
  return {
    x: BOARD.x + BOARD.pad + PITCH + (railCol(index) - 1) * PITCH,
    y: BOARD.y + BOARD.pad + ROW_Y[rail]! * PITCH,
  };
}

export function endpointXY(e: Endpoint): { x: number; y: number } {
  switch (e.type) {
    case 'hole':
      return holeXY(e.col, e.row);
    case 'rail':
      return railXY(e.rail, e.index);
    case 'pin':
      return pinXY(e.name);
  }
}

// Arduino Mega drawing: 330 × 230 at (20, 60). Header pins are laid out here.
export const MEGA = { x: 20, y: 60, width: 350, height: 236 };
/** SVG canvas size (user units) */
export const VIEW = { width: BOARD.x + BOARD.width + 20, height: 320 };

const pinPositions = new Map<string, { x: number; y: number }>();
{
  const P = PITCH;
  // top header, right-to-left like the real board: SCL SDA AREF GND 13..8 | 7..0 | 14..21
  let x = MEGA.x + MEGA.width - 24;
  const y = MEGA.y + 14;
  const topGroups = [MEGA_HEADERS[0]!.pins, MEGA_HEADERS[1]!.pins, MEGA_HEADERS[2]!.pins];
  for (const g of topGroups) {
    for (const name of g) {
      pinPositions.set(name === 'GND' ? 'GND' : name, { x, y });
      x -= P;
    }
    x -= P / 2;
  }
  // bottom headers, left-to-right: power | A0..A7 | A8..A15
  x = MEGA.x + 70;
  const yb = MEGA.y + MEGA.height - 14;
  const bottomGroups = [MEGA_HEADERS[3]!.pins, MEGA_HEADERS[4]!.pins, MEGA_HEADERS[5]!.pins];
  let gndSeen = 0;
  for (const g of bottomGroups) {
    for (const name of g) {
      if (name === 'GND') {
        pinPositions.set(`GND${++gndSeen}`, { x, y: yb });
      } else {
        pinPositions.set(name, { x, y: yb });
      }
      x += P;
    }
    x += P / 2;
  }
}

/** Pin names that have a drawn position (GND appears as 'GND', 'GND1', 'GND2'). */
export const DRAWN_PINS: readonly string[] = [...pinPositions.keys()];

export function pinXY(name: PinName): { x: number; y: number } {
  const p = pinPositions.get(name);
  if (!p) throw new Error(`no drawn position for pin ${name}`);
  return p;
}

/** 'GND1' / 'GND2' are drawn aliases of the GND node. */
export function canonicalPinName(name: string): PinName {
  return /^GND\d?$/.test(name) ? 'GND' : name;
}
