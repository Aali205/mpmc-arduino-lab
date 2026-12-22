/**
 * Arduino Uno / Nano: ATmega328P. avr8js ships the peripheral configs for
 * this chip, so only the Arduino pin map lives here (variants/standard and
 * variants/eightanaloginputs of the bundled core).
 */
export const ATMEGA328P = {
  flashBytes: 32 * 1024,
  sramBytes: 2 * 1024,
  clockHz: 16_000_000,
} as const;

export type Port328 = 'B' | 'C' | 'D';

export interface Pin328 {
  pin: number;
  port: Port328;
  bit: number;
  analogChannel: number | null;
}

/** D0..D13, A0..A5 (14..19); the Nano adds A6/A7 (20, 21: ADC-only, no digital I/O) */
export const UNO_PINS: readonly Pin328[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ pin: i, port: 'D' as Port328, bit: i, analogChannel: null })),
  ...Array.from({ length: 6 }, (_, i) => ({ pin: 8 + i, port: 'B' as Port328, bit: i, analogChannel: null })),
  ...Array.from({ length: 6 }, (_, i) => ({ pin: 14 + i, port: 'C' as Port328, bit: i, analogChannel: i })),
];

export const NANO_PINS: readonly Pin328[] = [
  ...UNO_PINS,
  { pin: 20, port: 'C', bit: 6, analogChannel: 6 },
  { pin: 21, port: 'C', bit: 7, analogChannel: 7 },
];
