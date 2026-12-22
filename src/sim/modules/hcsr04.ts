/**
 * HC-SR04 ultrasonic ranger. A ≥10 µs HIGH pulse on TRIG starts a
 * measurement; ~0.5 ms later ECHO goes HIGH for 58 µs per centimetre
 * (round trip at 343 m/s). Out of range (> 400 cm) gives a 38 ms pulse.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function hcsr04(ctx: ModuleContext): ModuleBehaviour {
  let trigRise = -1;
  let busy = false;
  let cancel: (() => void) | null = null;
  const us = ctx.cyclesPerUs;
  ctx.drive('ECHO', 'low');
  return {
    onLevel(leg, high, cycles) {
      if (leg !== 'TRIG' || !ctx.powered()) return;
      if (high) {
        trigRise = cycles;
        return;
      }
      if (trigRise < 0 || busy) return;
      const pulseUs = (cycles - trigRise) / us;
      trigRise = -1;
      if (pulseUs < 8) return;
      busy = true;
      const dist = ctx.control('dist');
      const echoUs = dist > 400 ? 38_000 : (dist * 2 * 1e4) / 343; // 58.3 µs/cm
      ctx.report({ measuring: true, dist });
      cancel = ctx.after(480 * us, () => {
        ctx.drive('ECHO', 'high');
        cancel = ctx.after(echoUs * us, () => {
          ctx.drive('ECHO', 'low');
          busy = false;
          ctx.report({ measuring: false, dist });
        });
      });
    },
    tick() {
      ctx.report({ measuring: busy, dist: ctx.control('dist'), powered: ctx.powered() });
    },
    dispose() {
      cancel?.();
    },
  };
}
