/** Square-wave generator on OUT at the chosen frequency (50 % duty). */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function clockGen(ctx: ModuleContext): ModuleBehaviour {
  let high = false;
  let cancel: (() => void) | null = null;
  const schedule = (): void => {
    const hz = Math.max(1, ctx.control('hz'));
    const half = (ctx.cyclesPerUs * 1e6) / hz / 2;
    cancel = ctx.after(half, () => {
      high = !high;
      ctx.drive('OUT', high ? 'high' : 'low');
      schedule();
    });
  };
  schedule();
  return {
    tick: () => ctx.report({ hz: ctx.control('hz') }),
    dispose: () => cancel?.(),
  };
}
