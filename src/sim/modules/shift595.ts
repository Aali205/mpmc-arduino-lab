/**
 * 74HC595: data on DS is shifted in on each rising edge of SHCP; a rising
 * edge on STCP copies the shift register to the outputs QA..QH (QA = bit 0
 * of what was shifted last … in the Arduino convention shiftOut(MSBFIRST)
 * puts the first bit on QH). OE low enables the outputs; MR low clears.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

const OUTS = ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'];

export function shift595(ctx: ModuleContext): ModuleBehaviour {
  let shift = 0;
  let latch = 0;
  const apply = (): void => {
    const oe = ctx.floating('OE') ? false : ctx.level('OE'); // unwired OE: assume enabled
    for (let i = 0; i < 8; i++) ctx.drive(OUTS[i]!, oe ? 'z' : (latch >> i) & 1 ? 'high' : 'low');
    ctx.drive("QH'", (shift >> 7) & 1 ? 'high' : 'low');
    ctx.report({ q: latch });
  };
  return {
    onLevel(leg, high) {
      if (!ctx.powered()) return;
      if (leg === 'MR' && !high) {
        shift = 0;
      } else if (leg === 'SHCP' && high) {
        if (ctx.floating('MR') || ctx.level('MR')) shift = ((shift << 1) | (ctx.level('DS') ? 1 : 0)) & 0xff;
      } else if (leg === 'STCP' && high) {
        latch = shift;
      } else if (leg !== 'OE') return;
      apply();
    },
    tick: () => apply(),
  };
}
