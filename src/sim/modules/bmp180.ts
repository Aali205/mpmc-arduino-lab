/**
 * BMP180 barometric pressure / temperature sensor over I2C (0x77).
 * Chip-ID register 0xD0 reads 0x55, the calibration EEPROM 0xAA..0xBF holds
 * the datasheet example coefficients, and a conversion command written to
 * 0xF4 (0x2E temperature, 0x34 | oss<<6 pressure) leaves its raw result in
 * 0xF6/0xF7(/0xF8) immediately. The raw UT / UP values are chosen so that
 * the datasheet compensation algorithm (as in the Adafruit BMP085 library)
 * returns the `temp` (°C) and `pressure` (hPa) controls.
 */
import type { I2cSlave, ModuleBehaviour, ModuleContext } from '../types';

export interface Bmp180Calibration {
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

/** the example coefficients from the BMP180 datasheet */
export const BMP180_CAL: Bmp180Calibration = { ac1: 408, ac2: -72, ac3: -14383, ac4: 32741, ac5: 32757, ac6: 23153, b1: 6190, b2: 4, mb: -32768, mc: -8711, md: 2868 };

const CHIP_ID = 0xd0;
const CTRL = 0xf4;
const OUT_MSB = 0xf6;
const CAL_START = 0xaa;

function b5Of(cal: Bmp180Calibration, ut: number): number {
  const x1 = ((ut - cal.ac6) * cal.ac5) >> 15;
  const x2 = Math.trunc((cal.mc << 11) / (x1 + cal.md));
  return x1 + x2;
}

/** datasheet temperature, in tenths of °C, for a raw UT */
export function bmp180Temp10(cal: Bmp180Calibration, ut: number): number {
  return (b5Of(cal, ut) + 8) >> 4;
}

/** datasheet pressure in Pa for raw UT / UP and oversampling `oss` (Adafruit_BMP085::readPressure) */
export function bmp180PressurePa(cal: Bmp180Calibration, ut: number, up: number, oss: number): number {
  const b5 = b5Of(cal, ut);
  const b6 = b5 - 4000;
  let x1 = (cal.b2 * ((b6 * b6) >> 12)) >> 11;
  let x2 = (cal.ac2 * b6) >> 11;
  let x3 = x1 + x2;
  const b3 = Math.trunc((((cal.ac1 * 4 + x3) << oss) + 2) / 4);
  x1 = (cal.ac3 * b6) >> 13;
  x2 = (cal.b1 * ((b6 * b6) >> 12)) >> 16;
  x3 = (x1 + x2 + 2) >> 2;
  const b4 = (cal.ac4 * (x3 + 32768)) >>> 15;
  const b7 = (up - b3) * (50000 >> oss);
  let p = b7 < 0x80000000 ? Math.trunc((b7 * 2) / b4) : Math.trunc(b7 / b4) * 2;
  x1 = (p >> 8) * (p >> 8);
  x1 = (x1 * 3038) >> 16;
  x2 = (-7357 * p) >> 16;
  p = p + ((x1 + x2 + 3791) >> 4);
  return p;
}

/** smallest x in [lo, hi] with f(x) >= target (f monotone increasing), or hi */
function searchUp(lo: number, hi: number, target: number, f: (x: number) => number): number {
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (f(mid) >= target) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** the raw UT whose compensated temperature is closest to `tempC` */
export function bmp180RawTemp(cal: Bmp180Calibration, tempC: number): number {
  const target = Math.round(tempC * 10);
  // the formula has a pole below UT ≈ 20284 (x1 + md = 0); above it the temperature is monotone increasing
  const lo = 20300;
  const ut = searchUp(lo, 0xffff, target, (x) => bmp180Temp10(cal, x));
  if (ut > lo && Math.abs(bmp180Temp10(cal, ut - 1) - target) < Math.abs(bmp180Temp10(cal, ut) - target)) return ut - 1;
  return ut;
}

/** the raw UP whose compensated pressure is closest to `hPa`, for the given UT and oversampling */
export function bmp180RawPressure(cal: Bmp180Calibration, ut: number, hPa: number, oss: number): number {
  const target = Math.round(hPa * 100);
  const max = (1 << (16 + oss)) - 1;
  const b5 = b5Of(cal, ut);
  const b6 = b5 - 4000;
  const x3 = ((cal.b2 * ((b6 * b6) >> 12)) >> 11) + ((cal.ac2 * b6) >> 11);
  const b3 = Math.max(0, Math.trunc((((cal.ac1 * 4 + x3) << oss) + 2) / 4));
  const up = searchUp(b3, max, target, (x) => bmp180PressurePa(cal, ut, x, oss));
  if (up > b3 && Math.abs(bmp180PressurePa(cal, ut, up - 1, oss) - target) < Math.abs(bmp180PressurePa(cal, ut, up, oss) - target)) return up - 1;
  return up;
}

export function bmp180(ctx: ModuleContext): ModuleBehaviour {
  const regs = new Uint8Array(256);
  regs[CHIP_ID] = 0x55;
  const cal = BMP180_CAL;
  const words = [cal.ac1, cal.ac2, cal.ac3, cal.ac4, cal.ac5, cal.ac6, cal.b1, cal.b2, cal.mb, cal.mc, cal.md];
  words.forEach((w, i) => {
    regs[CAL_START + 2 * i] = (w >> 8) & 0xff;
    regs[CAL_START + 2 * i + 1] = w & 0xff;
  });
  let ptr = 0;
  let first = true;

  const convert = (cmd: number): void => {
    const ut = bmp180RawTemp(cal, ctx.control('temp'));
    if ((cmd & 0x3f) === 0x2e) {
      regs[OUT_MSB] = (ut >> 8) & 0xff;
      regs[OUT_MSB + 1] = ut & 0xff;
      regs[OUT_MSB + 2] = 0;
    } else if ((cmd & 0x3f) === 0x34) {
      const oss = (cmd >> 6) & 0x03;
      const up = bmp180RawPressure(cal, ut, ctx.control('pressure'), oss);
      const raw24 = up << (8 - oss);
      regs[OUT_MSB] = (raw24 >> 16) & 0xff;
      regs[OUT_MSB + 1] = (raw24 >> 8) & 0xff;
      regs[OUT_MSB + 2] = raw24 & 0xff;
    }
    regs[CTRL] = cmd & 0xdf; // SCO (bit 5) clears when the conversion is complete
  };

  const i2c: I2cSlave = {
    sdaLeg: 'SDA',
    sclLeg: 'SCL',
    address: () => 0x77,
    start(write) {
      if (write) first = true;
      return true;
    },
    write(byte) {
      if (first) {
        ptr = byte & 0xff;
        first = false;
        return true;
      }
      if (ptr === CTRL) convert(byte);
      else if (ptr === 0xe0) {
        if (byte === 0xb6) regs[CTRL] = 0; // soft reset
      } else if (ptr < CAL_START || ptr > 0xbf) regs[ptr] = byte & 0xff; // calibration and chip id are read-only
      ptr = (ptr + 1) & 0xff;
      return true;
    },
    read() {
      const v = regs[ptr]!;
      ptr = (ptr + 1) & 0xff;
      return v;
    },
    stop() {
      first = true;
    },
  };
  return { i2c };
}
