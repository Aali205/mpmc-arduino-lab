/**
 * The Arduino boards the bench can hold. Pure data: pin names, numbering,
 * special-function pins and the header layout the renderer draws. The
 * emulator side (src/emulator) picks its CPU model from `mcu`.
 */
export type BoardKind = 'mega' | 'uno' | 'nano' | 'promini';
export type Mcu = 'atmega2560' | 'atmega328p';

export interface HeaderGroup {
  group: string;
  pins: string[];
}

export interface BoardDef {
  kind: BoardKind;
  name: string;
  mcu: Mcu;
  /** arduino-cli fully qualified board name */
  fqbn: string;
  /** digital pin number of A0 */
  analogBase: number;
  analogCount: number;
  /** D0..D(n-1) */
  digitalCount: number;
  pwmPins: number[];
  /** header pin names that are aliases of other pins (SDA → D20 on the Mega, A4 on the Uno) */
  aliases: Record<string, string>;
  i2c: { sda: number; scl: number };
  spi: { sck: number; mosi: number; miso: number; ss: number };
  /** hardware serial ports beyond Serial: pin numbers of RX/TX */
  serial1?: { rx: number; tx: number };
  /** the UART role printed on the silkscreen next to a header pin (D0 → 'RX0', D1 → 'TX0' …) */
  serialLabels: Record<string, string>;
  /** header groups: 'top' groups run right-to-left like the real boards, 'bottom' left-to-right */
  top: HeaderGroup[];
  bottom: HeaderGroup[];
  /** drawing size in bench units */
  width: number;
  height: number;
  label: string;
  chip: string;
}

export const BOARDS: Record<BoardKind, BoardDef> = {
  mega: {
    kind: 'mega',
    name: 'Arduino Mega 2560',
    mcu: 'atmega2560',
    fqbn: 'arduino:avr:mega',
    analogBase: 54,
    analogCount: 16,
    digitalCount: 54,
    pwmPins: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46],
    aliases: { SDA: 'D20', SCL: 'D21' },
    i2c: { sda: 20, scl: 21 },
    spi: { sck: 52, mosi: 51, miso: 50, ss: 53 },
    serial1: { rx: 19, tx: 18 },
    serialLabels: { D0: 'RX0', D1: 'TX0', D14: 'TX3', D15: 'RX3', D16: 'TX2', D17: 'RX2', D18: 'TX1', D19: 'RX1' },
    top: [
      { group: 'digital-high', pins: ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'] },
      { group: 'digital-low', pins: ['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'] },
      { group: 'comm', pins: ['D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20', 'D21'] },
    ],
    bottom: [
      { group: 'power', pins: ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'] },
      { group: 'analog-low', pins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'] },
      { group: 'analog-high', pins: ['A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15'] },
    ],
    width: 350,
    height: 236,
    label: 'MEGA 2560',
    chip: 'ATmega2560',
  },
  uno: {
    kind: 'uno',
    name: 'Arduino Uno',
    mcu: 'atmega328p',
    fqbn: 'arduino:avr:uno',
    analogBase: 14,
    analogCount: 6,
    digitalCount: 14,
    pwmPins: [3, 5, 6, 9, 10, 11],
    aliases: { SDA: 'A4', SCL: 'A5' },
    i2c: { sda: 18, scl: 19 },
    spi: { sck: 13, mosi: 11, miso: 12, ss: 10 },
    serialLabels: { D0: 'RX', D1: 'TX' },
    top: [
      { group: 'digital-high', pins: ['SCL', 'SDA', 'AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'] },
      { group: 'digital-low', pins: ['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'] },
    ],
    bottom: [
      { group: 'power', pins: ['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'] },
      { group: 'analog', pins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] },
    ],
    width: 268,
    height: 200,
    label: 'UNO',
    chip: 'ATmega328P',
  },
  nano: {
    kind: 'nano',
    name: 'Arduino Nano',
    mcu: 'atmega328p',
    fqbn: 'arduino:avr:nano:cpu=atmega328',
    analogBase: 14,
    analogCount: 8,
    digitalCount: 14,
    pwmPins: [3, 5, 6, 9, 10, 11],
    aliases: { SDA: 'A4', SCL: 'A5' },
    i2c: { sda: 18, scl: 19 },
    spi: { sck: 13, mosi: 11, miso: 12, ss: 10 },
    serialLabels: { D0: 'RX', D1: 'TX' },
    top: [{ group: 'digital', pins: ['D1', 'D0', 'RESET', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12'] }],
    bottom: [{ group: 'analog', pins: ['VIN', 'GND', 'RESET', '5V', 'A7', 'A6', 'A5', 'A4', 'A3', 'A2', 'A1', 'A0', 'AREF', '3V3', 'D13'] }],
    width: 236,
    height: 110,
    label: 'NANO',
    chip: 'ATmega328P',
  },
  promini: {
    kind: 'promini',
    name: 'Arduino Pro Mini (5V)',
    mcu: 'atmega328p',
    fqbn: 'arduino:avr:pro:cpu=16MHzatmega328',
    analogBase: 14,
    analogCount: 8,
    digitalCount: 14,
    pwmPins: [3, 5, 6, 9, 10, 11],
    aliases: { SDA: 'A4', SCL: 'A5' },
    i2c: { sda: 18, scl: 19 },
    spi: { sck: 13, mosi: 11, miso: 12, ss: 10 },
    serialLabels: { D0: 'RX', D1: 'TX' },
    top: [{ group: 'digital', pins: ['D1', 'D0', 'RESET', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'] }],
    bottom: [{ group: 'analog', pins: ['VIN', 'GND', 'RESET', '5V', 'A3', 'A2', 'A1', 'A0', 'D13', 'D12', 'D11', 'D10'] }],
    width: 200,
    height: 96,
    label: 'PRO MINI',
    chip: 'ATmega328P',
  },
};

export const DEFAULT_BOARD: BoardKind = 'mega';
export const BOARD_KINDS: readonly BoardKind[] = ['mega', 'uno', 'nano', 'promini'];

export function boardDef(kind: BoardKind | undefined): BoardDef {
  return BOARDS[kind ?? DEFAULT_BOARD];
}

/** 'SDA' → 'D20' / 'A4'; 'GND1' → 'GND'; everything else unchanged */
export function canonicalPinName(name: string, board: BoardKind = DEFAULT_BOARD): string {
  if (/^GND\d?$/.test(name)) return 'GND';
  return boardDef(board).aliases[name] ?? name;
}

/** 'RX0' / 'TX' … when a header pin is a hardware-serial line, else null */
export function serialLabel(name: string, board: BoardKind = DEFAULT_BOARD): string | null {
  return boardDef(board).serialLabels[canonicalPinName(name, board)] ?? null;
}

/** Arduino digital pin number for a pin name, or null for power / unnumbered pins. */
export function arduinoPinNumber(name: string, board: BoardKind = DEFAULT_BOARD): number | null {
  const b = boardDef(board);
  const n = canonicalPinName(name, board);
  const d = /^D(\d+)$/.exec(n);
  if (d) return Number(d[1]) < b.digitalCount ? Number(d[1]) : null;
  const a = /^A(\d+)$/.exec(n);
  if (a) return Number(a[1]) < b.analogCount ? b.analogBase + Number(a[1]) : null;
  return null;
}

/** 'D13' / 'A0' for a pin number */
export function pinNameOf(pin: number, board: BoardKind = DEFAULT_BOARD): string {
  const b = boardDef(board);
  return pin >= b.analogBase ? `A${pin - b.analogBase}` : `D${pin}`;
}

/** 'A0' / '13' as shown to students */
export function pinLabelOf(pin: number, board: BoardKind = DEFAULT_BOARD): string {
  return pinNameOf(pin, board).replace(/^D/, '');
}

export function analogChannelOf(pin: number, board: BoardKind = DEFAULT_BOARD): number | null {
  const b = boardDef(board);
  const ch = pin - b.analogBase;
  return ch >= 0 && ch < b.analogCount ? ch : null;
}

export function isPwmPin(pin: number, board: BoardKind = DEFAULT_BOARD): boolean {
  return boardDef(board).pwmPins.includes(pin);
}
