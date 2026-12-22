/**
 * KY-040 rotary encoder: the "pos" control counts detents; each detent emits
 * one quadrature cycle on CLK/DT (open-collector, pulled up by the module).
 * SW is pulled low while the knob is pressed.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function ky040(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  let pos = ctx.control('pos');
  let phase = 0; // 0..3 gray code
  let queue = 0; // steps still to emit (+/-)
  let busy = false;
  const emit = (): void => {
    if (busy || queue === 0) return;
    busy = true;
    const dir = Math.sign(queue);
    queue -= dir;
    phase = (phase + dir + 4) % 4;
    const gray = [0b00, 0b01, 0b11, 0b10][phase]!;
    ctx.drive('CLK', gray & 0b10 ? 'z' : 'low');
    ctx.drive('DT', gray & 0b01 ? 'z' : 'low');
    ctx.after(800 * us, () => {
      busy = false;
      emit();
    });
  };
  return {
    tick() {
      const next = ctx.control('pos');
      if (next !== pos) {
        queue += (next - pos) * 4; // 4 edges per detent
        pos = next;
        emit();
      }
      ctx.drive('SW', ctx.pressed('sw') ? 'low' : 'z');
      ctx.report({ pos, pressed: ctx.pressed('sw'), powered: ctx.powered() });
    },
  };
}
