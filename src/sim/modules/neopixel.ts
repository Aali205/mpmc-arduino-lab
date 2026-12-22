/**
 * WS2812 (NeoPixel) chain: decodes the 800 kHz single-wire protocol on DIN
 * from edge timing. A bit is a HIGH pulse: ~0.4 µs = 0, ~0.8 µs = 1; a LOW of
 * ≥ 50 µs latches. Colour order GRB, 24 bits per pixel. DOUT carries the
 * overflow (not modelled: one strip per data pin).
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function neopixel(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  const count = ctx.part.kind === 'neopixel-ring' ? 16 : ctx.part.kind === 'neopixel-matrix' ? 64 : Number(ctx.option('count', 8));
  const pixels = new Array<number>(count).fill(0); // 0xRRGGBB
  let shown = pixels.slice();
  let rise = -1;
  let fall = -1;
  let bitBuf = 0;
  let nBits = 0;
  let pix = 0;
  let latchCancel: (() => void) | null = null;
  const latch = (): void => {
    shown = pixels.slice();
    pix = 0;
    nBits = 0;
    bitBuf = 0;
    ctx.report({ pixels: shown, count });
  };
  return {
    onLevel(leg, high, cycles) {
      if (leg !== 'DIN' || !ctx.powered()) return;
      if (high) {
        rise = cycles;
        latchCancel?.();
        latchCancel = null;
        return;
      }
      if (rise < 0) return;
      const hiUs = (cycles - rise) / us;
      fall = cycles;
      rise = -1;
      if (hiUs > 3) return; // not a data pulse
      const bit = hiUs >= 0.55 ? 1 : 0;
      bitBuf = ((bitBuf << 1) | bit) >>> 0;
      if (++nBits === 24) {
        const g = (bitBuf >> 16) & 0xff;
        const r = (bitBuf >> 8) & 0xff;
        const b = bitBuf & 0xff;
        if (pix < count) pixels[pix] = (r << 16) | (g << 8) | b;
        pix++;
        nBits = 0;
        bitBuf = 0;
      }
      latchCancel = ctx.after(60 * us, () => {
        latchCancel = null;
        if (fall >= 0) latch();
      });
    },
    tick: () => ctx.report({ pixels: shown, count, powered: ctx.powered() }),
    dispose: () => latchCancel?.(),
  };
}
