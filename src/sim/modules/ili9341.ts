/**
 * ILI9341 240×320 TFT over hardware SPI (4-wire: CS, SCK, MOSI, DC; MISO
 * unused). DC low = command byte, high = parameter / pixel data. Implements
 * what Adafruit_ILI9341 + Adafruit_GFX use: SWRESET, SLPIN/SLPOUT,
 * DISPOFF/DISPON, INVOFF/INVON, MADCTL (MX/MY/MV → rotation 0..3), COLMOD,
 * CASET/PASET (the address window) and RAMWR/RAMWRC (RGB565 pixels, big
 * endian, filling the window left→right, top→bottom). Every other command
 * is accepted and its parameters ignored.
 *
 * The frame buffer is kept in the panel's native portrait orientation
 * (240 wide, 320 tall, as seen in rotation 0); the MADCTL bits map the
 * rotated window coordinates onto it the way the real panel does, so text
 * drawn in rotation 1..3 lands where the student expects.
 */
import type { ModuleBehaviour, ModuleContext, SpiSlave } from '../types';

export const ILI_WIDTH = 240;
export const ILI_HEIGHT = 320;

export function ili9341(ctx: ModuleContext): ModuleBehaviour {
  const fb = new Uint16Array(ILI_WIDTH * ILI_HEIGHT);
  let cmd = -1;
  let argN = 0;
  const args = new Uint8Array(4);
  // address window and write pointer, in the (possibly rotated) frame coordinates
  let c0 = 0;
  let c1 = ILI_WIDTH - 1;
  let p0 = 0;
  let p1 = ILI_HEIGHT - 1;
  let c = 0;
  let p = 0;
  // MADCTL bits
  let mx = false;
  let my = false;
  let mv = false;
  let on = false;
  let sleeping = true;
  let inverse = false;
  let hi = -1; // pending high byte of a pixel
  let dirty = true;
  let lastPowered: boolean | null = null;

  const reset = (): void => {
    cmd = -1;
    argN = 0;
    c0 = 0;
    c1 = ILI_WIDTH - 1;
    p0 = 0;
    p1 = ILI_HEIGHT - 1;
    c = 0;
    p = 0;
    mx = my = mv = false;
    on = false;
    sleeping = true;
    inverse = false;
    hi = -1;
    dirty = true;
  };

  /** store one pixel at the write pointer and advance it inside the window */
  const put = (color: number): void => {
    let u = c;
    let v = p;
    if (mv) {
      u = p;
      v = c;
    }
    const X = mx ? u : ILI_WIDTH - 1 - u;
    const Y = my ? ILI_HEIGHT - 1 - v : v;
    if (X >= 0 && X < ILI_WIDTH && Y >= 0 && Y < ILI_HEIGHT) fb[Y * ILI_WIDTH + X] = color;
    if (++c > c1) {
      c = c0;
      if (++p > p1) p = p0;
    }
  };

  const command = (b: number): void => {
    cmd = b;
    argN = 0;
    hi = -1;
    switch (b) {
      case 0x01: // SWRESET
        reset();
        break;
      case 0x10: // SLPIN
        sleeping = true;
        dirty = true;
        break;
      case 0x11: // SLPOUT
        sleeping = false;
        dirty = true;
        break;
      case 0x28: // DISPOFF
        on = false;
        dirty = true;
        break;
      case 0x29: // DISPON
        on = true;
        dirty = true;
        break;
      case 0x20: // INVOFF
        inverse = false;
        dirty = true;
        break;
      case 0x21: // INVON
        inverse = true;
        dirty = true;
        break;
      case 0x2c: // RAMWR: start at the window origin
        c = c0;
        p = p0;
        break;
      default:
        break; // 0x3C RAMWRC continues; everything else: parameters ignored
    }
  };

  const data = (b: number): void => {
    switch (cmd) {
      case 0x2a: // CASET
      case 0x2b: {
        // PASET
        args[argN++] = b;
        if (argN === 4) {
          argN = 0;
          const a = ((args[0] ?? 0) << 8) | (args[1] ?? 0);
          const e = ((args[2] ?? 0) << 8) | (args[3] ?? 0);
          if (cmd === 0x2a) {
            c0 = a;
            c1 = Math.max(a, e);
            c = c0;
          } else {
            p0 = a;
            p1 = Math.max(a, e);
            p = p0;
          }
        }
        break;
      }
      case 0x2c: // RAMWR
      case 0x3c: // RAMWRC
        if (hi < 0) hi = b;
        else {
          put((hi << 8) | b);
          hi = -1;
          dirty = true;
        }
        break;
      case 0x36: // MADCTL
        my = (b & 0x80) !== 0;
        mx = (b & 0x40) !== 0;
        mv = (b & 0x20) !== 0;
        break;
      default:
        break;
    }
  };

  const spi: SpiSlave = {
    csLeg: 'CS',
    sckLeg: 'SCK',
    mosiLeg: 'MOSI',
    misoLeg: 'MISO',
    transfer(b) {
      if (!ctx.powered()) return 0;
      if (ctx.level('DC')) data(b & 0xff);
      else command(b & 0xff);
      return 0;
    },
    deselect() {
      hi = -1;
    },
  };

  return {
    spi,
    onLevel(leg, high) {
      if (leg === 'RESET' && !high) reset();
    },
    tick() {
      const powered = ctx.powered();
      if (powered !== lastPowered) {
        lastPowered = powered;
        dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      const rotation = mv ? (mx && my ? 3 : 1) : mx ? 0 : 2;
      ctx.report({ fb: Array.from(fb), width: ILI_WIDTH, height: ILI_HEIGHT, on: on && !sleeping, inverse, rotation, powered });
    },
  };
}
