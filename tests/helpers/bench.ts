/**
 * Test bench: compiles a sketch (with an on-disk hex cache keyed by source
 * hash, so re-runs are instant) and wires "ideal" inputs straight into the
 * emulated board — no breadboard model yet (that is Milestone 3).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { compileSketch } from '../../src/compiler/arduinoCli';
import { FQBN } from '../../src/compiler/paths';
import { Mega2560Board } from '../../src/emulator/board';
import { PinMonitor } from '../../src/emulator/pinMonitor';

export const ROOT = resolve(__dirname, '../..');
const VENDOR = resolve(ROOT, 'vendor');
const CACHE_DIR = resolve(ROOT, '.tmp/hex-cache');
export const CLOCK = 16_000_000;

export async function compileFile(relPath: string): Promise<string> {
  return compileSource(readFileSync(resolve(ROOT, relPath), 'utf8'), relPath);
}

/** compile sketch text (cached on disk by content hash) */
export async function compileSource(source: string, relPath = 'inline sketch'): Promise<string> {
  const key = createHash('sha256').update(FQBN).update('\0').update(source).digest('hex').slice(0, 24);
  const cached = resolve(CACHE_DIR, `${key}.hex`);
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  const r = await compileSketch(source, { vendorDir: VENDOR });
  expect(r.output, `compile ${relPath}`).not.toMatch(/\berror\b/i);
  expect(r.ok, `compile ${relPath}`).toBe(true);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cached, r.hex!);
  return r.hex!;
}

export class Bench {
  readonly board = new Mega2560Board();
  readonly mon: PinMonitor;
  serial = '';

  constructor(hex: string, watchPins: number[]) {
    this.board.loadHex(hex);
    this.mon = new PinMonitor(this.board, watchPins);
    this.board.usart0.onByteTransmit = (b) => {
      this.serial += String.fromCharCode(b);
    };
  }

  /** advance the simulation by `ms` milliseconds */
  runMs(ms: number): void {
    this.board.run(Math.round((ms / 1000) * CLOCK));
  }

  get nowUs(): number {
    return this.board.timeMicros;
  }

  /** ideal push button with pull-down: pressed = HIGH */
  press(pin: number, pressed = true): void {
    this.board.setPinInput(pin, pressed);
  }

  release(pin: number): void {
    this.press(pin, false);
  }

  /** ideal potentiometer / divider: set the voltage on A<channel> */
  setVolts(channel: number, volts: number): void {
    this.board.setAnalogVoltage(channel, volts);
  }

  serialLines(): string[] {
    return this.serial.split(/\r?\n/).filter((l) => l.length > 0);
  }

  /** duty of `pin` over the last `ms` milliseconds */
  recentDuty(pin: number, ms: number): number {
    return this.mon.duty(pin, this.nowUs - ms * 1000, this.nowUs);
  }

  recentFrequency(pin: number, ms: number): number {
    return this.mon.frequencyHz(pin, this.nowUs - ms * 1000, this.nowUs);
  }
}
