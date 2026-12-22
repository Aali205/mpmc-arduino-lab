/**
 * MAX7219 driving one 8×8 LED matrix (LedControl library). Bit-banged SPI:
 * DIN is shifted in on every rising edge of CLK (MSB first) and a rising
 * edge on CS/LOAD latches the last 16 bits: high byte = register address,
 * low byte = data. Registers 0x01..0x08 are the digits (rows 0..7), 0x09
 * decode mode, 0x0A intensity, 0x0B scan limit, 0x0C shutdown (1 = display
 * on), 0x0F display test. Only one device in the chain is modelled.
 * Reports `{ rows: number[8], on, intensity }` where rows[i] is the 8-bit
 * pattern of row i (bit 7 = left-most pixel).
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function max7219(ctx: ModuleContext): ModuleBehaviour {
  const rows = new Uint8Array(8);
  let shift = 0;
  let on = false; // shutdown mode after power-up
  let intensity = 0;
  let scanLimit = 7;
  let test = false;
  let dirty = true;

  const latch = (): void => {
    const addr = (shift >> 8) & 0x0f;
    const data = shift & 0xff;
    if (addr >= 0x01 && addr <= 0x08) rows[addr - 1] = data;
    else if (addr === 0x0a) intensity = data & 0x0f;
    else if (addr === 0x0b) scanLimit = data & 0x07;
    else if (addr === 0x0c) on = (data & 1) === 1;
    else if (addr === 0x0f) test = (data & 1) === 1;
    else return; // 0x00 no-op, 0x09 decode mode (no effect on a matrix)
    dirty = true;
  };

  return {
    onLevel(leg, high) {
      if (!ctx.powered() || !high) return;
      if (leg === 'CLK') shift = ((shift << 1) | (ctx.level('DIN') ? 1 : 0)) & 0xffff;
      else if (leg === 'CS') latch();
    },
    tick() {
      if (!dirty) return;
      dirty = false;
      const shown = Array.from(rows, (r, i) => (test ? 0xff : i <= scanLimit ? r : 0));
      ctx.report({ rows: shown, on: on || test, intensity, powered: ctx.powered() });
    },
  };
}
