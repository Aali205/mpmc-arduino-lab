/**
 * Sensor breakouts with an analog output AO (0–5 V proportional to the
 * level) and a comparator output DO that goes LOW when the level passes the
 * on-board threshold (the common LM393 modules are active-low).
 */
import type { ModuleBehaviour, ModuleContext, ModuleFactory } from '../types';

export function analogSensor(levelKey: string, thresholdKey: string): ModuleFactory {
  return (ctx: ModuleContext): ModuleBehaviour => {
    let lastDo: boolean | null = null;
    return {
      tick() {
        const powered = ctx.powered();
        const level = Math.max(0, Math.min(100, ctx.control(levelKey)));
        const volts = powered ? (level / 100) * 5 : 0;
        ctx.analogOut('AO', volts);
        const doHigh = !(powered && level >= ctx.control(thresholdKey));
        if (doHigh !== lastDo) {
          lastDo = doHigh;
          ctx.drive('DO', powered ? (doHigh ? 'high' : 'low') : 'z');
        }
        ctx.report({ level, active: !doHigh, powered });
      },
    };
  };
}
