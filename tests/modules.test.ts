import { describe, expect, it } from 'vitest';
import '../src/circuit/catalog';
import { dht22 } from '../src/sim/modules/dht22';
import { hcsr04 } from '../src/sim/modules/hcsr04';
import { servo } from '../src/sim/modules/servo';
import { shift595 } from '../src/sim/modules/shift595';
import { ssd1306 } from '../src/sim/modules/ssd1306';
import { lcdHd44780 } from '../src/sim/modules/lcd';
import { fakeContext } from './helpers/fakeContext';

const US = 16;

describe('HC-SR04', () => {
  it('answers a trigger pulse with an echo of 58 µs per cm', () => {
    const ctx = fakeContext('hc-sr04', { controls: { dist: 100 } });
    const b = hcsr04(ctx);
    ctx.attach(b.onLevel);
    ctx.set('TRIG', true);
    ctx.advance(10 * US);
    ctx.set('TRIG', false);
    ctx.advance(10_000 * US);
    const rise = ctx.trace.find(([, leg, d]) => leg === 'ECHO' && d === 'high')!;
    const fall = ctx.trace.find(([c, leg, d]) => leg === 'ECHO' && d === 'low' && c > rise[0])!;
    expect(rise).toBeDefined();
    expect(fall).toBeDefined();
    const echoUs = (fall[0] - rise[0]) / US;
    expect(echoUs).toBeGreaterThan(5700);
    expect(echoUs).toBeLessThan(5950);
  });

  it('ignores a trigger shorter than 8 µs', () => {
    const ctx = fakeContext('hc-sr04', { controls: { dist: 50 } });
    const b = hcsr04(ctx);
    ctx.attach(b.onLevel);
    ctx.set('TRIG', true);
    ctx.advance(3 * US);
    ctx.set('TRIG', false);
    ctx.advance(5000 * US);
    expect(ctx.trace.filter(([, leg, d]) => leg === 'ECHO' && d === 'high')).toHaveLength(0);
  });
});

describe('DHT22', () => {
  it('sends humidity, temperature and checksum with the right bit timings', () => {
    const ctx = fakeContext('dht22', { controls: { temp: -3.5, hum: 55.2 } });
    const b = dht22(ctx);
    ctx.attach(b.onLevel);
    // host start: 1 ms low, then release
    ctx.set('SDA', false);
    ctx.advance(1000 * US);
    ctx.set('SDA', true);
    ctx.advance(10_000 * US);
    const edges = ctx.trace.filter(([, leg]) => leg === 'SDA');
    // response 80 µs low + 80 µs high, then 40 bits (low 50 µs + high 26/70 µs), then a final low
    expect(edges.length).toBeGreaterThanOrEqual(2 + 80 + 2);
    const bits: number[] = [];
    for (let i = 2; i + 1 < edges.length - 2; i += 2) {
      const low = edges[i]!;
      const release = edges[i + 1]!;
      const next = edges[i + 2]!;
      expect((release[0] - low[0]) / US).toBeCloseTo(50, 0);
      bits.push((next[0] - release[0]) / US > 48 ? 1 : 0);
    }
    const bytes = [0, 1, 2, 3, 4].map((k) => bits.slice(k * 8, k * 8 + 8).reduce((a, bit) => (a << 1) | bit, 0));
    expect(bytes[0]! * 256 + bytes[1]!).toBe(552);
    expect(bytes[2]! & 0x80).toBe(0x80);
    expect(((bytes[2]! & 0x7f) << 8) + bytes[3]!).toBe(35);
    expect(bytes[4]).toBe((bytes[0]! + bytes[1]! + bytes[2]! + bytes[3]!) & 0xff);
  });
});

describe('servo', () => {
  it('turns a 2400 µs pulse into 180° and moves at a finite speed', () => {
    const ctx = fakeContext('servo');
    const b = servo(ctx);
    ctx.attach(b.onLevel);
    for (let i = 0; i < 40; i++) {
      ctx.set('PWM', true);
      ctx.advance(2400 * US);
      ctx.set('PWM', false);
      ctx.advance(17_600 * US);
      b.tick!();
    }
    const last = ctx.reports.at(-1)!;
    expect(last['target']).toBe(180);
    expect(last['angle'] as number).toBeGreaterThan(150);
  });
});

describe('74HC595', () => {
  it('shifts MSB-first bytes out to QA..QH on the latch edge', () => {
    const ctx = fakeContext('74hc595');
    const b = shift595(ctx);
    ctx.attach(b.onLevel);
    ctx.set('OE', false);
    ctx.set('MR', true);
    const byte = 0b10110010;
    for (let i = 7; i >= 0; i--) {
      ctx.set('DS', ((byte >> i) & 1) === 1);
      ctx.set('SHCP', true);
      ctx.set('SHCP', false);
    }
    ctx.set('STCP', true);
    ctx.set('STCP', false);
    const q = ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'].map((l) => (ctx.drives.get(l) === 'high' ? 1 : 0));
    expect(q).toEqual([0, 1, 0, 0, 1, 1, 0, 1]); // QA = bit 0 of the shifted value (last bit in, MSB first ⇒ 0b10110010)
  });
});

describe('SSD1306', () => {
  it('stores data bytes in page addressing mode and reports a frame', () => {
    const ctx = fakeContext('ssd1306');
    const b = ssd1306(128, 64)(ctx);
    const i2c = b.i2c!;
    expect(i2c.address()).toBe(0x3c);
    i2c.start(true);
    i2c.write(0x00); // commands
    i2c.write(0x20);
    i2c.write(0x02); // page mode
    i2c.write(0xb1); // page 1
    i2c.write(0x00);
    i2c.write(0x10); // column 0
    i2c.write(0xaf); // on
    i2c.stop();
    i2c.start(true);
    i2c.write(0x40); // data
    i2c.write(0xff);
    i2c.write(0x81);
    i2c.stop();
    b.tick!();
    const r = ctx.reports.at(-1)!;
    const fb = r['fb'] as number[];
    expect(fb[128 * 1 + 0]).toBe(0xff);
    expect(fb[128 * 1 + 1]).toBe(0x81);
    expect(r['on']).toBe(true);
  });
});

describe('HD44780 LCD', () => {
  it('shows text written in 4-bit mode', () => {
    const ctx = fakeContext('lcd1602');
    const b = lcdHd44780(16, 2)(ctx);
    ctx.attach(b.onLevel);
    const nibble = (rs: boolean, n: number): void => {
      ctx.set('RS', rs);
      ctx.set('D4', !!(n & 1));
      ctx.set('D5', !!(n & 2));
      ctx.set('D6', !!(n & 4));
      ctx.set('D7', !!(n & 8));
      ctx.set('E', true);
      ctx.set('E', false);
    };
    const byte = (rs: boolean, v: number): void => {
      nibble(rs, v >> 4);
      nibble(rs, v & 0x0f);
    };
    // init like LiquidCrystal: 0x3, 0x3, 0x3, 0x2 (single nibbles), then function set 0x28
    nibble(false, 0x3);
    nibble(false, 0x3);
    nibble(false, 0x3);
    nibble(false, 0x2);
    byte(false, 0x28);
    byte(false, 0x0c);
    byte(false, 0x01);
    for (const ch of 'Hi!') byte(true, ch.charCodeAt(0));
    byte(false, 0xc0); // row 2
    for (const ch of 'MPMC') byte(true, ch.charCodeAt(0));
    b.tick!();
    const lines = ctx.reports.at(-1)!['lines'] as string[];
    expect(lines[0]!.trimEnd()).toBe('Hi!');
    expect(lines[1]!.trimEnd()).toBe('MPMC');
  });
});
