/**
 * 74HC165 parallel-in / serial-out shift register. While PL is low the
 * inputs D0..D7 are loaded into the register (floating inputs read low);
 * with PL high every rising edge on CP shifts one place, pulling DS into
 * bit 0. Q7 outputs bit 7 (so D7 comes out first) and Q7' its inverse.
 * CE low enables the clock (an unwired CE counts as enabled).
 * Reports `{ q }`: the byte last latched from the inputs.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

const INPUTS = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

export function shift165(ctx: ModuleContext): ModuleBehaviour {
  let shift = 0;
  let latched = 0;
  const input = (leg: string): boolean => (ctx.floating(leg) ? false : ctx.level(leg));

  const load = (): void => {
    let v = 0;
    for (let i = 0; i < 8; i++) if (input(INPUTS[i]!)) v |= 1 << i;
    shift = v;
    latched = v;
  };
  const apply = (): void => {
    if (!ctx.powered()) {
      ctx.drive('Q7', 'z');
      ctx.drive("Q7'", 'z');
      return;
    }
    const q7 = ((shift >> 7) & 1) === 1;
    ctx.drive('Q7', q7 ? 'high' : 'low');
    ctx.drive("Q7'", q7 ? 'low' : 'high');
    ctx.report({ q: latched });
  };
  const loading = (): boolean => !ctx.floating('PL') && !ctx.level('PL');
  const clockEnabled = (): boolean => ctx.floating('CE') || !ctx.level('CE');

  return {
    onLevel(leg, high) {
      if (!ctx.powered()) {
        apply();
        return;
      }
      if (leg === 'PL') {
        if (!high) load();
      } else if (INPUTS.includes(leg)) {
        if (loading()) load();
        else return;
      } else if (leg === 'CP') {
        if (high && !loading() && clockEnabled()) shift = ((shift << 1) | (input('DS') ? 1 : 0)) & 0xff;
        else return;
      } else return;
      apply();
    },
    tick() {
      if (ctx.powered() && loading()) load();
      apply();
    },
  };
}
