/** Analog joystick: VRx / VRy are 0–5 V (centre 2.5 V); SW pulls low while pressed. */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function joystick(ctx: ModuleContext): ModuleBehaviour {
  return {
    tick() {
      const powered = ctx.powered();
      const x = Math.max(-1, Math.min(1, ctx.control('x')));
      const y = Math.max(-1, Math.min(1, ctx.control('y')));
      ctx.analogOut('VRx', powered ? 2.5 + x * 2.5 : 0);
      ctx.analogOut('VRy', powered ? 2.5 - y * 2.5 : 0);
      ctx.drive('SW', ctx.pressed('sw') ? 'low' : 'z');
      ctx.report({ x, y, pressed: ctx.pressed('sw'), powered });
    },
  };
}
