/**
 * Bipolar stepper (4 wires, 200 steps/rev) driven directly by 4 pins
 * (Stepper library, full-step sequence), and the A4988 driver (STEP/DIR).
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function stepper(ctx: ModuleContext): ModuleBehaviour {
  let steps = 0;
  let lastPattern = -1;
  const order = [0b1010, 0b0110, 0b0101, 0b1001]; // A+ A- B+ B- full steps
  return {
    onLevel() {
      const pat = (ctx.level('A+') ? 8 : 0) | (ctx.level('A-') ? 4 : 0) | (ctx.level('B+') ? 2 : 0) | (ctx.level('B-') ? 1 : 0);
      const i = order.indexOf(pat);
      if (i < 0) return;
      const j = order.indexOf(lastPattern);
      if (j >= 0) {
        const d = (i - j + 4) % 4;
        if (d === 1) steps++;
        else if (d === 3) steps--;
      }
      lastPattern = pat;
      ctx.report({ steps, angle: ((steps * 1.8) % 360 + 360) % 360 });
    },
    tick: () => ctx.report({ steps, angle: ((steps * 1.8) % 360 + 360) % 360 }),
  };
}

export function a4988(ctx: ModuleContext): ModuleBehaviour {
  let steps = 0;
  const micro = (): number => {
    const ms = (ctx.level('MS1') ? 1 : 0) | (ctx.level('MS2') ? 2 : 0) | (ctx.level('MS3') ? 4 : 0);
    return [1, 2, 4, 8, 16, 16, 16, 16][ms]!;
  };
  return {
    onLevel(leg, high) {
      if (leg !== 'STEP' || !high || !ctx.powered()) return;
      if (!ctx.floating('EN') && ctx.level('EN')) return; // EN high = disabled
      steps += (ctx.level('DIR') ? 1 : -1) / micro();
      ctx.report({ steps, angle: ((steps * 1.8) % 360 + 360) % 360 });
    },
    tick: () => ctx.report({ steps, angle: ((steps * 1.8) % 360 + 360) % 360, powered: ctx.powered() }),
  };
}
