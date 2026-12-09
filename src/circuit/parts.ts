/**
 * Part catalogue: footprints (leg offsets in hole units), electrical roles of
 * the legs, and parameters. Pure data; no rendering here.
 */
import type { BbRow, Endpoint } from './geometry';
import { BB_ROWS, isValidHole } from './geometry';

export type PartKind = 'resistor' | 'led' | 'button' | 'pot' | 'buzzer' | 'ldr';
export type LedColor = 'red' | 'green' | 'yellow' | 'blue';
export type Rotation = 0 | 90 | 180 | 270;

export const RESISTOR_VALUES = [220, 330, 1000, 10000] as const;
export const LED_COLORS: readonly LedColor[] = ['red', 'green', 'yellow', 'blue'];
export const WIRE_COLORS = ['red', 'black', 'green', 'blue', 'yellow', 'orange', 'purple', 'white'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

export interface LegDef {
  name: string;
  /** offset from the anchor hole at rotation 0, in holes (dcol, drow; drow > 0 = down) */
  dc: number;
  dr: number;
}

export interface PartDef {
  kind: PartKind;
  legs: LegDef[];
  /** leg pairs that are always connected inside the part (4-leg button) */
  internalShorts: [string, string][];
}

export const PART_DEFS: Record<PartKind, PartDef> = {
  resistor: {
    kind: 'resistor',
    legs: [
      { name: '1', dc: 0, dr: 0 },
      { name: '2', dc: 3, dr: 0 },
    ],
    internalShorts: [],
  },
  led: {
    kind: 'led',
    legs: [
      { name: 'anode', dc: 0, dr: 0 },
      { name: 'cathode', dc: 1, dr: 0 },
    ],
    internalShorts: [],
  },
  /** 4-leg tactile switch, meant to straddle the centre gap (anchor on row e). */
  button: {
    kind: 'button',
    legs: [
      { name: '1a', dc: 0, dr: 0 },
      { name: '1b', dc: 2, dr: 0 },
      { name: '2a', dc: 0, dr: 1 },
      { name: '2b', dc: 2, dr: 1 },
    ],
    internalShorts: [
      ['1a', '1b'],
      ['2a', '2b'],
    ],
  },
  pot: {
    kind: 'pot',
    legs: [
      { name: 'end1', dc: 0, dr: 0 },
      { name: 'wiper', dc: 1, dr: 0 },
      { name: 'end2', dc: 2, dr: 0 },
    ],
    internalShorts: [],
  },
  buzzer: {
    kind: 'buzzer',
    legs: [
      { name: '+', dc: 0, dr: 0 },
      { name: '-', dc: 1, dr: 0 },
    ],
    internalShorts: [],
  },
  ldr: {
    kind: 'ldr',
    legs: [
      { name: '1', dc: 0, dr: 0 },
      { name: '2', dc: 1, dr: 0 },
    ],
    internalShorts: [],
  },
};

export interface PartParams {
  /** resistor: ohms */
  value?: number;
  /** led */
  color?: LedColor;
}

export interface Part {
  id: string;
  kind: PartKind;
  /** anchor hole of leg 0 */
  col: number;
  row: BbRow;
  rotation: Rotation;
  params: PartParams;
  /** LED destroyed by over-current; stays dead until replaced */
  burned?: boolean;
}

export interface Wire {
  id: string;
  from: Endpoint;
  to: Endpoint;
  color: WireColor;
}

/** The student's circuit: what is on the board. */
export interface Circuit {
  parts: Part[];
  wires: Wire[];
}

/** Live state of interactive parts (not part of the undo history). */
export interface BenchState {
  /** ids of buttons currently held down */
  pressed: string[];
  /** pot wiper position 0..1 per pot id (default 0.5) */
  potPosition: Record<string, number>;
  /** room light 0 (dark) .. 1 (bright) for every LDR */
  roomLight: number;
}

export const DEFAULT_BENCH: BenchState = { pressed: [], potPosition: {}, roomLight: 0.8 };

export const POT_OHMS = 10_000;
/** LDR: ~1 kΩ in bright light, ~200 kΩ in the dark */
export function ldrOhms(roomLight: number): number {
  const l = Math.max(0, Math.min(1, roomLight));
  return 200_000 * Math.pow(10, -2.3 * l);
}

function rotate(dc: number, dr: number, rotation: Rotation): { dc: number; dr: number } {
  switch (rotation) {
    case 0:
      return { dc, dr };
    case 90:
      return { dc: -dr, dr: dc };
    case 180:
      return { dc: -dc, dr: -dr };
    case 270:
      return { dc: dr, dr: -dc };
  }
}

/** Where each leg of a placed part sits. Returns null for a leg that falls off the board. */
export function legEndpoints(part: Part): { name: string; endpoint: Endpoint | null }[] {
  const def = PART_DEFS[part.kind];
  const rowIdx = BB_ROWS.indexOf(part.row);
  return def.legs.map((leg) => {
    const o = rotate(leg.dc, leg.dr, part.rotation);
    const col = part.col + o.dc;
    const r = rowIdx + o.dr;
    const row = BB_ROWS[r];
    if (row === undefined || !isValidHole(col, row)) return { name: leg.name, endpoint: null };
    return { name: leg.name, endpoint: { type: 'hole', col, row } };
  });
}

export function partFits(part: Part): boolean {
  return legEndpoints(part).every((l) => l.endpoint !== null);
}

export function legEndpoint(part: Part, legName: string): Endpoint {
  const l = legEndpoints(part).find((x) => x.name === legName);
  if (!l?.endpoint) throw new Error(`leg ${legName} of ${part.id} is off the board`);
  return l.endpoint;
}

export function resistorLabel(ohms: number): string {
  if (ohms >= 1000) return `${ohms / 1000}kΩ`;
  return `${ohms}Ω`;
}
