/**
 * Part model: footprints (leg offsets in hole units), electrical roles of the
 * legs, parameters, and the registry every part kind lives in. Pure data; no
 * rendering here. The classic passive parts (resistor, LED, button, pot,
 * buzzer, LDR, …) are solved by the resistive solver; "modules" (sensors,
 * displays, drivers) are simulated by behaviours in src/sim and talk to the
 * MCU through digital/analog lines (see src/sim/bus.ts).
 */
import type { BoardKind } from './boards';
import type { BbRow, Endpoint } from './geometry';
import { BB_ROWS, isValidHole } from './geometry';

export type PartKind = string;
export type LedColor = 'red' | 'green' | 'yellow' | 'blue' | 'white' | 'orange';
export type Rotation = 0 | 90 | 180 | 270;

export interface Msg {
  en: string;
  ar: string;
}

export const RESISTOR_VALUES = [100, 220, 330, 470, 1000, 2200, 4700, 10000, 100000] as const;
export const LED_COLORS: readonly LedColor[] = ['red', 'green', 'yellow', 'blue', 'white', 'orange'];
export const WIRE_COLORS = ['red', 'black', 'green', 'blue', 'yellow', 'orange', 'purple', 'white'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

export interface LegDef {
  name: string;
  /** offset from the anchor hole at rotation 0, in holes (dcol, drow; drow > 0 = down) */
  dc: number;
  dr: number;
  /** shown next to the leg on the drawing (defaults to name) */
  label?: string;
}

export type PartCategory = 'basic' | 'input' | 'sensor' | 'output' | 'display' | 'motor' | 'comm' | 'logic';

/** A slider / toggle the student can set on a module (inspector panel). */
export interface ControlDef {
  key: string;
  label: Msg;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
  /** render as an on/off toggle */
  toggle?: boolean;
}

export interface ModuleSpec {
  /** leg that must be on a 5V (or 3V3) net and the leg that must be on GND, for the module to work */
  vcc?: string;
  gnd?: string;
  /** accept 3V3 as power too */
  allow3v3?: boolean;
  /** data legs that carry an internal pull-up (open-drain buses like DHT, 1-Wire, I2C modules) */
  pullup?: string[];
  /** legs that stay with the resistive solver (relay contacts): the bus never owns their nets */
  passiveLegs?: string[];
  controls?: ControlDef[];
}

export interface OptionDef {
  key: string;
  label: Msg;
  values: { value: string | number; label: string }[];
  /** free text instead of a list (HC-05 Bluetooth name) */
  text?: { default: string; maxLength: number; hint: Msg };
}

export interface PartDef {
  kind: PartKind;
  category: PartCategory;
  label: Msg;
  legs: LegDef[];
  /** leg pairs that are always connected inside the part (4-leg button) */
  internalShorts: [string, string][];
  /** row the placement ghost starts on */
  defaultRow?: BbRow;
  /** choices offered in the parts bin (resistor value, LED colour, strip length …) */
  options?: OptionDef[];
  /** present on modules simulated in the worker */
  module?: ModuleSpec;
  /** short help shown in the part's tooltip */
  hint?: Msg;
}

const m = (en: string, ar: string): Msg => ({ en, ar });

/** N legs in a row at pitch 1, named in order */
export const rowLegs = (names: string[], labels?: string[]): LegDef[] =>
  names.map((name, i) => ({ name, dc: i, dr: 0, ...(labels?.[i] !== undefined ? { label: labels[i]! } : {}) }));

/** two rows straddling the centre gap (anchor on row e): top row names, bottom row names (left→right) */
export const dipLegs = (top: string[], bottom: string[]): LegDef[] => [
  ...top.map((name, i) => ({ name, dc: i, dr: 0 })),
  ...bottom.map((name, i) => ({ name, dc: i, dr: 1 })),
];

/** the classic parts of milestones 1–6 */
const BASIC: PartDef[] = [
  {
    kind: 'resistor',
    category: 'basic',
    label: m('Resistor', 'مقاومة'),
    legs: [
      { name: '1', dc: 0, dr: 0 },
      { name: '2', dc: 3, dr: 0 },
    ],
    internalShorts: [],
    options: [{ key: 'value', label: m('Value', 'القيمة'), values: RESISTOR_VALUES.map((v) => ({ value: v, label: resistorLabel(v) })) }],
  },
  {
    kind: 'led',
    category: 'basic',
    label: m('LED', 'ليد'),
    legs: [
      { name: 'anode', dc: 0, dr: 0 },
      { name: 'cathode', dc: 1, dr: 0 },
    ],
    internalShorts: [],
    options: [{ key: 'color', label: m('Colour', 'اللون'), values: LED_COLORS.map((c) => ({ value: c, label: c })) }],
  },
  {
    /** 4-leg tactile switch, meant to straddle the centre gap (anchor on row e). */
    kind: 'button',
    category: 'basic',
    label: m('Push button', 'زر ضغط'),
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
    defaultRow: 'e',
  },
  {
    kind: 'pot',
    category: 'basic',
    label: m('Potentiometer 10k', 'مقاومة متغيرة 10k'),
    legs: [
      { name: 'end1', dc: 0, dr: 0 },
      { name: 'wiper', dc: 1, dr: 0 },
      { name: 'end2', dc: 2, dr: 0 },
    ],
    internalShorts: [],
  },
  {
    kind: 'buzzer',
    category: 'basic',
    label: m('Buzzer', 'بازر'),
    legs: [
      { name: '+', dc: 0, dr: 0 },
      { name: '-', dc: 1, dr: 0 },
    ],
    internalShorts: [],
  },
  {
    kind: 'ldr',
    category: 'sensor',
    label: m('LDR (light)', 'مقاومة ضوئية'),
    legs: [
      { name: '1', dc: 0, dr: 0 },
      { name: '2', dc: 1, dr: 0 },
    ],
    internalShorts: [],
  },
];

/** The registry: filled by src/circuit/catalog.ts at startup (imported for its side effect). */
export const PART_DEFS: Record<PartKind, PartDef> = {};
export function registerParts(defs: PartDef[]): void {
  for (const d of defs) PART_DEFS[d.kind] = d;
}
registerParts(BASIC);

export function partDef(kind: PartKind): PartDef {
  const d = PART_DEFS[kind];
  if (!d) throw new Error(`unknown part kind ${kind}`);
  return d;
}

export const isModule = (kind: PartKind): boolean => PART_DEFS[kind]?.module !== undefined;

export interface PartParams {
  /** resistor: ohms */
  value?: number;
  /** led */
  color?: LedColor;
  /** generic option values (strip length, I2C address, …) */
  [key: string]: string | number | undefined;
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
  /** which Arduino sits on the bench (older saved circuits: Mega) */
  board?: BoardKind;
}

/** Live state of interactive parts (not part of the undo history). */
export interface BenchState {
  /** ids of buttons currently held down; keypad keys as "<partId>:<key>" */
  pressed: string[];
  /** pot wiper position 0..1 per pot id (default 0.5) */
  potPosition: Record<string, number>;
  /** room light 0 (dark) .. 1 (bright) for every LDR */
  roomLight: number;
  /** module controls (temperature, distance, switch positions …) per part id */
  module: Record<string, Record<string, number>>;
}

export const DEFAULT_BENCH: BenchState = { pressed: [], potPosition: {}, roomLight: 0.8, module: {} };

export const POT_OHMS = 10_000;
/** LDR: ~1 kΩ in bright light, ~200 kΩ in the dark */
export function ldrOhms(roomLight: number): number {
  const l = Math.max(0, Math.min(1, roomLight));
  return 200_000 * Math.pow(10, -2.3 * l);
}

/** value of a module control, falling back to the control's default */
export function controlValue(bench: BenchState, part: Part, key: string): number {
  const v = bench.module[part.id]?.[key];
  if (v !== undefined) return v;
  const c = PART_DEFS[part.kind]?.module?.controls?.find((x) => x.key === key);
  return c?.default ?? 0;
}

export function rotate(dc: number, dr: number, rotation: Rotation): { dc: number; dr: number } {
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
  const def = partDef(part.kind);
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
  if (ohms >= 1_000_000) return `${ohms / 1_000_000}MΩ`;
  if (ohms >= 1000) return `${ohms / 1000}kΩ`;
  return `${ohms}Ω`;
}
