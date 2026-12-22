/** Logic gates: Y follows A (and B) with a few ns of delay, modelled as immediate. */
import type { ModuleBehaviour, ModuleContext, ModuleFactory } from '../types';

export function gate(kind: 'not' | 'and' | 'or' | 'xor' | 'nand'): ModuleFactory {
  return (ctx: ModuleContext): ModuleBehaviour => {
    const apply = (): void => {
      const a = ctx.level('A');
      const b = kind === 'not' ? false : ctx.level('B');
      let y: boolean;
      switch (kind) {
        case 'not':
          y = !a;
          break;
        case 'and':
          y = a && b;
          break;
        case 'or':
          y = a || b;
          break;
        case 'xor':
          y = a !== b;
          break;
        case 'nand':
          y = !(a && b);
          break;
      }
      ctx.drive('Y', y ? 'high' : 'low');
      ctx.report({ a, b, y });
    };
    apply();
    return { onLevel: () => apply(), tick: () => apply() };
  };
}
