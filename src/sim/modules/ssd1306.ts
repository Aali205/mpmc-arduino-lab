/**
 * SSD1306 / SH1107 monochrome OLED over I2C (address 0x3C). Control byte
 * 0x00 = commands follow, 0x40 = data follows. Supports horizontal /
 * vertical / page addressing, column & page windows, display on/off,
 * inverse, contrast (ignored) and the SH1107 page/column commands.
 * The frame buffer is reported as a packed bitmap (1 byte per 8 vertical px).
 */
import type { I2cSlave, ModuleBehaviour, ModuleContext, ModuleFactory } from '../types';

/**
 * @param sh1107 SH1107 command set: 0x20 / 0x21 select page / vertical addressing with no
 *   argument (on the SSD1306 0x20 takes one), and 0xDC (start line) / 0xAD (DC-DC) take one.
 */
export function ssd1306(width: number, height: number, sh1107 = false): ModuleFactory {
  return (ctx: ModuleContext): ModuleBehaviour => {
    const pages = height / 8;
    const fb = new Uint8Array(width * pages);
    let mode: 'cmd' | 'data' | null = null;
    let col = 0;
    let page = 0;
    let colStart = 0;
    let colEnd = width - 1;
    let pageStart = 0;
    let pageEnd = pages - 1;
    let addrMode = 2; // 0 horizontal, 1 vertical, 2 page
    let on = false;
    let inverse = false;
    let pendingArgs: number[] = [];
    let argsFor = -1;
    let dirty = true;
    const argCount: Record<number, number> = sh1107
      ? { 0x81: 1, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1, 0xdc: 1, 0xad: 1 }
      : { 0x20: 1, 0x21: 2, 0x22: 2, 0x81: 1, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1, 0x8d: 1 };
    const command = (c: number): void => {
      if (argsFor >= 0) {
        pendingArgs.push(c);
        if (pendingArgs.length >= argCount[argsFor]!) {
          const a = pendingArgs;
          if (argsFor === 0x20) addrMode = a[0]! & 0x03;
          else if (argsFor === 0x21) {
            colStart = Math.min(width - 1, a[0]!);
            colEnd = Math.min(width - 1, a[1]!);
            col = colStart;
          } else if (argsFor === 0x22) {
            pageStart = Math.min(pages - 1, a[0]!);
            pageEnd = Math.min(pages - 1, a[1]!);
            page = pageStart;
          }
          argsFor = -1;
          pendingArgs = [];
        }
        return;
      }
      if (argCount[c] !== undefined) {
        argsFor = c;
        pendingArgs = [];
      } else if (sh1107 && c === 0x20) addrMode = 2;
      else if (sh1107 && c === 0x21) addrMode = 1;
      else if (c === 0xae) on = false;
      else if (c === 0xaf) on = true;
      else if (c === 0xa6) inverse = false;
      else if (c === 0xa7) inverse = true;
      else if ((c & 0xf0) === 0xb0) page = c & 0x0f; // page addressing (SSD1306: 0xB0–B7, SH1107: 0xB0–BF)
      else if ((c & 0xf0) === 0x00) col = (col & 0xf0) | (c & 0x0f); // lower column
      else if ((c & 0xf0) === 0x10) col = (col & 0x0f) | ((c & 0x07) << 4); // higher column
      dirty = true;
    };
    const data = (d: number): void => {
      if (page < pages && col < width) fb[page * width + col] = d;
      if (addrMode === 1) {
        page++;
        if (page > pageEnd) {
          page = pageStart;
          col = col >= colEnd ? colStart : col + 1;
        }
      } else {
        col++;
        if (col > colEnd) {
          col = colStart;
          if (addrMode === 0) page = page >= pageEnd ? pageStart : page + 1;
        }
      }
      dirty = true;
    };
    const i2c: I2cSlave = {
      sdaLeg: 'SDA',
      sclLeg: 'SCL',
      address: () => 0x3c,
      start() {
        mode = null;
        return true;
      },
      write(byte) {
        if (mode === null) {
          mode = (byte & 0x40) !== 0 ? 'data' : 'cmd';
          // a control byte with Co=1 means a single command/data byte follows, then another control byte
          return true;
        }
        if (mode === 'cmd') command(byte);
        else data(byte);
        return true;
      },
      read: () => 0,
      stop() {
        mode = null;
      },
    };
    return {
      i2c,
      tick() {
        if (!dirty) return;
        dirty = false;
        ctx.report({ width, height, on, inverse, fb: Array.from(fb), powered: ctx.powered() });
      },
    };
  };
}
