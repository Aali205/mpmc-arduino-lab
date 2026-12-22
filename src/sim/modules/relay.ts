/**
 * Relay module (active-high IN). The behaviour only tracks the coil; the
 * contact side (COM/NO/NC) is an ideal switch in the resistive solver, fed
 * with the coil state by the worker (bench.module[id].on).
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function relayModule(ctx: ModuleContext): ModuleBehaviour {
  const report = (): void => {
    const on = ctx.powered() && ctx.level('IN');
    ctx.report({ on, powered: ctx.powered() });
  };
  return { onLevel: report, tick: report };
}
