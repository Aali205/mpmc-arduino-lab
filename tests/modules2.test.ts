import { describe, expect, it } from 'vitest';
import '../src/circuit/catalog';
import { bmp180 } from '../src/sim/modules/bmp180';
import { ds1307 } from '../src/sim/modules/ds1307';
import { hx711 } from '../src/sim/modules/hx711';
import { max7219 } from '../src/sim/modules/max7219';
import { mpu6050 } from '../src/sim/modules/mpu6050';
import { shift165 } from '../src/sim/modules/shift165';
import type { I2cSlave } from '../src/sim/types';
import { fakeContext, netLevel } from './helpers/fakeContext';

const US = 16;

/** master writes the register pointer then reads `n` bytes (Wire.beginTransmission/write/endTransmission/requestFrom) */
function i2cRead(i2c: I2cSlave, reg: number, n: number): number[] {
  i2c.start(true);
  i2c.write(reg);
  i2c.stop();
  i2c.start(false);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i2c.read());
  i2c.stop();
  return out;
}

function i2cWrite(i2c: I2cSlave, reg: number, ...bytes: number[]): void {
  i2c.start(true);
  i2c.write(reg);
  for (const b of bytes) i2c.write(b);
  i2c.stop();
}

const s16 = (hi: number, lo: number): number => {
  const v = (hi << 8) | lo;
  return v & 0x8000 ? v - 0x10000 : v;
};

describe('MPU6050', () => {
  it('answers WHO_AM_I, keeps PWR_MGMT_1 and scales the accelerometer with the configured range', () => {
    const ctx = fakeContext('mpu6050', { controls: { ax: 0.5, ay: -1, az: 1, gx: 100, gy: -250, gz: 0, temp: 25 } });
    const b = mpu6050(ctx);
    const i2c = b.i2c!;
    expect(i2c.address()).toBe(0x68);
    expect(i2cRead(i2c, 0x75, 1)).toEqual([0x68]);
    expect(i2cRead(i2c, 0x6b, 1)).toEqual([0x40]); // asleep after power-up
    i2cWrite(i2c, 0x6b, 0x01); // wake, PLL clock (Adafruit / jrowberg do this)
    expect(i2cRead(i2c, 0x6b, 1)).toEqual([0x01]);
    // default ±2 g, ±250 °/s
    let d = i2cRead(i2c, 0x3b, 14);
    expect(s16(d[0]!, d[1]!)).toBe(Math.round(0.5 * 16384));
    expect(s16(d[2]!, d[3]!)).toBe(-16384);
    expect(s16(d[4]!, d[5]!)).toBe(16384);
    expect(s16(d[6]!, d[7]!) / 340 + 36.53).toBeCloseTo(25, 1);
    expect(s16(d[8]!, d[9]!)).toBe(Math.round(100 * 131));
    expect(s16(d[10]!, d[11]!)).toBe(-32750);
    expect(s16(d[12]!, d[13]!)).toBe(0);
    // ±8 g and ±2000 °/s
    i2cWrite(i2c, 0x1c, 0x10);
    i2cWrite(i2c, 0x1b, 0x18);
    expect(i2cRead(i2c, 0x1b, 2)).toEqual([0x18, 0x10]);
    d = i2cRead(i2c, 0x3b, 14);
    expect(s16(d[0]!, d[1]!)).toBe(Math.round(0.5 * 4096));
    expect(s16(d[8]!, d[9]!)).toBe(Math.round(100 * 16.4));
  });

  it('uses 0x69 when AD0 is high and resets on DEVICE_RESET', () => {
    const ctx = fakeContext('mpu6050');
    const b = mpu6050(ctx);
    ctx.set('AD0', true);
    expect(b.i2c!.address()).toBe(0x69);
    i2cWrite(b.i2c!, 0x6b, 0x01);
    i2cWrite(b.i2c!, 0x19, 0x07);
    i2cWrite(b.i2c!, 0x6b, 0x80);
    expect(i2cRead(b.i2c!, 0x6b, 1)).toEqual([0x40]);
    expect(i2cRead(b.i2c!, 0x19, 1)).toEqual([0x00]);
  });
});

// ---- an independent transcription of Adafruit_BMP085 (datasheet algorithm) for the BMP180 test
interface Cal {
  ac1: number;
  ac2: number;
  ac3: number;
  ac4: number;
  ac5: number;
  ac6: number;
  b1: number;
  b2: number;
  mb: number;
  mc: number;
  md: number;
}
function adafruitTemp(c: Cal, UT: number): number {
  const X1 = ((UT - c.ac6) * c.ac5) >> 15;
  const X2 = Math.trunc((c.mc << 11) / (X1 + c.md));
  const B5 = X1 + X2;
  return ((B5 + 8) >> 4) / 10;
}
function adafruitPressure(c: Cal, UT: number, UP: number, oss: number): number {
  let X1 = ((UT - c.ac6) * c.ac5) >> 15;
  let X2 = Math.trunc((c.mc << 11) / (X1 + c.md));
  const B5 = X1 + X2;
  const B6 = B5 - 4000;
  X1 = (c.b2 * ((B6 * B6) >> 12)) >> 11;
  X2 = (c.ac2 * B6) >> 11;
  let X3 = X1 + X2;
  const B3 = Math.trunc((((c.ac1 * 4 + X3) << oss) + 2) / 4);
  X1 = (c.ac3 * B6) >> 13;
  X2 = (c.b1 * ((B6 * B6) >> 12)) >> 16;
  X3 = (X1 + X2 + 2) >> 2;
  const B4 = (c.ac4 * (X3 + 32768)) >>> 15;
  const B7 = (UP - B3) * (50000 >> oss);
  let p = B7 < 0x80000000 ? Math.trunc((B7 * 2) / B4) : Math.trunc(B7 / B4) * 2;
  X1 = (p >> 8) * (p >> 8);
  X1 = (X1 * 3038) >> 16;
  X2 = (-7357 * p) >> 16;
  return p + ((X1 + X2 + 3791) >> 4);
}

describe('BMP180', () => {
  const readCal = (i2c: I2cSlave): Cal => {
    const r16 = (reg: number): number => {
      const [hi, lo] = i2cRead(i2c, reg, 2);
      return (hi! << 8) | lo!;
    };
    const rs16 = (reg: number): number => {
      const v = r16(reg);
      return v & 0x8000 ? v - 0x10000 : v;
    };
    return { ac1: rs16(0xaa), ac2: rs16(0xac), ac3: rs16(0xae), ac4: r16(0xb0), ac5: r16(0xb2), ac6: r16(0xb4), b1: rs16(0xb6), b2: rs16(0xb8), mb: rs16(0xba), mc: rs16(0xbc), md: rs16(0xbe) };
  };
  const measure = (i2c: I2cSlave, c: Cal, oss: number): { t: number; p: number } => {
    i2cWrite(i2c, 0xf4, 0x2e);
    const [th, tl] = i2cRead(i2c, 0xf6, 2);
    const UT = (th! << 8) | tl!;
    i2cWrite(i2c, 0xf4, 0x34 | (oss << 6));
    const [ph, pl, px] = i2cRead(i2c, 0xf6, 3);
    const UP = ((ph! << 16) | (pl! << 8) | px!) >> (8 - oss);
    return { t: adafruitTemp(c, UT), p: adafruitPressure(c, UT, UP, oss) };
  };

  it('has the chip id and the datasheet calibration', () => {
    const ctx = fakeContext('bmp180', { controls: { temp: 25, pressure: 1013.25 } });
    const i2c = bmp180(ctx).i2c!;
    expect(i2c.address()).toBe(0x77);
    expect(i2cRead(i2c, 0xd0, 1)).toEqual([0x55]);
    expect(readCal(i2c)).toEqual({ ac1: 408, ac2: -72, ac3: -14383, ac4: 32741, ac5: 32757, ac6: 23153, b1: 6190, b2: 4, mb: -32768, mc: -8711, md: 2868 });
  });

  it('gives raw values that the datasheet algorithm turns back into the controls', () => {
    for (const [temp, pressure] of [
      [25, 1013.25],
      [-10, 950],
      [40, 1100],
      [15, 700],
      [-40, 300],
      [85, 1100],
    ] as const) {
      const ctx = fakeContext('bmp180', { controls: { temp, pressure } });
      const i2c = bmp180(ctx).i2c!;
      const c = readCal(i2c);
      for (const oss of [0, 1, 2, 3]) {
        const { t, p } = measure(i2c, c, oss);
        expect(Math.abs(t - temp), `temp ${temp} oss ${oss}`).toBeLessThanOrEqual(0.2);
        expect(Math.abs(p / 100 - pressure), `pressure ${pressure} oss ${oss}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('DS1307', () => {
  const readTime = (i2c: I2cSlave): { h: number; m: number; s: number; dow: number; date: number; month: number; year: number; ch: boolean } => {
    const r = i2cRead(i2c, 0x00, 7);
    const un = (b: number): number => (b >> 4) * 10 + (b & 0x0f);
    return { ch: (r[0]! & 0x80) !== 0, s: un(r[0]! & 0x7f), m: un(r[1]!), h: un(r[2]! & 0x3f), dow: r[3]!, date: un(r[4]!), month: un(r[5]!), year: un(r[6]!) };
  };

  it('reads the PC time plus the offset in BCD', () => {
    const ctx = fakeContext('ds1307', { controls: { offset: 3600 } });
    const b = ds1307(ctx);
    const before = new Date(Date.now() + 3600_000);
    const t = readTime(b.i2c!);
    const after = new Date(Date.now() + 3600_000);
    expect(t.ch).toBe(false);
    const got = new Date(2000 + t.year, t.month - 1, t.date, t.h, t.m, t.s).getTime();
    expect(got).toBeGreaterThanOrEqual(Math.floor(before.getTime() / 1000) * 1000);
    expect(got).toBeLessThanOrEqual(after.getTime());
    expect(t.dow).toBe(new Date(got).getDay() + 1);
    b.tick!();
    const time = ctx.reports.at(-1)!['time'] as string;
    expect(time).toMatch(/^\d\d:\d\d:\d\d$/);
    expect(time.slice(0, 5)).toBe(`${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`);
  });

  it('keeps time set by the sketch (RTC.adjust) and the RAM', () => {
    const ctx = fakeContext('ds1307');
    const b = ds1307(ctx);
    const i2c = b.i2c!;
    // 2024-02-29 (Thursday) 12:34:56
    i2cWrite(i2c, 0x00, 0x56, 0x34, 0x12, 5, 0x29, 0x02, 0x24);
    const t = readTime(i2c);
    expect([t.h, t.m, t.date, t.month, t.year]).toEqual([12, 34, 29, 2, 24]);
    expect(t.s).toBeGreaterThanOrEqual(56);
    expect(t.dow).toBe(5);
    i2cWrite(i2c, 0x08, 0xde, 0xad);
    expect(i2cRead(i2c, 0x08, 2)).toEqual([0xde, 0xad]);
    // halt bit stops the clock
    i2cWrite(i2c, 0x00, 0x80 | 0x10);
    expect(readTime(i2c).s).toBe(10);
    expect(readTime(i2c).ch).toBe(true);
  });
});

describe('HX711', () => {
  /** shift 24 bits out like the HX711 library and decode the two's complement value */
  const readRaw = (ctx: ReturnType<typeof fakeContext>): number => {
    let v = 0;
    for (let i = 0; i < 24; i++) {
      ctx.set('SCK', true);
      ctx.advance(US);
      v = (v << 1) | (netLevel(ctx, 'DT') ? 1 : 0);
      ctx.set('SCK', false);
      ctx.advance(US);
    }
    ctx.set('SCK', true); // gain 128
    ctx.advance(US);
    ctx.set('SCK', false);
    return v & 0x800000 ? v - 0x1000000 : v;
  };

  it('clocks out weight × 420 as a 24-bit value and goes busy for ~100 ms', () => {
    const ctx = fakeContext('hx711', { controls: { weight: 1234 } });
    const b = hx711(ctx);
    ctx.attach(b.onLevel);
    b.tick!();
    expect(netLevel(ctx, 'DT')).toBe(false); // ready
    expect(readRaw(ctx)).toBe(1234 * 420);
    expect(netLevel(ctx, 'DT')).toBe(true); // busy
    ctx.advance(50_000 * US);
    expect(netLevel(ctx, 'DT')).toBe(true);
    ctx.advance(60_000 * US);
    expect(netLevel(ctx, 'DT')).toBe(false); // next conversion ready
    ctx.controls['weight'] = 0;
    expect(readRaw(ctx)).toBe(0);
  });
});

describe('74HC165', () => {
  it('latches D0..D7 while PL is low and shifts D7 out first on CP', () => {
    const ctx = fakeContext('74hc165');
    const b = shift165(ctx);
    ctx.attach(b.onLevel);
    const byte = 0b10110010;
    for (let i = 0; i < 8; i++) ctx.set(`D${i}`, ((byte >> i) & 1) === 1);
    ctx.set('CE', false);
    ctx.set('PL', true);
    ctx.set('CP', false);
    ctx.set('PL', false); // load
    ctx.set('PL', true);
    const bits: number[] = [];
    for (let i = 0; i < 8; i++) {
      bits.push(netLevel(ctx, 'Q7') ? 1 : 0);
      expect(netLevel(ctx, "Q7'")).toBe(!netLevel(ctx, 'Q7'));
      ctx.set('CP', true);
      ctx.set('CP', false);
    }
    expect(bits.reduce((a, bit) => (a << 1) | bit, 0)).toBe(byte); // MSB (D7) first
    expect(ctx.reports.at(-1)!['q']).toBe(byte);
    // CE high inhibits the clock
    ctx.set('PL', false);
    ctx.set('PL', true);
    ctx.set('CE', true);
    ctx.set('CP', true);
    ctx.set('CP', false);
    expect(netLevel(ctx, 'Q7')).toBe(true); // still D7
  });
});

describe('MAX7219', () => {
  const send16 = (ctx: ReturnType<typeof fakeContext>, addr: number, data: number): void => {
    const word = (addr << 8) | data;
    ctx.set('CS', false);
    for (let i = 15; i >= 0; i--) {
      ctx.set('DIN', ((word >> i) & 1) === 1);
      ctx.set('CLK', true);
      ctx.set('CLK', false);
    }
    ctx.set('CS', true);
  };

  it('latches row data on CS and reports rows / shutdown', () => {
    const ctx = fakeContext('max7219');
    const b = max7219(ctx);
    ctx.attach(b.onLevel);
    ctx.set('CS', true);
    ctx.set('CLK', false);
    b.tick!();
    expect(ctx.reports.at(-1)!['on']).toBe(false);
    send16(ctx, 0x0b, 0x07); // scan limit 8 rows
    send16(ctx, 0x0c, 0x01); // leave shutdown
    send16(ctx, 0x01, 0b10100000); // row 0
    send16(ctx, 0x08, 0x01); // row 7
    b.tick!();
    const r = ctx.reports.at(-1)!;
    expect(r['on']).toBe(true);
    const rows = r['rows'] as number[];
    expect(rows).toHaveLength(8);
    expect(rows[0]).toBe(0b10100000);
    expect(rows[7]).toBe(0x01);
    expect(rows[3]).toBe(0);
  });
});
