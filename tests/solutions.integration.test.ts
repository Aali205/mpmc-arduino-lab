/**
 * Milestone 2 acceptance: every course solution compiles with the real
 * toolchain and behaves correctly on the emulated Mega 2560 with ideal
 * wiring injected directly (buttons → pin inputs, pot/LDR → ADC voltage).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe as vitestDescribe, expect, it } from 'vitest';
import { EXPERIMENTS, experimentById } from '../src/experiments/catalog';
import { Bench, compileFile } from './helpers/bench';

// The plain-text solutions are not in the public repository (only the encrypted
// vault is), so on a checkout without sketches/solutions/ this whole file is skipped.
const HAVE_SOLUTIONS = existsSync(resolve(__dirname, '..', 'sketches', 'solutions'));
const describe = HAVE_SOLUTIONS ? vitestDescribe : vitestDescribe.skip;

const hexes = new Map<number, string>();

beforeAll(async () => {
  if (!HAVE_SOLUTIONS) return;
  for (const e of EXPERIMENTS) {
    hexes.set(e.id, await compileFile(`sketches/solutions/${e.solutionFile}`));
  }
});

const hex = (id: number): string => hexes.get(id)!;
const pinsOf = (id: number): number[] => experimentById(id).pins.map((p) => p.pin);

describe('all 10 solutions compile for arduino:avr:mega', () => {
  it('produced a hex for each experiment', () => {
    for (const e of EXPERIMENTS) expect(hex(e.id).length, e.slug).toBeGreaterThan(100);
  });
});

describe('1 Blink', () => {
  it('LED on 13 toggles every 1000 ms', () => {
    const b = new Bench(hex(1), pinsOf(1));
    b.runMs(3500);
    const intervals = b.mon.intervalsUs(13);
    expect(intervals.length).toBeGreaterThanOrEqual(3);
    for (const dt of intervals) expect(dt / 1000).toBeCloseTo(1000, 0);
  });
});

describe('2 Button controls LED', () => {
  it('LED follows the button (pull-down gives clean LOW when released)', () => {
    const b = new Bench(hex(2), pinsOf(2));
    b.runMs(100);
    expect(b.mon.level(8)).toBe('input'); // pin 8 configured as input
    expect(b.mon.level(13)).toBe('low');
    b.press(8);
    b.runMs(50);
    expect(b.mon.level(13)).toBe('high');
    b.release(8);
    b.runMs(50);
    expect(b.mon.level(13)).toBe('low');
    b.press(8);
    b.runMs(50);
    expect(b.mon.level(13)).toBe('high');
  });
});

describe('3 Fade (PWM on pin 13 = OC0A, Timer0)', () => {
  it('duty cycle ramps up then down; PWM runs at ~976 Hz', () => {
    const b = new Bench(hex(3), pinsOf(3));
    b.runMs(3100); // 0 → 255 takes 51 × 30 ms = 1.53 s, then back down
    const d = (t0: number) => b.mon.duty(13, t0 * 1000, (t0 + 60) * 1000);
    const early = d(150); // brightness ≈ 25
    const mid = d(750); // brightness ≈ 125
    const peak = d(1500); // brightness ≈ 250
    const down = d(2300); // brightness ≈ 125 again
    const bottom = d(3000); // brightness ≈ 10
    expect(early).toBeLessThan(0.2);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    expect(peak).toBeGreaterThan(0.9);
    expect(down).toBeGreaterThan(0.4);
    expect(down).toBeLessThan(0.6);
    expect(bottom).toBeLessThan(0.1);
    // Arduino fast PWM on Timer0: 16 MHz / 64 / 256 = 976.56 Hz
    expect(b.mon.frequencyHz(13, 700_000, 800_000)).toBeCloseTo(976.56, -1);
  });
});

describe('4 Fade while button pressed', () => {
  it('LED stays off until pressed, fades while held, off again on release', () => {
    const b = new Bench(hex(4), pinsOf(4));
    b.runMs(500);
    expect(b.mon.edgeCount(13, 0, b.nowUs)).toBe(0);
    expect(b.mon.level(13)).toBe('low');
    b.press(8);
    b.runMs(800); // brightness ≈ 130
    expect(b.recentDuty(13, 60)).toBeGreaterThan(0.35);
    expect(b.recentDuty(13, 60)).toBeLessThan(0.65);
    b.release(8);
    b.runMs(100);
    expect(b.recentDuty(13, 50)).toBe(0);
    expect(b.mon.level(13)).toBe('low');
  });
});

describe('5 Potentiometer → brightness', () => {
  it('ADC value maps to PWM duty and is printed on Serial', () => {
    const b = new Bench(hex(5), pinsOf(5));
    b.setVolts(0, 2.5);
    b.runMs(600);
    expect(b.recentDuty(13, 100)).toBeGreaterThan(0.45);
    expect(b.recentDuty(13, 100)).toBeLessThan(0.55);
    const line = b.serialLines().at(-1)!;
    const m = line.match(/Pot: (\d+)\s+Brightness: (\d+)/);
    expect(m, line).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(508);
    expect(Number(m![1])).toBeLessThanOrEqual(514);
    expect(Number(m![2])).toBe(Math.floor(Number(m![1]) / 4));

    b.setVolts(0, 5);
    b.runMs(400);
    expect(b.recentDuty(13, 100)).toBeGreaterThan(0.99); // analogWrite(255) = solid HIGH
    expect(b.serialLines().at(-1)).toMatch(/Pot: 1023\s+Brightness: 255/);

    b.setVolts(0, 0);
    b.runMs(400);
    expect(b.recentDuty(13, 100)).toBe(0);
    expect(b.serialLines().at(-1)).toMatch(/Pot: 0\s+Brightness: 0/);
  });
});

describe('6 Potentiometer → blink speed', () => {
  it('blink interval follows the pot: 50 ms at 0 V, 1000 ms at 5 V', () => {
    const b = new Bench(hex(6), pinsOf(6));
    b.setVolts(0, 0);
    b.runMs(600);
    const fast = b.mon.intervalsUs(13, 100_000, 600_000);
    expect(fast.length).toBeGreaterThanOrEqual(8);
    for (const dt of fast) expect(dt / 1000).toBeCloseTo(50, 0);

    b.setVolts(0, 5);
    const t1 = b.nowUs;
    b.runMs(3200);
    const slow = b.mon.intervalsUs(13, t1 + 150_000, b.nowUs);
    expect(slow.length).toBeGreaterThanOrEqual(2);
    for (const dt of slow) expect(dt / 1000).toBeCloseTo(1000, 0);
  });
});

describe('7 Buzzer with button', () => {
  it('pin 9 oscillates at 1000 Hz only while the button is held', () => {
    const b = new Bench(hex(7), pinsOf(7));
    b.runMs(300);
    expect(b.mon.edgeCount(9, 0, b.nowUs)).toBe(0);
    b.press(8);
    b.runMs(600);
    expect(b.recentFrequency(9, 500)).toBeCloseTo(1000, -1); // ±5 Hz
    b.release(8);
    b.runMs(50);
    const t = b.nowUs;
    b.runMs(300);
    expect(b.mon.edgeCount(9, t, b.nowUs)).toBe(0);
    expect(b.mon.level(9)).toBe('low');
  });
});

describe('8 Toggle LED with button (debounce)', () => {
  const click = (b: Bench, holdMs: number) => {
    b.press(8);
    b.runMs(holdMs);
    b.release(8);
    b.runMs(holdMs);
  };

  it('each clean press toggles the LED once', () => {
    const b = new Bench(hex(8), pinsOf(8));
    b.runMs(100);
    expect(b.mon.level(13)).toBe('low');
    click(b, 120);
    expect(b.mon.level(13)).toBe('high');
    click(b, 120);
    expect(b.mon.level(13)).toBe('low');
    click(b, 120);
    expect(b.mon.level(13)).toBe('high');
  });

  it('contact bounce (bursts shorter than 50 ms) does not cause extra toggles', () => {
    const b = new Bench(hex(8), pinsOf(8));
    b.runMs(100);
    // bouncy press: 4 quick glitches then a steady hold
    for (let i = 0; i < 4; i++) {
      b.press(8);
      b.runMs(2);
      b.release(8);
      b.runMs(3);
    }
    b.press(8);
    b.runMs(150);
    // bouncy release
    for (let i = 0; i < 4; i++) {
      b.release(8);
      b.runMs(2);
      b.press(8);
      b.runMs(3);
    }
    b.release(8);
    b.runMs(150);
    expect(b.mon.edgeCount(13, 0, b.nowUs)).toBe(1);
    expect(b.mon.level(13)).toBe('high');
  });
});

describe('9 Traffic light', () => {
  it('green 3 s → yellow 1 s → red 3 s, one lamp at a time', () => {
    const b = new Bench(hex(9), pinsOf(9));
    b.runMs(7500);
    const [red, yellow, green] = [12, 11, 10];
    // sample every 10 ms: exactly one lamp lit
    const seq: number[] = [];
    for (let t = 20_000; t < b.nowUs; t += 10_000) {
      const lit = [red, yellow, green].filter((p) => b.mon.levelAt(p, t));
      expect(lit, `t=${t / 1000} ms`).toHaveLength(1);
      if (seq.at(-1) !== lit[0]) seq.push(lit[0]!);
    }
    expect(seq.slice(0, 4)).toEqual([green, yellow, red, green]);
    const greenOn = b.mon.edgesOf(green);
    expect(greenOn[1]!.tUs - greenOn[0]!.tUs).toBeCloseTo(3_000_000, -4);
    const yellowOn = b.mon.edgesOf(yellow);
    expect(yellowOn[1]!.tUs - yellowOn[0]!.tUs).toBeCloseTo(1_000_000, -4);
    const redOn = b.mon.edgesOf(red);
    expect(redOn[1]!.tUs - redOn[0]!.tUs).toBeCloseTo(3_000_000, -4);
  });
});

describe('10 LDR night light', () => {
  it('LED turns on in the dark (low divider voltage) and off in bright light', () => {
    const b = new Bench(hex(10), pinsOf(10));
    b.setVolts(0, 4.0); // bright: LDR low resistance pulls A0 up (≈ 818)
    b.runMs(500);
    expect(b.mon.level(13)).toBe('low');
    expect(b.serialLines().at(-1)).toMatch(/Light: 8[12]\d/);
    b.setVolts(0, 1.0); // dark (≈ 204)
    b.runMs(500);
    expect(b.mon.level(13)).toBe('high');
    expect(b.serialLines().at(-1)).toMatch(/Light: 20[3-6]/);
    b.setVolts(0, 4.0);
    b.runMs(500);
    expect(b.mon.level(13)).toBe('low');
  });
});
