/**
 * HD44780 character LCD (16×2 / 20×4): parallel 4-bit or 8-bit mode driven
 * by the LiquidCrystal library (RS, E, D4–D7), and the I2C variant behind a
 * PCF8574 backpack (LiquidCrystal_I2C: P0=RS P1=RW P2=E P3=backlight P4–P7=D4–D7).
 */
import type { I2cSlave, ModuleBehaviour, ModuleContext, ModuleFactory } from '../types';

class Hd44780 {
  readonly ddram = new Uint8Array(0x80).fill(0x20);
  cursor = 0;
  display = true;
  cursorOn = false;
  blink = false;
  fourBit = false;
  nibbleHigh = true;
  nibble = 0;
  increment = true;
  shift = 0;
  cgram = new Uint8Array(64);
  cgAddr = -1;

  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {}

  command(c: number): void {
    if (c === 0x01) {
      this.ddram.fill(0x20);
      this.cursor = 0;
      this.shift = 0;
    } else if ((c & 0xfe) === 0x02) {
      this.cursor = 0;
      this.shift = 0;
    } else if ((c & 0xfc) === 0x04) {
      this.increment = (c & 0x02) !== 0;
    } else if ((c & 0xf8) === 0x08) {
      this.display = (c & 0x04) !== 0;
      this.cursorOn = (c & 0x02) !== 0;
      this.blink = (c & 0x01) !== 0;
    } else if ((c & 0xf0) === 0x10) {
      if (c & 0x08) this.shift += c & 0x04 ? 1 : -1;
      else this.cursor = (this.cursor + (c & 0x04 ? 1 : -1) + 0x80) & 0x7f;
    } else if ((c & 0xe0) === 0x20) {
      this.fourBit = (c & 0x10) === 0;
    } else if ((c & 0xc0) === 0x40) {
      this.cgAddr = c & 0x3f;
    } else if (c & 0x80) {
      this.cursor = c & 0x7f;
      this.cgAddr = -1;
    }
  }

  data(d: number): void {
    if (this.cgAddr >= 0) {
      this.cgram[this.cgAddr] = d & 0x1f;
      this.cgAddr = (this.cgAddr + 1) & 0x3f;
      return;
    }
    this.ddram[this.cursor & 0x7f] = d;
    this.cursor = (this.cursor + (this.increment ? 1 : -1) + 0x80) & 0x7f;
  }

  /** a byte or half-byte arrived with RS */
  write(rs: boolean, value: number, nibble: boolean): void {
    if (!nibble) {
      if (rs) this.data(value);
      else this.command(value);
      return;
    }
    if (this.nibbleHigh) {
      this.nibble = value & 0x0f;
      // the function-set 0x2 / 0x3 sent in 8-bit mode during init is a single nibble
      if (!rs && !this.fourBit) {
        this.command(this.nibble << 4);
        return;
      }
      this.nibbleHigh = false;
    } else {
      const byte = (this.nibble << 4) | (value & 0x0f);
      this.nibbleHigh = true;
      if (rs) this.data(byte);
      else this.command(byte);
    }
  }

  lines(): string[] {
    // DDRAM: row 0 at 0x00, row 1 at 0x40, row 2 at 0x14 (20x4) / 0x10 (16x2 wraps), row 3 at 0x54
    const starts = this.rows === 4 ? [0x00, 0x40, this.cols, 0x40 + this.cols] : [0x00, 0x40];
    return starts.slice(0, this.rows).map((s) => {
      let out = '';
      for (let i = 0; i < this.cols; i++) {
        const code = this.ddram[(s + i + this.shift + 0x80) & 0x7f]!;
        out += code < 8 ? `\u0000${code}` : code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : code === 0xdf ? '°' : code >= 0xa0 ? '▒' : ' ';
      }
      return out;
    });
  }

  snapshot(cursorAddr = this.cursor): Record<string, unknown> {
    const rowStarts = this.rows === 4 ? [0x00, 0x40, this.cols, 0x40 + this.cols] : [0x00, 0x40];
    let cur: [number, number] | null = null;
    rowStarts.slice(0, this.rows).forEach((s, r) => {
      const c = cursorAddr - s;
      if (c >= 0 && c < this.cols) cur = [r, c];
    });
    return { lines: this.lines(), display: this.display, cursor: this.cursorOn || this.blink ? cur : null, cgram: Array.from(this.cgram) };
  }
}

export function lcdHd44780(cols: number, rows: number): ModuleFactory {
  return (ctx: ModuleContext): ModuleBehaviour => {
    const lcd = new Hd44780(cols, rows);
    let e = false;
    const report = (): void => ctx.report({ ...lcd.snapshot(), backlight: ctx.powered() && !ctx.level('K') && (ctx.level('A') || ctx.floating('A')), powered: ctx.powered() });
    return {
      onLevel(leg, high) {
        if (leg !== 'E' || !ctx.powered()) return;
        // data is latched on the falling edge of E
        if (!high && e) {
          const rs = ctx.level('RS');
          if (ctx.level('RW') && !ctx.floating('RW')) {
            e = high;
            return; // reads (busy flag) are not modelled; the library uses delays
          }
          const d4 = (ctx.level('D4') ? 1 : 0) | (ctx.level('D5') ? 2 : 0) | (ctx.level('D6') ? 4 : 0) | (ctx.level('D7') ? 8 : 0);
          const lowWired = ctx.mcuPin('D0') !== null || ctx.mcuPin('D1') !== null;
          if (lowWired) {
            const d0 = (ctx.level('D0') ? 1 : 0) | (ctx.level('D1') ? 2 : 0) | (ctx.level('D2') ? 4 : 0) | (ctx.level('D3') ? 8 : 0);
            lcd.write(rs, (d4 << 4) | d0, false);
          } else lcd.write(rs, d4, true);
          report();
        }
        e = high;
      },
      tick: report,
    };
  };
}

/** PCF8574 backpack: every I2C byte is the 8 port bits; E (P2) falling edge latches D4–D7 (P4–P7). */
export function lcdI2c(cols: number, rows: number): ModuleFactory {
  return (ctx: ModuleContext): ModuleBehaviour => {
    const lcd = new Hd44780(cols, rows);
    let port = 0xff;
    let backlight = false;
    const report = (): void => ctx.report({ ...lcd.snapshot(), backlight: backlight && ctx.powered(), powered: ctx.powered() });
    const i2c: I2cSlave = {
      sdaLeg: 'SDA',
      sclLeg: 'SCL',
      address: () => Number(ctx.option('addr', 0x27)),
      start: () => true,
      write(byte) {
        const prevE = (port & 0x04) !== 0;
        port = byte;
        backlight = (byte & 0x08) !== 0;
        const e = (byte & 0x04) !== 0;
        if (prevE && !e) {
          const rs = (byte & 0x01) !== 0;
          lcd.write(rs, byte >> 4, true);
        }
        return true;
      },
      read: () => port,
      stop: () => report(),
    };
    return { i2c, tick: report };
  };
}
