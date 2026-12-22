/** PIR motion sensor: OUT goes HIGH while "motion" is on (push-pull, HC-SR501 style). */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function pir(ctx: ModuleContext): ModuleBehaviour {
  let last: boolean | null = null;
  return {
    tick() {
      const on = ctx.powered() && ctx.control('motion') >= 0.5;
      if (on !== last) {
        last = on;
        ctx.drive('OUT', on ? 'high' : 'low');
      }
      ctx.report({ motion: on, powered: ctx.powered() });
    },
  };
}
