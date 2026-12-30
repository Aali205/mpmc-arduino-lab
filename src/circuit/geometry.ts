/**
 * Physical layout of the bench: a full-size breadboard (63 columns, rows a–j,
 * two power rails on each side) and the Arduino headers of the chosen board.
 * Pure data + helpers; shared by the netlist (electrical node ids) and the
 * renderer (coordinates).
 */
import { BOARDS, DEFAULT_BOARD, arduinoPinNumber as boardPinNumber, boardDef, canonicalPinName as boardCanonical, type BoardKind } from './boards';

export const BB_COLS = 63;
export const BB_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export type BbRow = (typeof BB_ROWS)[number];
export type RailId = 'T+' | 'T-' | 'B+' | 'B-';
export const RAILS: readonly RailId[] = ['T+', 'T-', 'B+', 'B-'];
/** holes per rail (10 groups of 5) */
export const RAIL_HOLES = 50;

/** Where a wire end or a part leg sits. */
export type Endpoint =
  | { type: 'hole'; col: number; row: BbRow }
  | { type: 'rail'; rail: RailId; index: number }
  | { type: 'pin'; name: string };

export type PinName = string; // 'D13', 'A0', '5V', 'GND', ...

/** Electrical node id of an endpoint (what the netlist unions). */
export function nodeIdOf(e: Endpoint, board: BoardKind = DEFAULT_BOARD): string {
  switch (e.type) {
    case 'hole':
      return BB_ROWS.indexOf(e.row) < 5 ? `bb:T${e.col}` : `bb:B${e.col}`;
    case 'rail':
      return `rail:${e.rail}`;
    case 'pin':
      return pinNodeId(e.name, board);
  }
}

/** All GND pins share one node; aliases (SDA/SCL) share the node of the pin they duplicate. */
export function pinNodeId(name: PinName, board: BoardKind = DEFAULT_BOARD): string {
  return `pin:${boardCanonical(name, board)}`;
}

export const canonicalPinName = boardCanonical;
export const arduinoPinNumber = boardPinNumber;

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
  x: 420,
  y: 96,
  /** padding around the hole field */
  pad: 18,
  get width(): number {
    return (BB_COLS - 1) * PITCH + 2 * this.pad + 2 * PITCH;
  },
  get height(): number {
    // rows T+ (0) … B+ (16): the body must enclose the bottom power rails too
    return 16 * PITCH + 2 * this.pad;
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

export function endpointXY(e: Endpoint, board: BoardKind = DEFAULT_BOARD): { x: number; y: number } {
  switch (e.type) {
    case 'hole':
      return holeXY(e.col, e.row);
    case 'rail':
      return railXY(e.rail, e.index);
    case 'pin':
      return pinXY(e.name, board);
  }
}

/** SVG canvas size (user units); the workbench zooms/pans inside it */
export const VIEW = { width: BOARD.x + BOARD.width + 24, height: 420 };

/** Where the Arduino board is drawn (left of the breadboard, vertically centred on it). */
export function boardRect(board: BoardKind = DEFAULT_BOARD): { x: number; y: number; width: number; height: number } {
  const b = boardDef(board);
  const midY = BOARD.y + BOARD.height / 2;
  return { x: 20, y: midY - b.height / 2, width: b.width, height: b.height };
}

const pinPositionCache = new Map<BoardKind, Map<string, { x: number; y: number }>>();

function pinPositions(board: BoardKind): Map<string, { x: number; y: number }> {
  let m = pinPositionCache.get(board);
  if (m) return m;
  m = new Map();
  const b = BOARDS[board];
  const r = boardRect(board);
  const P = PITCH;
  // top header(s): right-to-left like the real boards
  let x = r.x + r.width - 24;
  const y = r.y + 14;
  const seen = new Map<string, number>();
  // a repeated name (GND, 5V) is drawn as GND, GND1, GND2 … (canonicalPinName maps them back)
  const put = (name: string, px: number, py: number): void => {
    const k = seen.get(name) ?? 0;
    seen.set(name, k + 1);
    m!.set(k === 0 ? name : `${name}${k}`, { x: px, y: py });
  };
  for (const g of b.top) {
    for (const name of g.pins) {
      put(name, x, y);
      x -= P;
    }
    x -= P / 2;
  }
  // bottom header(s): left-to-right
  x = r.x + (board === 'nano' || board === 'promini' ? r.width - 24 - P * (b.bottom[0]!.pins.length - 1) : 70);
  const yb = r.y + r.height - 14;
  for (const g of b.bottom) {
    for (const name of g.pins) {
      put(name, x, yb);
      x += P;
    }
    x += P / 2;
  }
  // vertical columns: top → bottom
  for (const c of b.columns ?? []) {
    const cx = r.x + r.width - c.dx;
    c.pins.forEach((name, i) => put(name, cx, r.y + c.dy + i * P));
  }
  pinPositionCache.set(board, m);
  return m;
}

/** Pin names that have a drawn position (GND appears as 'GND', 'GND1', 'GND2'). */
export function drawnPins(board: BoardKind = DEFAULT_BOARD): readonly string[] {
  return [...pinPositions(board).keys()];
}

export function pinXY(name: PinName, board: BoardKind = DEFAULT_BOARD): { x: number; y: number } {
  const p = pinPositions(board).get(name);
  if (!p) throw new Error(`no drawn position for pin ${name} on ${board}`);
  return p;
}

export function hasDrawnPin(name: PinName, board: BoardKind = DEFAULT_BOARD): boolean {
  return pinPositions(board).has(name);
}
