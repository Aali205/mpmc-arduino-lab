/**
 * Nokia 5110 LCD (PCD8544 controller, 84×48 px). Serial interface: CLK/DIN
 * (MSB first, DIN sampled on the rising CLK edge while CE is low), DC
 * (low = command, high = data) and RST (active low, clears everything).
 * Works both as a hardware-SPI slave (CLK/DIN on the board SCK/MOSI pins)
 * and from bit-banged edges (the Adafruit library shifts out in software
 * by default). The frame buffer is 6 pages × 84 columns, one byte per 8
 * vertical pixels, packed like the SSD1306 report: byte index =
 * page*84 + x, bit k = row page*8 + k.
 */
import type { ModuleBehaviour, ModuleContext, SpiSlave } from '../types';

export const NOKIA_WIDTH = 84;
export const NOKIA_HEIGHT = 48;
const PAGES = NOKIA_HEIGHT / 8;

export function nokia5110(ctx: ModuleContext): ModuleBehaviour {
  const fb = new Uint8Array(NOKIA_WIDTH * PAGES);
  let x = 0;
  let y = 0;
  let extended = false; // H bit of the function set: extended instruction set
  let vertical = false; // V bit: vertical addressing (Y increments first)
  let powerDown = false; // PD bit
  let on = false; // D bit of display control
  let inverse = false; // D and E bits set
  let dirty = true;
  let inReset = false;
  let lastPowered: boolean | null = null;
  // bit-bang decoder
  let clk = false;
  let shift = 0;
  let nBits = 0;
  /** hardware SPI bytes have arrived: ignore CLK edges from then on */
  let hardware = false;

  const reset = (): void => {
    fb.fill(0);
    x = 0;
    y = 0;
    extended = false;
    vertical = false;
    powerDown = false;
    on = false;
    inverse = false;
    shift = 0;
    nBits = 0;
    dirty = true;
  };

  const command = (c: number): void => {
    if ((c & 0xf8) === 0x20) {
      // function set: 0 0 1 0 0 PD V H (valid in both instruction sets)
      powerDown = (c & 0x04) !== 0;
      vertical = (c & 0x02) !== 0;
      extended = (c & 0x01) !== 0;
    } else if (extended) {
      // extended set: Vop (0x80|n), bias (0x10|n), temperature (0x04|n): no visible effect here
    } else if ((c & 0xf8) === 0x08) {
      // display control: 0 0 0 0 1 D 0 E → 0x08 blank, 0x09 all on, 0x0C normal, 0x0D inverse
      const d = (c & 0x04) !== 0;
      const e = (c & 0x01) !== 0;
      on = d;
      inverse = d && e;
    } else if ((c & 0xf8) === 0x40) {
      // set Y address of RAM (0..5)
      const v = c & 0x07;
      y = v < PAGES ? v : 0;
    } else if ((c & 0x80) !== 0) {
      // set X address of RAM (0..83)
      const v = c & 0x7f;
      x = v < NOKIA_WIDTH ? v : 0;
    }
    dirty = true;
  };

  const data = (d: number): void => {
    if (x < NOKIA_WIDTH && y < PAGES) fb[y * NOKIA_WIDTH + x] = d;
    if (vertical) {
      y++;
      if (y >= PAGES) {
        y = 0;
        x = x + 1 >= NOKIA_WIDTH ? 0 : x + 1;
      }
    } else {
      x++;
      if (x >= NOKIA_WIDTH) {
        x = 0;
        y = y + 1 >= PAGES ? 0 : y + 1;
      }
    }
    dirty = true;
  };

  const byteIn = (b: number): void => {
    if (inReset || !ctx.powered()) return;
    if (ctx.level('DC')) data(b);
    else command(b);
  };

  const spi: SpiSlave = {
    csLeg: 'CE',
    sckLeg: 'CLK',
    mosiLeg: 'DIN',
    misoLeg: '',
    transfer(b) {
      hardware = true;
      nBits = 0;
      shift = 0;
      byteIn(b & 0xff);
      return 0xff; // no MISO line: do not disturb other slaves on the bus
    },
    deselect() {
      nBits = 0;
      shift = 0;
    },
  };

  return {
    spi,
    onLevel(leg, high) {
      if (leg === 'RST') {
        if (!high) {
          inReset = true;
          reset();
        } else inReset = false;
        return;
      }
      if (leg === 'CE') {
        if (high) {
          nBits = 0;
          shift = 0;
        }
        return;
      }
      if (leg !== 'CLK') return;
      const rising = high && !clk;
      clk = high;
      if (!rising || hardware || ctx.level('CE')) return; // sample only while selected (CE low)
      shift = ((shift << 1) | (ctx.level('DIN') ? 1 : 0)) & 0xff;
      if (++nBits === 8) {
        nBits = 0;
        const b = shift;
        shift = 0;
        byteIn(b);
      }
    },
    tick() {
      const powered = ctx.powered();
      if (powered !== lastPowered) {
        lastPowered = powered;
        dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      ctx.report({ fb: Array.from(fb), width: NOKIA_WIDTH, height: NOKIA_HEIGHT, on: on && !powerDown, inverse, powered });
    },
  };
}
